import {
  DeliveryStatus,
  OrderStatus,
  Prisma,
  ProductionStatus,
  QualityStatus,
  StockMovementType,
} from "@prisma/client";
import httpStatus from "http-status";

import { paginationHelper } from "../../../helpers/paginationHelper";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import { IPaginationOptions } from "../../interfaces/pagination";

const BATCH_SORTABLE = [
  "productionDate",
  "readyDate",
  "createdAt",
  "batchNumber",
  "acceptedQty",
];
const SCHEDULE_SORTABLE = ["plannedDate", "plannedQty", "createdAt"];
const ALLOCATION_SORTABLE = ["createdAt", "quantity"];

const parseDate = (value: unknown, label: string, endOfDay = false) => {
  const date = new Date(String(value));

  if (Number.isNaN(date.getTime())) {
    throw new ApiError(httpStatus.BAD_REQUEST, `Invalid ${label} date`);
  }

  if (endOfDay) date.setUTCHours(23, 59, 59, 999);

  return date;
};

/* -------------------------------------------------------------------------- */
/*                              Production Batch                              */
/* -------------------------------------------------------------------------- */

const createBatch = async (payload: any, actorId: string) => {
  const {
    blockTypeId,
    acceptedQty,
    rejectedQty,
    productionDate,
    curingDays,
    idempotencyKey,
    notes,
  } = payload;

  if (
    !blockTypeId ||
    !Number.isInteger(acceptedQty) ||
    acceptedQty < 0 ||
    !Number.isInteger(rejectedQty) ||
    rejectedQty < 0 ||
    acceptedQty + rejectedQty <= 0
  ) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Valid block type and production quantities are required",
    );
  }

  return prisma.$transaction(async (tx) => {
    // Prevent duplicate requests
    if (idempotencyKey) {
      const existingBatch = await tx.productionBatch.findUnique({
        where: { idempotencyKey: String(idempotencyKey) },
      });

      if (existingBatch) return existingBatch;
    }

    const blockType = await tx.blockType.findUnique({
      where: { id: blockTypeId },
    });

    if (!blockType || !blockType.isActive) {
      throw new ApiError(httpStatus.NOT_FOUND, "Active block type not found");
    }

    const batchProductionDate = productionDate
      ? new Date(productionDate)
      : new Date();

    if (Number.isNaN(batchProductionDate.getTime())) {
      throw new ApiError(httpStatus.BAD_REQUEST, "Invalid production date");
    }

    const batchCuringDays =
      Number.isInteger(curingDays) && curingDays >= 0
        ? curingDays
        : blockType.curingDays;

    const readyDate = new Date(batchProductionDate);
    readyDate.setDate(readyDate.getDate() + batchCuringDays);

    // Requires the BatchSequence model in schema.prisma
    const sequence = await tx.batchSequence.upsert({
      where: { id: "batch-number" },
      update: { lastValue: { increment: 1 } },
      create: { id: "batch-number", lastValue: 1 },
    });

    const batchNumber = `BAT-${String(sequence.lastValue).padStart(8, "0")}`;

    const batch = await tx.productionBatch.create({
      data: {
        batchNumber,
        idempotencyKey: idempotencyKey ? String(idempotencyKey) : undefined,
        blockTypeId: blockType.id,
        productionDate: batchProductionDate,
        acceptedQty,
        rejectedQty,
        curingDays: batchCuringDays,
        readyDate,
        status: ProductionStatus.COMPLETED,
        supervisorId: actorId,
        notes: notes || null,
      },
    });

    // Accepted blocks go to curing, rejected blocks to damaged
    await tx.inventoryBalance.upsert({
      where: { blockTypeId: blockType.id },
      create: {
        blockTypeId: blockType.id,
        curingQty: acceptedQty,
        damagedQty: rejectedQty,
      },
      update: {
        curingQty: { increment: acceptedQty },
        ...(rejectedQty > 0 ? { damagedQty: { increment: rejectedQty } } : {}),
      },
    });

    if (acceptedQty > 0) {
      await tx.stockMovement.create({
        data: {
          batchId: batch.id,
          blockTypeId: blockType.id,
          type: StockMovementType.PRODUCTION,
          quantity: acceptedQty,
          createdById: actorId,
          reason: `Accepted production; rejected ${rejectedQty}`,
        },
      });
    }

    if (rejectedQty > 0) {
      await tx.stockMovement.create({
        data: {
          batchId: batch.id,
          blockTypeId: blockType.id,
          type: StockMovementType.DAMAGE,
          quantity: rejectedQty,
          createdById: actorId,
          reason: "Rejected during production quality inspection",
        },
      });
    }

    await tx.auditLog.create({
      data: {
        userId: actorId,
        action: "CREATE_BATCH",
        entity: "ProductionBatch",
        entityId: batch.id,
        newData: { acceptedQty, rejectedQty, readyDate },
      },
    });

    return batch;
  });
};

