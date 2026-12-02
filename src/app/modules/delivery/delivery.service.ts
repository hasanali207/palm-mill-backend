import {
  DeliveryStatus,
  OrderStatus,
  Prisma,
  StockMovementType,
  UserRole,
} from "@prisma/client";
import httpStatus from "http-status";

import { paginationHelper } from "../../../helpers/paginationHelper";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import { IPaginationOptions } from "../../interfaces/pagination";

type Actor = { id: string; role: UserRole };

const SORTABLE_FIELDS = [
  "createdAt",
  "plannedDate",
  "actualDate",
  "deliveryNumber",
  "status",
];

const OPEN_STATUSES = [
  DeliveryStatus.PLANNED,
  DeliveryStatus.IN_TRANSIT,
  DeliveryStatus.PARTIALLY_DELIVERED,
  DeliveryStatus.DELIVERED,
  DeliveryStatus.CANCELLED,
];

const listInclude = {
  order: {
    select: {
      id: true,
      orderNumber: true,
      deliveryAddress: true,
      client: { select: { name: true, phone: true } },
    },
  },
  driver: { select: { id: true, name: true, phone: true } },
  items: {
    include: {
      allocation: {
        select: {
          id: true,
          quantity: true,
          deliveredQty: true,
          blockType: { select: { name: true, size: true } },
          batch: { select: { batchNumber: true } },
        },
      },
    },
  },
} satisfies Prisma.DeliveryInclude;

/* -------------------------------------------------------------------------- */
/*                                  Helpers                                   */
/* -------------------------------------------------------------------------- */

// Serializable transactions can fail with P2034 under contention -> retry.
const runSerializable = async <T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  retries = 3,
): Promise<T> => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error: any) {
      if (error?.code === "P2034" && attempt < retries) continue;
      throw error;
    }
  }
};

// Delivery staff only see/act on their own deliveries, sales reps only on their own orders
const buildScope = (actor: Actor): Prisma.DeliveryWhereInput => {
  if (actor.role === UserRole.DELIVERY_STAFF) return { driverId: actor.id };
  if (actor.role === UserRole.SALES_REPRESENTATIVE) {
    return { order: { salesRepId: actor.id } };
  }
  return {};
};

const assertDriverAccess = (
  delivery: { driverId: string | null },
  actor: Actor,
) => {
  if (
    actor.role === UserRole.DELIVERY_STAFF &&
    delivery.driverId !== actor.id
  ) {
    throw new ApiError(
      httpStatus.FORBIDDEN,
      "You can only manage your own deliveries",
    );
  }
};

/* -------------------------------------------------------------------------- */
/*                               Create Delivery                              */
/* -------------------------------------------------------------------------- */

