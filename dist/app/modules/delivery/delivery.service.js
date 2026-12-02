"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DeliveryServices = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const SORTABLE_FIELDS = [
    "createdAt",
    "plannedDate",
    "actualDate",
    "deliveryNumber",
    "status",
];
const OPEN_STATUSES = [
    client_1.DeliveryStatus.PLANNED,
    client_1.DeliveryStatus.IN_TRANSIT,
    client_1.DeliveryStatus.PARTIALLY_DELIVERED,
    client_1.DeliveryStatus.DELIVERED,
    client_1.DeliveryStatus.CANCELLED,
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
};
/* -------------------------------------------------------------------------- */
/*                                  Helpers                                   */
/* -------------------------------------------------------------------------- */
// Serializable transactions can fail with P2034 under contention -> retry.
const runSerializable = async (fn, retries = 3) => {
    for (let attempt = 0;; attempt++) {
        try {
            return await prisma_1.default.$transaction(fn, {
                isolationLevel: client_1.Prisma.TransactionIsolationLevel.Serializable,
            });
        }
        catch (error) {
            if (error?.code === "P2034" && attempt < retries)
                continue;
            throw error;
        }
    }
};
// Delivery staff only see/act on their own deliveries, sales reps only on their own orders
const buildScope = (actor) => {
    if (actor.role === client_1.UserRole.DELIVERY_STAFF)
        return { driverId: actor.id };
    if (actor.role === client_1.UserRole.SALES_REPRESENTATIVE) {
        return { order: { salesRepId: actor.id } };
    }
    return {};
};
const assertDriverAccess = (delivery, actor) => {
    if (actor.role === client_1.UserRole.DELIVERY_STAFF &&
        delivery.driverId !== actor.id) {
        throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "You can only manage your own deliveries");
    }
};
/* -------------------------------------------------------------------------- */
/*                               Create Delivery                              */
/* -------------------------------------------------------------------------- */
const createDelivery = async (p, actor) => {
    const items = Array.isArray(p.items) ? p.items : [];
    if (!p.orderId || !p.destination?.trim() || items.length === 0) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "orderId, destination and items are required");
    }
    if (items.some((item) => !item.allocationId ||
        !Number.isInteger(item.quantity) ||
        item.quantity <= 0)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Each item needs an allocationId and a positive whole quantity");
    }
    if (new Set(items.map((item) => item.allocationId)).size !== items.length) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Each allocation may appear only once per delivery");
    }
    const deliveryCost = p.deliveryCost === undefined || p.deliveryCost === ""
        ? 0
        : Number(p.deliveryCost);
    if (!Number.isFinite(deliveryCost) || deliveryCost < 0) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid delivery cost");
    }
    const plannedDate = p.plannedDate ? new Date(p.plannedDate) : undefined;
    if (plannedDate && Number.isNaN(plannedDate.getTime())) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid planned date");
    }
    return runSerializable(async (tx) => {
        // Prevent duplicate requests
        if (p.idempotencyKey) {
            const existing = await tx.delivery.findUnique({
                where: { idempotencyKey: String(p.idempotencyKey) },
                include: { items: true },
            });
            if (existing)
                return existing;
        }
        const order = await tx.order.findUnique({ where: { id: p.orderId } });
        if (!order ||
            order.status === client_1.OrderStatus.CANCELLED ||
            order.status === client_1.OrderStatus.DELIVERED) {
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Active order not found");
        }
        if (p.driverId) {
            const driver = await tx.user.findUnique({ where: { id: p.driverId } });
            if (!driver ||
                !driver.isActive ||
                driver.role !== client_1.UserRole.DELIVERY_STAFF) {
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Driver must be an active delivery staff member");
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
                status: client_1.DeliveryStatus.PLANNED,
            },
        });
        for (const item of items) {
            const allocation = await tx.stockAllocation.findUnique({
                where: { id: item.allocationId },
            });
            if (!allocation || allocation.orderId !== order.id) {
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Allocation does not belong to this order");
            }
            const alreadyPlanned = await tx.deliveryItem.aggregate({
                where: {
                    allocationId: allocation.id,
                    delivery: { status: { in: OPEN_STATUSES } },
                },
                _sum: { quantity: true },
            });
            const plannedQty = Number(alreadyPlanned._sum.quantity || 0);
            if (allocation.quantity -
                allocation.deliveredQty -
                allocation.releasedQty -
                plannedQty <
                item.quantity) {
                throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Delivery exceeds unplanned allocation quantity");
            }
            const batch = await tx.productionBatch.findUnique({
                where: { id: allocation.batchId },
            });
            if (!batch ||
                batch.qualityStatus !== "APPROVED" ||
                batch.readyDate > new Date()) {
                throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Batch is not cured and quality-approved");
            }
            const balance = await tx.inventoryBalance.findUnique({
                where: { blockTypeId: allocation.blockTypeId },
            });
            if (!balance || balance.reservedQty < item.quantity) {
                throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Reserved stock is insufficient");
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
const startDelivery = async (id, actor) => {
    return prisma_1.default.$transaction(async (tx) => {
        const delivery = await tx.delivery.findUnique({ where: { id } });
        if (!delivery) {
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Delivery not found");
        }
        assertDriverAccess(delivery, actor);
        if (delivery.status !== client_1.DeliveryStatus.PLANNED) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Only planned deliveries can be started");
        }
        const claim = await tx.delivery.updateMany({
            where: { id, status: client_1.DeliveryStatus.PLANNED },
            data: { status: client_1.DeliveryStatus.IN_TRANSIT },
        });
        if (claim.count !== 1) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Delivery was already updated by another request");
        }
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "START_DELIVERY",
                entity: "Delivery",
                entityId: id,
                oldData: { status: delivery.status },
                newData: { status: client_1.DeliveryStatus.IN_TRANSIT },
            },
        });
        return tx.delivery.findUniqueOrThrow({ where: { id } });
    });
};
const confirmDelivery = async (id, p, actor) => {
    if (!p.recipientName?.trim()) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Recipient name is required");
    }
    const actualDate = p.actualDate ? new Date(p.actualDate) : new Date();
    if (Number.isNaN(actualDate.getTime())) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid actual date");
    }
    return runSerializable(async (tx) => {
        const d = await tx.delivery.findUnique({
            where: { id },
            include: { items: { include: { allocation: true } } },
        });
        if (!d) {
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Delivery not found");
        }
        assertDriverAccess(d, actor);
        if (!OPEN_STATUSES.includes(d.status)) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Delivery is already closed");
        }
        // Claim the delivery first so a concurrent confirmation cannot apply twice
        const claim = await tx.delivery.updateMany({
            where: { id, status: { in: OPEN_STATUSES } },
            data: {
                status: client_1.DeliveryStatus.DELIVERED,
                actualDate,
                recipientName: p.recipientName.trim(),
                confirmation: p.confirmation?.trim() || null,
                proofUrl: p.proofUrl?.trim() || null,
            },
        });
        if (claim.count !== 1) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Delivery was already closed by another request");
        }
        for (const item of d.items) {
            const allocation = item.allocation;
            if (allocation.quantity - allocation.deliveredQty - allocation.releasedQty <
                item.quantity) {
                throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Delivery exceeds remaining allocation");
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
                throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Allocation changed concurrently; reload and retry");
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
                throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Reserved stock is insufficient or changed concurrently");
            }
            await tx.stockMovement.create({
                data: {
                    batchId: allocation.batchId,
                    blockTypeId: allocation.blockTypeId,
                    type: client_1.StockMovementType.DELIVERY,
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
        let orderStatus;
        if (order) {
            const allDone = order.items.every((orderItem) => order.allocations
                .filter((a) => a.blockTypeId === orderItem.blockTypeId)
                .reduce((sum, a) => sum + a.deliveredQty, 0) >= orderItem.quantity);
            const anyDone = order.allocations.some((a) => a.deliveredQty > 0);
            const updatedOrder = await tx.order.update({
                where: { id: order.id },
                data: {
                    status: allDone
                        ? client_1.OrderStatus.DELIVERED
                        : anyDone
                            ? client_1.OrderStatus.PARTIALLY_DELIVERED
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
const cancelDelivery = async (id, reason, actor) => {
    if (!reason?.trim()) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Cancellation reason is required");
    }
    return prisma_1.default.$transaction(async (tx) => {
        const delivery = await tx.delivery.findUnique({ where: { id } });
        if (!delivery) {
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Delivery not found");
        }
        if (!OPEN_STATUSES.includes(delivery.status)) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Delivery is already closed");
        }
        // Planned deliveries never consumed stock, so nothing to restore
        const claim = await tx.delivery.updateMany({
            where: { id, status: { in: OPEN_STATUSES } },
            data: { status: client_1.DeliveryStatus.CANCELLED },
        });
        if (claim.count !== 1) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Delivery was already closed by another request");
        }
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "CANCEL_DELIVERY",
                entity: "Delivery",
                entityId: id,
                oldData: { status: delivery.status },
                newData: { status: client_1.DeliveryStatus.CANCELLED },
                reason: reason.trim(),
            },
        });
        return tx.delivery.findUniqueOrThrow({ where: { id } });
    });
};
/* -------------------------------------------------------------------------- */
/*                                  Queries                                   */
/* -------------------------------------------------------------------------- */
const getDeliveries = async (params, options, actor) => {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper_1.paginationHelper.calculatePagination(options);
    const { searchTerm, status, orderId, driverId, from, to } = params;
    if (status &&
        !Object.values(client_1.DeliveryStatus).includes(status)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid status");
    }
    const createdAt = {};
    if (from) {
        const fromDate = new Date(from);
        if (Number.isNaN(fromDate.getTime())) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid from date");
        }
        createdAt.gte = fromDate;
    }
    if (to) {
        const toDate = new Date(to);
        if (Number.isNaN(toDate.getTime())) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid to date");
        }
        toDate.setUTCHours(23, 59, 59, 999);
        createdAt.lte = toDate;
    }
    const where = {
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
        ...(status && { status: status }),
        ...(orderId && { orderId }),
        ...(driverId && actor.role !== client_1.UserRole.DELIVERY_STAFF && { driverId }),
        ...(Object.keys(createdAt).length > 0 && { createdAt }),
    };
    const orderBy = sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
        ? { [sortBy]: sortOrder }
        : { createdAt: "desc" };
    const result = await prisma_1.default.delivery.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: listInclude,
    });
    const total = await prisma_1.default.delivery.count({ where });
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
const getDeliverySummary = async (actor) => {
    const grouped = await prisma_1.default.delivery.groupBy({
        by: ["status"],
        where: buildScope(actor),
        _count: { _all: true },
    });
    const byStatus = {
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
const getDeliveryById = async (id, actor) => {
    const delivery = await prisma_1.default.delivery.findUnique({
        where: { id },
        include: listInclude,
    });
    if (!delivery) {
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Delivery not found");
    }
    if (actor.role === client_1.UserRole.DELIVERY_STAFF)
        assertDriverAccess(delivery, actor);
    if (actor.role === client_1.UserRole.SALES_REPRESENTATIVE) {
        const order = await prisma_1.default.order.findUnique({
            where: { id: delivery.orderId },
            select: { salesRepId: true },
        });
        if (order?.salesRepId !== actor.id) {
            throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "You cannot access this delivery");
        }
    }
    return delivery;
};
// Drivers for the "assign driver" dropdown
const getDrivers = async () => {
    return prisma_1.default.user.findMany({
        where: { role: client_1.UserRole.DELIVERY_STAFF, isActive: true },
        select: { id: true, name: true, phone: true },
        orderBy: { name: "asc" },
    });
};
exports.DeliveryServices = {
    createDelivery,
    startDelivery,
    confirmDelivery,
    cancelDelivery,
    getDeliveries,
    getDeliverySummary,
    getDeliveryById,
    getDrivers,
};