const approveQuality = async (
  id: string,
  approved: boolean,
  actorId: string,
  reason?: string,
) => {
  if (typeof approved !== "boolean") {
    throw new ApiError(httpStatus.BAD_REQUEST, "approved must be a boolean");
  }

  return prisma.$transaction(async (tx) => {
    const batch = await tx.productionBatch.findUnique({ where: { id } });

    if (!batch) {
      throw new ApiError(httpStatus.NOT_FOUND, "Batch not found");
    }

    if (batch.qualityStatus !== QualityStatus.PENDING) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Quality decision already recorded",
      );
    }

    if (approved && batch.readyDate > new Date()) {
      throw new ApiError(httpStatus.CONFLICT, "Curing period is not complete");
    }

    // Atomic claim prevents duplicate quality decisions
    const claim = await tx.productionBatch.updateMany({
      where: { id, qualityStatus: QualityStatus.PENDING },
      data: {
        qualityStatus: approved
          ? QualityStatus.APPROVED
          : QualityStatus.REJECTED,
        qualityApprovedAt: new Date(),
        qualityApprovedById: actorId,
        notes: reason
          ? [batch.notes, `Quality: ${reason}`].filter(Boolean).join("\n")
          : batch.notes,
      },
    });

    if (claim.count !== 1) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Quality decision was already recorded by another request",
      );
    }

    const updatedBatch = await tx.productionBatch.findUniqueOrThrow({
      where: { id },
    });

    // Move cured stock: curing -> available (approved) or damaged (rejected)
    const inventoryUpdate = await tx.inventoryBalance.updateMany({
      where: {
        blockTypeId: batch.blockTypeId,
        curingQty: { gte: batch.acceptedQty },
      },
      data: {
        curingQty: { decrement: batch.acceptedQty },
        ...(approved
          ? { availableQty: { increment: batch.acceptedQty } }
          : { damagedQty: { increment: batch.acceptedQty } }),
      },
    });

    if (inventoryUpdate.count !== 1) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Inventory curing balance mismatch or changed concurrently",
      );
    }

    await tx.auditLog.create({
      data: {
        userId: actorId,
        action: "QUALITY_DECISION",
        entity: "ProductionBatch",
        entityId: id,
        oldData: { qualityStatus: batch.qualityStatus },
        newData: { qualityStatus: updatedBatch.qualityStatus },
        reason,
      },
    });

    return updatedBatch;
  });
};

const getBatches = async (
  params: {
    searchTerm?: string;
    qualityStatus?: string;
    blockTypeId?: string;
    readyOnly?: boolean;
  },
  options: IPaginationOptions,
) => {
  const { limit, page, skip, sortBy, sortOrder } =
    paginationHelper.calculatePagination(options);

  const { searchTerm, qualityStatus, blockTypeId, readyOnly } = params;

  if (
    qualityStatus &&
    !Object.values(QualityStatus).includes(qualityStatus as QualityStatus)
  ) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid qualityStatus");
  }

  const where: Prisma.ProductionBatchWhereInput = {
    ...(searchTerm && {
      OR: [
        { batchNumber: { contains: searchTerm, mode: "insensitive" } },
        { blockType: { name: { contains: searchTerm, mode: "insensitive" } } },
      ],
    }),
    ...(qualityStatus && { qualityStatus: qualityStatus as QualityStatus }),
    ...(blockTypeId && { blockTypeId }),
    ...(readyOnly && { readyDate: { lte: new Date() } }),
  };

  const orderBy: Prisma.ProductionBatchOrderByWithRelationInput =
    sortBy && sortOrder && BATCH_SORTABLE.includes(sortBy)
      ? { [sortBy]: sortOrder }
      : { productionDate: "desc" };

  const result = await prisma.productionBatch.findMany({
    where,
    skip,
    take: limit,
    orderBy,
    include: {
      blockType: true,
      supervisor: { select: { id: true, name: true } },
    },
  });

  const total = await prisma.productionBatch.count({ where });

  return {
    meta: {
      page,
      limit,
      total,
    },
    data: result,
  };
};