const createDelivery = async (p: any, actor: Actor) => {
  const items: Array<{ allocationId: string; quantity: number }> =
    Array.isArray(p.items) ? p.items : [];

  if (!p.orderId || !p.destination?.trim() || items.length === 0) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "orderId, destination and items are required",
    );
  }

  if (
    items.some(
      (item) =>
        !item.allocationId ||
        !Number.isInteger(item.quantity) ||
        item.quantity <= 0,
    )
  ) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Each item needs an allocationId and a positive whole quantity",
    );
  }

  if (new Set(items.map((item) => item.allocationId)).size !== items.length) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Each allocation may appear only once per delivery",
    );
  }

  const deliveryCost =
    p.deliveryCost === undefined || p.deliveryCost === ""
      ? 0
      : Number(p.deliveryCost);

  if (!Number.isFinite(deliveryCost) || deliveryCost < 0) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid delivery cost");
  }

  const plannedDate = p.plannedDate ? new Date(p.plannedDate) : undefined;

  if (plannedDate && Number.isNaN(plannedDate.getTime())) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid planned date");
  }

  return runSerializable(async (tx) => {
    // Prevent duplicate requests
    if (p.idempotencyKey) {
      const existing = await tx.delivery.findUnique({
        where: { idempotencyKey: String(p.idempotencyKey) },
        include: { items: true },
      });

      if (existing) return existing;
    }

    const order = await tx.order.findUnique({ where: { id: p.orderId } });

    if (
      !order ||
      order.status === OrderStatus.CANCELLED ||
      order.status === OrderStatus.DELIVERED
    ) {
      throw new ApiError(httpStatus.NOT_FOUND, "Active order not found");
    }

    if (p.driverId) {
      const driver = await tx.user.findUnique({ where: { id: p.driverId } });

      if (
        !driver ||
        !driver.isActive ||
        driver.role !== UserRole.DELIVERY_STAFF
      ) {
        throw new ApiError(
          httpStatus.BAD_REQUEST,
          "Driver must be an active delivery staff member",
        );
      }
    }

    // Requires the DeliverySequence model in schema.prisma
    const sequence = await tx.deliverySequence.upsert({
      where: { id: "delivery-number" },
      update: { lastValue: { increment: 1 } },
      create: { id: "delivery-number", lastValue: 1 },
    });

    const delivery = await tx.delivery.create({
      data: {
        deliveryNumber: `DEL-${String(sequence.lastValue).padStart(8, "0")}`,
        idempotencyKey: p.idempotencyKey ? String(p.idempotencyKey) : undefined,
        orderId: order.id,
        driverId: p.driverId || null,
        plannedDate,
        vehicle: p.vehicle?.trim() || null,
        destination: p.destination.trim(),
        deliveryCost,
        status: DeliveryStatus.PLANNED,
      },
    });

    for (const item of items) {
      const allocation = await tx.stockAllocation.findUnique({
        where: { id: item.allocationId },
      });

      if (!allocation || allocation.orderId !== order.id) {
        throw new ApiError(
          httpStatus.BAD_REQUEST,
          "Allocation does not belong to this order",
        );
      }

      const alreadyPlanned = await tx.deliveryItem.aggregate({
        where: {
          allocationId: allocation.id,
          delivery: { status: { in: OPEN_STATUSES } },
        },
        _sum: { quantity: true },
      });

      const plannedQty = Number(alreadyPlanned._sum.quantity || 0);

      if (
        allocation.quantity -
          allocation.deliveredQty -
          allocation.releasedQty -
          plannedQty <
        item.quantity
      ) {
        throw new ApiError(
          httpStatus.CONFLICT,
          "Delivery exceeds unplanned allocation quantity",
        );
      }

      const batch = await tx.productionBatch.findUnique({
        where: { id: allocation.batchId },
      });

      if (
        !batch ||
        batch.qualityStatus !== "APPROVED" ||
        batch.readyDate > new Date()
      ) {
        throw new ApiError(
          httpStatus.CONFLICT,
          "Batch is not cured and quality-approved",
        );
      }

      const balance = await tx.inventoryBalance.findUnique({
        where: { blockTypeId: allocation.blockTypeId },
      });

      if (!balance || balance.reservedQty < item.quantity) {
        throw new ApiError(
          httpStatus.CONFLICT,
          "Reserved stock is insufficient",
        );
      }

      await tx.deliveryItem.create({
        data: {
          deliveryId: delivery.id,
          allocationId: allocation.id,
          quantity: item.quantity,
        },
      });

      // A planned delivery does not consume stock. Stock is deducted only when the
      // recipient confirms the trip, so planned/cancelled trips never corrupt inventory.
    }

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "CREATE_DELIVERY",
        entity: "Delivery",
        entityId: delivery.id,
        newData: { deliveryNumber: delivery.deliveryNumber, items },
      },
    });

    return tx.delivery.findUnique({
      where: { id: delivery.id },
      include: { items: true },
    });
  });
};

/* -------------------------------------------------------------------------- */
/*                         Start / Confirm / Cancel                           */
/* -------------------------------------------------------------------------- */

const startDelivery = async (id: string, actor: Actor) => {
  return prisma.$transaction(async (tx) => {
    const delivery = await tx.delivery.findUnique({ where: { id } });

    if (!delivery) {
      throw new ApiError(httpStatus.NOT_FOUND, "Delivery not found");
    }

    assertDriverAccess(delivery, actor);

    if (delivery.status !== DeliveryStatus.PLANNED) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Only planned deliveries can be started",
      );
    }

    const claim = await tx.delivery.updateMany({
      where: { id, status: DeliveryStatus.PLANNED },
      data: { status: DeliveryStatus.IN_TRANSIT },
    });

    if (claim.count !== 1) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Delivery was already updated by another request",
      );
    }

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "START_DELIVERY",
        entity: "Delivery",
        entityId: id,
        oldData: { status: delivery.status },
        newData: { status: DeliveryStatus.IN_TRANSIT },
      },
    });

    return tx.delivery.findUniqueOrThrow({ where: { id } });
  });
};