// Totals for the summary cards (independent of pagination)
const getBatchSummary = async () => {
  const [all, pending] = await Promise.all([
    prisma.productionBatch.aggregate({
      _count: { _all: true },
      _sum: { acceptedQty: true, rejectedQty: true },
    }),
    prisma.productionBatch.aggregate({
      where: { qualityStatus: QualityStatus.PENDING },
      _count: { _all: true },
      _sum: { acceptedQty: true },
    }),
  ]);

  return {
    totalBatches: all._count._all,
    acceptedQty: Number(all._sum.acceptedQty || 0),
    rejectedQty: Number(all._sum.rejectedQty || 0),
    pendingCount: pending._count._all,
    pendingQty: Number(pending._sum.acceptedQty || 0),
  };
};

/* -------------------------------------------------------------------------- */
/*                           Production Scheduling                            */
/* -------------------------------------------------------------------------- */

const createSchedule = async (payload: any, actorId: string) => {
  const { blockTypeId, plannedQty, plannedDate, orderId, notes } = payload;

  const scheduleDate = plannedDate ? new Date(plannedDate) : null;

  if (
    !blockTypeId ||
    !Number.isInteger(plannedQty) ||
    plannedQty <= 0 ||
    !scheduleDate ||
    Number.isNaN(scheduleDate.getTime())
  ) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "blockTypeId, valid plannedDate and positive plannedQty are required",
    );
  }

  return prisma.$transaction(async (tx) => {
    const blockType = await tx.blockType.findUnique({
      where: { id: blockTypeId },
    });

    if (!blockType || !blockType.isActive) {
      throw new ApiError(httpStatus.NOT_FOUND, "Active block type not found");
    }

    if (orderId) {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });

      if (!order) {
        throw new ApiError(httpStatus.NOT_FOUND, "Order not found");
      }

      if (
        order.status === OrderStatus.CANCELLED ||
        order.status === OrderStatus.DELIVERED
      ) {
        throw new ApiError(
          httpStatus.CONFLICT,
          "Cannot schedule production for a closed order",
        );
      }

      if (!order.items.some((item) => item.blockTypeId === blockTypeId)) {
        throw new ApiError(
          httpStatus.BAD_REQUEST,
          "Order does not contain this block type",
        );
      }
    }

    // Total production already planned for the selected day (UTC day)
    const start = new Date(scheduleDate);
    start.setUTCHours(0, 0, 0, 0);

    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);

    const existingSchedules = await tx.productionScheduleItem.aggregate({
      where: { plannedDate: { gte: start, lt: end } },
      _sum: { plannedQty: true },
    });

    const capacity = Number(process.env.DAILY_PRODUCTION_CAPACITY || 10000);
    const existingQty = Number(existingSchedules._sum.plannedQty || 0);
    const plannedTotal = existingQty + plannedQty;

    if (plannedTotal > capacity) {
      throw new ApiError(
        httpStatus.CONFLICT,
        `Daily production capacity exceeded (${plannedTotal}/${capacity})`,
      );
    }

    const schedule = await tx.productionScheduleItem.create({
      data: {
        plannedDate: scheduleDate,
        blockTypeId,
        plannedQty,
        orderId: orderId || null,
        notes: notes || null,
        createdById: actorId,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: actorId,
        action: "CREATE_PRODUCTION_SCHEDULE",
        entity: "ProductionScheduleItem",
        entityId: schedule.id,
        newData: { plannedDate: scheduleDate, plannedQty, blockTypeId },
      },
    });

    return schedule;
  });
};

const getSchedule = async (
  params: { from?: string; to?: string; blockTypeId?: string },
  options: IPaginationOptions,
) => {
  const { limit, page, skip, sortBy, sortOrder } =
    paginationHelper.calculatePagination(options);

  const { from, to, blockTypeId } = params;

  const plannedDate: Prisma.DateTimeFilter = {};
  if (from) plannedDate.gte = parseDate(from, "from");
  if (to) plannedDate.lte = parseDate(to, "to", true);

  const where: Prisma.ProductionScheduleItemWhereInput = {
    ...(Object.keys(plannedDate).length > 0 && { plannedDate }),
    ...(blockTypeId && { blockTypeId }),
  };

  const orderBy: Prisma.ProductionScheduleItemOrderByWithRelationInput =
    sortBy && sortOrder && SCHEDULE_SORTABLE.includes(sortBy)
      ? { [sortBy]: sortOrder }
      : { plannedDate: "asc" };

  const result = await prisma.productionScheduleItem.findMany({
    where,
    skip,
    take: limit,
    orderBy,
    include: {
      blockType: true,
      createdBy: { select: { id: true, name: true } },
    },
  });

  const total = await prisma.productionScheduleItem.count({ where });

  return {
    meta: {
      page,
      limit,
      total,
    },
    data: result,
  };
};

/* -------------------------------------------------------------------------- */
/*                              Stock Allocation                              */
/* -------------------------------------------------------------------------- */

const allocateStock = async (payload: any, actorId: string) => {
  const { orderId, batchId, quantity } = payload;

  if (!orderId || !batchId || !Number.isInteger(quantity) || quantity <= 0) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "orderId, batchId and positive quantity are required",
    );
  }

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true, allocations: true },
    });

    if (
      !order ||
      order.status === OrderStatus.CANCELLED ||
      order.status === OrderStatus.DELIVERED
    ) {
      throw new ApiError(httpStatus.NOT_FOUND, "Open order not found");
    }

    const batch = await tx.productionBatch.findUnique({
      where: { id: batchId },
    });

    if (!batch) {
      throw new ApiError(httpStatus.NOT_FOUND, "Production batch not found");
    }

    if (
      batch.qualityStatus !== QualityStatus.APPROVED ||
      batch.readyDate > new Date()
    ) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Batch must be cured and quality-approved",
      );
    }

    const orderItem = order.items.find(
      (item) => item.blockTypeId === batch.blockTypeId,
    );

    if (!orderItem) {
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        "Batch block type is not on the order",
      );
    }

    // Already allocated (and not released) for this order + block type
    const allocatedForOrder = order.allocations
      .filter((allocation) => allocation.blockTypeId === batch.blockTypeId)
      .reduce(
        (total, allocation) =>
          total + allocation.quantity - allocation.releasedQty,
        0,
      );

    if (allocatedForOrder + quantity > orderItem.quantity) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Allocation exceeds remaining order quantity",
      );
    }

    // Remaining capacity of this batch
    const batchAllocation = await tx.stockAllocation.aggregate({
      where: { batchId: batch.id },
      _sum: { quantity: true, releasedQty: true },
    });

    const allocatedFromBatch =
      Number(batchAllocation._sum.quantity || 0) -
      Number(batchAllocation._sum.releasedQty || 0);

    if (allocatedFromBatch + quantity > batch.acceptedQty) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Allocation exceeds this batch's accepted quantity",
      );
    }

    // Atomically reserve batch quantity
    const batchClaim = await tx.productionBatch.updateMany({
      where: {
        id: batch.id,
        qualityStatus: QualityStatus.APPROVED,
        allocatedQty: { lte: batch.acceptedQty - quantity },
      },
      data: { allocatedQty: { increment: quantity } },
    });

    if (batchClaim.count !== 1) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Batch stock has already been allocated or is insufficient",
      );
    }

    // Atomically reserve inventory quantity
    const inventoryClaim = await tx.inventoryBalance.updateMany({
      where: {
        blockTypeId: batch.blockTypeId,
        availableQty: { gte: quantity },
      },
      data: {
        availableQty: { decrement: quantity },
        reservedQty: { increment: quantity },
      },
    });

    if (inventoryClaim.count !== 1) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Available stock is insufficient or changed concurrently",
      );
    }

    const allocation = await tx.stockAllocation.create({
      data: {
        orderId: order.id,
        batchId: batch.id,
        blockTypeId: batch.blockTypeId,
        quantity,
      },
    });

    await tx.stockMovement.create({
      data: {
        batchId: batch.id,
        blockTypeId: batch.blockTypeId,
        type: StockMovementType.RESERVATION,
        quantity,
        referenceId: order.id,
        createdById: actorId,
        reason: `Allocated to ${order.orderNumber}`,
      },
    });

    if (order.status === OrderStatus.CONFIRMED) {
      await tx.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.SCHEDULED },
      });
    }

    await tx.auditLog.create({
      data: {
        userId: actorId,
        action: "ALLOCATE_STOCK",
        entity: "StockAllocation",
        entityId: allocation.id,
        newData: { orderId: order.id, batchId: batch.id, quantity },
      },
    });

    return allocation;
  });
};