const confirmDelivery = async (id: string, p: any, actor: Actor) => {
  if (!p.recipientName?.trim()) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Recipient name is required");
  }

  const actualDate = p.actualDate ? new Date(p.actualDate) : new Date();

  if (Number.isNaN(actualDate.getTime())) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid actual date");
  }

  return runSerializable(async (tx) => {
    const d = await tx.delivery.findUnique({
      where: { id },
      include: { items: { include: { allocation: true } } },
    });

    if (!d) {
      throw new ApiError(httpStatus.NOT_FOUND, "Delivery not found");
    }

    assertDriverAccess(d, actor);

    if (!OPEN_STATUSES.includes(d.status)) {
      throw new ApiError(httpStatus.CONFLICT, "Delivery is already closed");
    }

    // Claim the delivery first so a concurrent confirmation cannot apply twice
    const claim = await tx.delivery.updateMany({
      where: { id, status: { in: OPEN_STATUSES } },
      data: {
        status: DeliveryStatus.DELIVERED,
        actualDate,
        recipientName: p.recipientName.trim(),
        confirmation: p.confirmation?.trim() || null,
        proofUrl: p.proofUrl?.trim() || null,
      },
    });

    if (claim.count !== 1) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Delivery was already closed by another request",
      );
    }

    for (const item of d.items) {
      const allocation = item.allocation;

      if (
        allocation.quantity - allocation.deliveredQty - allocation.releasedQty <
        item.quantity
      ) {
        throw new ApiError(
          httpStatus.CONFLICT,
          "Delivery exceeds remaining allocation",
        );
      }

      const allocationClaim = await tx.stockAllocation.updateMany({
        where: {
          id: allocation.id,
          deliveredQty: allocation.deliveredQty,
          releasedQty: allocation.releasedQty,
        },
        data: { deliveredQty: { increment: item.quantity } },
      });

      if (allocationClaim.count !== 1) {
        throw new ApiError(
          httpStatus.CONFLICT,
          "Allocation changed concurrently; reload and retry",
        );
      }

      const balanceClaim = await tx.inventoryBalance.updateMany({
        where: {
          blockTypeId: allocation.blockTypeId,
          reservedQty: { gte: item.quantity },
        },
        data: {
          reservedQty: { decrement: item.quantity },
          deliveredQty: { increment: item.quantity },
        },
      });

      if (balanceClaim.count !== 1) {
        throw new ApiError(
          httpStatus.CONFLICT,
          "Reserved stock is insufficient or changed concurrently",
        );
      }

      await tx.stockMovement.create({
        data: {
          batchId: allocation.batchId,
          blockTypeId: allocation.blockTypeId,
          type: StockMovementType.DELIVERY,
          quantity: item.quantity,
          referenceId: d.id,
          createdById: actor.id,
        },
      });
    }

    const updated = await tx.delivery.findUniqueOrThrow({ where: { id } });

    // Update order status from delivered quantities
    const order = await tx.order.findUnique({
      where: { id: d.orderId },
      include: { items: true, allocations: true },
    });

    let orderStatus: OrderStatus | undefined;

    if (order) {
      const allDone = order.items.every(
        (orderItem) =>
          order.allocations
            .filter((a) => a.blockTypeId === orderItem.blockTypeId)
            .reduce((sum, a) => sum + a.deliveredQty, 0) >= orderItem.quantity,
      );

      const anyDone = order.allocations.some((a) => a.deliveredQty > 0);

      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          status: allDone
            ? OrderStatus.DELIVERED
            : anyDone
              ? OrderStatus.PARTIALLY_DELIVERED
              : order.status,
          deliveredAt: allDone ? new Date() : undefined,
        },
      });

      orderStatus = updatedOrder.status;
    }

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "CONFIRM_DELIVERY",
        entity: "Delivery",
        entityId: id,
        newData: { status: updated.status, orderStatus },
      },
    });

    return updated;
  });
};

const cancelDelivery = async (id: string, reason: string, actor: Actor) => {
  if (!reason?.trim()) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Cancellation reason is required",
    );
  }

  return prisma.$transaction(async (tx) => {
    const delivery = await tx.delivery.findUnique({ where: { id } });

    if (!delivery) {
      throw new ApiError(httpStatus.NOT_FOUND, "Delivery not found");
    }

    if (!OPEN_STATUSES.includes(delivery.status)) {
      throw new ApiError(httpStatus.CONFLICT, "Delivery is already closed");
    }

    // Planned deliveries never consumed stock, so nothing to restore
    const claim = await tx.delivery.updateMany({
      where: { id, status: { in: OPEN_STATUSES } },
      data: { status: DeliveryStatus.CANCELLED },
    });

    if (claim.count !== 1) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "Delivery was already closed by another request",
      );
    }

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "CANCEL_DELIVERY",
        entity: "Delivery",
        entityId: id,
        oldData: { status: delivery.status },
        newData: { status: DeliveryStatus.CANCELLED },
        reason: reason.trim(),
      },
    });

    return tx.delivery.findUniqueOrThrow({ where: { id } });
  });
};