const releaseAllocation = async (
  id: string,
  quantity: number,
  reason: string,
  actorId: string,
) => {
  if (!Number.isInteger(quantity) || quantity <= 0 || !reason?.trim()) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Positive quantity and reason are required",
    );
  }

  return prisma.$transaction(async (tx) => {
    const allocation = await tx.stockAllocation.findUnique({ where: { id } });

    if (!allocation) {
      throw new ApiError(httpStatus.NOT_FOUND, "Stock allocation not found");
    }

    // Quantity already assigned to active deliveries cannot be released
    const plannedDeliveries = await tx.deliveryItem.aggregate({
      where: {
        allocationId: id,
        delivery: {
          status: {
            in: [
              DeliveryStatus.PLANNED,
              DeliveryStatus.IN_TRANSIT,
              DeliveryStatus.PARTIALLY_DELIVERED,
            ],
          },
        },
      },
      _sum: { quantity: true },
    });

    const plannedQty = Number(plannedDeliveries._sum.quantity || 0);

    const releasableQty =
      allocation.quantity -
      allocation.deliveredQty -
      allocation.releasedQty -
      plannedQty;

    if (quantity > releasableQty) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Release exceeds undelivered and unplanned allocation",
      );
    }

    // Atomically claim the allocation quantity
    const allocationClaim = await tx.stockAllocation.updateMany({
      where: {
        id,
        releasedQty: allocation.releasedQty,
        deliveredQty: allocation.deliveredQty,
        quantity: allocation.quantity,
      },
      data: { releasedQty: { increment: quantity } },
    });

    if (allocationClaim.count !== 1) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Allocation changed concurrently; please retry",
      );
    }

    // Return reserved stock to available inventory
    const inventoryClaim = await tx.inventoryBalance.updateMany({
      where: {
        blockTypeId: allocation.blockTypeId,
        reservedQty: { gte: quantity },
      },
      data: {
        reservedQty: { decrement: quantity },
        availableQty: { increment: quantity },
      },
    });

    if (inventoryClaim.count !== 1) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Reserved stock changed concurrently",
      );
    }

    // Reduce allocated quantity on the batch
    const batchClaim = await tx.productionBatch.updateMany({
      where: { id: allocation.batchId, allocatedQty: { gte: quantity } },
      data: { allocatedQty: { decrement: quantity } },
    });

    if (batchClaim.count !== 1) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Batch allocation balance mismatch",
      );
    }

    const updatedAllocation = await tx.stockAllocation.findUniqueOrThrow({
      where: { id },
    });

    await tx.stockMovement.create({
      data: {
        batchId: allocation.batchId,
        blockTypeId: allocation.blockTypeId,
        type: StockMovementType.RELEASE,
        quantity,
        referenceId: allocation.orderId,
        reason,
        createdById: actorId,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: actorId,
        action: "RELEASE_STOCK_ALLOCATION",
        entity: "StockAllocation",
        entityId: id,
        oldData: { releasedQty: allocation.releasedQty },
        newData: { releasedQty: updatedAllocation.releasedQty },
        reason,
      },
    });

    return updatedAllocation;
  });
};

const getAllocations = async (
  params: { orderId?: string; batchId?: string },
  options: IPaginationOptions,
) => {
  const { limit, page, skip, sortBy, sortOrder } =
    paginationHelper.calculatePagination(options);

  const { orderId, batchId } = params;

  const where: Prisma.StockAllocationWhereInput = {
    ...(orderId && { orderId }),
    ...(batchId && { batchId }),
  };

  const orderBy: Prisma.StockAllocationOrderByWithRelationInput =
    sortBy && sortOrder && ALLOCATION_SORTABLE.includes(sortBy)
      ? { [sortBy]: sortOrder }
      : { createdAt: "desc" };

  const result = await prisma.stockAllocation.findMany({
    where,
    skip,
    take: limit,
    orderBy,
    include: {
      order: { select: { id: true, orderNumber: true, status: true } },
      batch: { select: { id: true, batchNumber: true, qualityStatus: true } },
      blockType: true,
    },
  });

  const total = await prisma.stockAllocation.count({ where });

  return {
    meta: {
      page,
      limit,
      total,
    },
    data: result,
  };
};

export const ProductionServices = {
  createBatch,
  approveQuality,
  getBatches,
  getBatchSummary,
  createSchedule,
  getSchedule,
  allocateStock,
  releaseAllocation,
  getAllocations,
};