/* -------------------------------------------------------------------------- */
/*                                  Queries                                   */
/* -------------------------------------------------------------------------- */

const getDeliveries = async (
  params: {
    searchTerm?: string;
    status?: string;
    orderId?: string;
    driverId?: string;
    from?: string;
    to?: string;
  },
  options: IPaginationOptions,
  actor: Actor,
) => {
  const { limit, page, skip, sortBy, sortOrder } =
    paginationHelper.calculatePagination(options);

  const { searchTerm, status, orderId, driverId, from, to } = params;

  if (
    status &&
    !Object.values(DeliveryStatus).includes(status as DeliveryStatus)
  ) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid status");
  }

  const createdAt: Prisma.DateTimeFilter = {};

  if (from) {
    const fromDate = new Date(from);
    if (Number.isNaN(fromDate.getTime())) {
      throw new ApiError(httpStatus.BAD_REQUEST, "Invalid from date");
    }
    createdAt.gte = fromDate;
  }

  if (to) {
    const toDate = new Date(to);
    if (Number.isNaN(toDate.getTime())) {
      throw new ApiError(httpStatus.BAD_REQUEST, "Invalid to date");
    }
    toDate.setUTCHours(23, 59, 59, 999);
    createdAt.lte = toDate;
  }

  const where: Prisma.DeliveryWhereInput = {
    ...buildScope(actor),
    ...(searchTerm && {
      OR: [
        { deliveryNumber: { contains: searchTerm, mode: "insensitive" } },
        { destination: { contains: searchTerm, mode: "insensitive" } },
        { vehicle: { contains: searchTerm, mode: "insensitive" } },
        {
          order: { orderNumber: { contains: searchTerm, mode: "insensitive" } },
        },
        {
          order: {
            client: { name: { contains: searchTerm, mode: "insensitive" } },
          },
        },
      ],
    }),
    ...(status && { status: status as DeliveryStatus }),
    ...(orderId && { orderId }),
    ...(driverId && actor.role !== UserRole.DELIVERY_STAFF && { driverId }),
    ...(Object.keys(createdAt).length > 0 && { createdAt }),
  };

  const orderBy: Prisma.DeliveryOrderByWithRelationInput =
    sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
      ? { [sortBy]: sortOrder }
      : { createdAt: "desc" };

  const result = await prisma.delivery.findMany({
    where,
    skip,
    take: limit,
    orderBy,
    include: listInclude,
  });

  const total = await prisma.delivery.count({ where });

  return {
    meta: {
      page,
      limit,
      total,
    },
    data: result,
  };
};

// Counts per status for the summary cards (independent of pagination)
const getDeliverySummary = async (actor: Actor) => {
  const grouped = await prisma.delivery.groupBy({
    by: ["status"],
    where: buildScope(actor),
    _count: { _all: true },
  });

  const byStatus: Record<string, number> = {
    PLANNED: 0,
    IN_TRANSIT: 0,
    PARTIALLY_DELIVERED: 0,
    DELIVERED: 0,
    CANCELLED: 0,
  };

  let total = 0;

  for (const row of grouped) {
    byStatus[row.status] = row._count._all;
    total += row._count._all;
  }

  return { total, byStatus };
};

const getDeliveryById = async (id: string, actor: Actor) => {
  const delivery = await prisma.delivery.findUnique({
    where: { id },
    include: listInclude,
  });

  if (!delivery) {
    throw new ApiError(httpStatus.NOT_FOUND, "Delivery not found");
  }

  if (actor.role === UserRole.DELIVERY_STAFF)
    assertDriverAccess(delivery, actor);

  if (actor.role === UserRole.SALES_REPRESENTATIVE) {
    const order = await prisma.order.findUnique({
      where: { id: delivery.orderId },
      select: { salesRepId: true },
    });

    if (order?.salesRepId !== actor.id) {
      throw new ApiError(
        httpStatus.FORBIDDEN,
        "You cannot access this delivery",
      );
    }
  }

  return delivery;
};

// Drivers for the "assign driver" dropdown
const getDrivers = async () => {
  return prisma.user.findMany({
    where: { role: UserRole.DELIVERY_STAFF, isActive: true },
    select: { id: true, name: true, phone: true },
    orderBy: { name: "asc" },
  });
};

export const DeliveryServices = {
  createDelivery,
  startDelivery,
  confirmDelivery,
  cancelDelivery,
  getDeliveries,
  getDeliverySummary,
  getDeliveryById,
  getDrivers,
};
