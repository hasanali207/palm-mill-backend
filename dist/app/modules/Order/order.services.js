"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderServices = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const SEARCHABLE_FIELDS = ["orderNumber"];
const isSalesRep = (actor) => actor.role === "SALES_REPRESENTATIVE";
// ========================================
// CREATE ORDER
// ========================================
const createOrder = async (payload, actor) => {
    const actorId = actor.id;
    if (!payload.clientId ||
        !payload.deliveryAddress ||
        !Array.isArray(payload.items) ||
        payload.items.length === 0) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "clientId, deliveryAddress and items are required");
    }
    if (payload.items.some((item) => !item.blockTypeId ||
        !Number.isInteger(item.quantity) ||
        item.quantity <= 0 ||
        !Number.isFinite(Number(item.unitPrice)) ||
        Number(item.unitPrice) < 0)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid order item");
    }
    if (new Set(payload.items.map((item) => item.blockTypeId)).size !==
        payload.items.length) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Duplicate block type");
    }
    const discount = Number(payload.discount ?? 0);
    const deliveryFee = Number(payload.deliveryFee ?? 0);
    const subtotal = payload.items.reduce((sum, item) => sum + item.quantity * Number(item.unitPrice), 0);
    if (!Number.isFinite(discount) ||
        !Number.isFinite(deliveryFee) ||
        discount < 0 ||
        deliveryFee < 0 ||
        discount > subtotal) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid discount or delivery fee");
    }
    return prisma_1.default.$transaction(async (tx) => {
        // Idempotency check
        if (payload.idempotencyKey) {
            const existing = await tx.order.findUnique({
                where: {
                    idempotencyKey: String(payload.idempotencyKey),
                },
                include: {
                    client: true,
                    items: {
                        include: { blockType: true },
                    },
                },
            });
            if (existing) {
                if (isSalesRep(actor) && existing.salesRepId !== actorId) {
                    throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "Forbidden");
                }
                return existing;
            }
        }
        // Client validation
        const client = await tx.client.findUnique({
            where: { id: payload.clientId },
        });
        if (!client) {
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Client not found");
        }
        if (isSalesRep(actor) && client.salesRepId !== actorId) {
            throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "You may only create orders for your assigned clients");
        }
        if (isSalesRep(actor) &&
            payload.salesRepId &&
            payload.salesRepId !== actorId) {
            throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "Sales representatives may only create orders assigned to themselves");
        }
        // Validate active block types
        const blockTypeIds = payload.items.map((item) => item.blockTypeId);
        const blockTypes = await tx.blockType.findMany({
            where: {
                id: { in: blockTypeIds },
                isActive: true,
            },
            select: { id: true },
        });
        if (blockTypes.length !== blockTypeIds.length) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid or inactive block type");
        }
        const sequence = await tx.orderSequence.upsert({
            where: {
                id: "order-number",
            },
            update: {
                lastValue: {
                    increment: 1,
                },
            },
            create: {
                id: "order-number",
                lastValue: 1,
            },
        });
        const orderNumber = `ORD-${String(sequence.lastValue).padStart(8, "0")}`;
        const order = await tx.order.create({
            data: {
                orderNumber,
                idempotencyKey: payload.idempotencyKey
                    ? String(payload.idempotencyKey)
                    : undefined,
                clientId: payload.clientId,
                salesRepId: isSalesRep(actor) ? actorId : payload.salesRepId || actorId,
                deliveryAddress: payload.deliveryAddress,
                deliveryInstructions: payload.deliveryInstructions,
                notes: payload.notes,
                discount: new client_1.Prisma.Decimal(discount),
                deliveryFee: new client_1.Prisma.Decimal(deliveryFee),
                plannedStartDate: payload.plannedStartDate
                    ? new Date(payload.plannedStartDate)
                    : undefined,
                plannedCompletionDate: payload.plannedCompletionDate
                    ? new Date(payload.plannedCompletionDate)
                    : undefined,
                promisedDeliveryDate: payload.promisedDeliveryDate
                    ? new Date(payload.promisedDeliveryDate)
                    : undefined,
                items: {
                    create: payload.items.map((item) => ({
                        blockTypeId: item.blockTypeId,
                        quantity: item.quantity,
                        unitPrice: new client_1.Prisma.Decimal(Number(item.unitPrice)),
                    })),
                },
            },
            include: {
                client: true,
                items: {
                    include: { blockType: true },
                },
            },
        });
        await tx.auditLog.create({
            data: {
                userId: actorId,
                action: "CREATE",
                entity: "Order",
                entityId: order.id,
                newData: {
                    orderNumber,
                    total: subtotal - discount + deliveryFee,
                },
            },
        });
        return order;
    });
};
// ========================================
// GET ALL ORDERS WITH PAGINATION
// ========================================
const getAllOrders = async (params, options, actor) => {
    const { limit, page, skip } = paginationHelper_1.paginationHelper.calculatePagination(options);
    const { searchTerm, status, clientId } = params;
    const where = {
        ...(status && { status }),
        ...(clientId && { clientId }),
        ...(searchTerm && {
            OR: [
                ...SEARCHABLE_FIELDS.map((field) => ({
                    [field]: {
                        contains: searchTerm,
                        mode: "insensitive",
                    },
                })),
                {
                    client: {
                        name: {
                            contains: searchTerm,
                            mode: "insensitive",
                        },
                    },
                },
            ],
        }),
        ...(isSalesRep(actor) && {
            salesRepId: actor.id,
        }),
    };
    const [result, total] = await Promise.all([
        prisma_1.default.order.findMany({
            where,
            skip,
            take: limit,
            orderBy: { createdAt: "desc" },
            include: {
                client: true,
                salesRep: {
                    select: { id: true, name: true },
                },
                items: {
                    include: { blockType: true },
                },
            },
        }),
        prisma_1.default.order.count({ where }),
    ]);
    const data = result.map((order) => {
        const subtotal = order.items.reduce((sum, item) => sum + Number(item.unitPrice) * item.quantity, 0);
        const total = subtotal - Number(order.discount) + Number(order.deliveryFee);
        return {
            ...order,
            subtotal,
            total,
        };
    });
    return {
        meta: {
            page,
            limit,
            total,
        },
        data,
    };
};
// ========================================
// GET ORDER BY ID
// ========================================
const getOrderById = async (id, actor) => {
    const order = await prisma_1.default.order.findUnique({
        where: { id },
        include: {
            client: true,
            salesRep: {
                select: { id: true, name: true },
            },
            items: {
                include: { blockType: true },
            },
            payments: true,
            deliveries: {
                include: { items: true },
            },
            allocations: true,
        },
    });
    if (!order) {
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Order not found");
    }
    if (isSalesRep(actor) && order.salesRepId !== actor.id) {
        throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "You cannot access this order");
    }
    const subtotal = order.items.reduce((sum, item) => sum + Number(item.unitPrice) * item.quantity, 0);
    const total = subtotal - Number(order.discount) + Number(order.deliveryFee);
    const paid = order.payments
        .filter((payment) => payment.status === "COMPLETED")
        .reduce((sum, payment) => sum +
        (payment.type === "PAYMENT"
            ? Number(payment.amount)
            : payment.type === "REFUND"
                ? -Number(payment.amount)
                : 0), 0);
    const dayMs = 86400000;
    const plannedLeadTimeDays = order.promisedDeliveryDate
        ? Math.ceil((order.promisedDeliveryDate.getTime() - order.orderDate.getTime()) /
            dayMs)
        : null;
    const actualLeadTimeDays = order.deliveredAt
        ? Math.ceil((order.deliveredAt.getTime() - order.orderDate.getTime()) / dayMs)
        : null;
    const daysOverdue = order.promisedDeliveryDate &&
        order.status !== client_1.OrderStatus.DELIVERED &&
        order.status !== client_1.OrderStatus.CANCELLED &&
        Date.now() > order.promisedDeliveryDate.getTime()
        ? Math.floor((Date.now() - order.promisedDeliveryDate.getTime()) / dayMs)
        : 0;
    const remainingProduction = order.items.map((item) => {
        const allocations = order.allocations.filter((allocation) => allocation.blockTypeId === item.blockTypeId);
        const allocatedQty = allocations.reduce((sum, allocation) => sum + allocation.quantity - allocation.releasedQty, 0);
        return {
            blockTypeId: item.blockTypeId,
            orderedQty: item.quantity,
            allocatedQty,
            remainingQty: Math.max(0, item.quantity - allocatedQty),
        };
    });
    const remainingDelivery = order.items.map((item) => {
        const allocations = order.allocations.filter((allocation) => allocation.blockTypeId === item.blockTypeId);
        const deliveredQty = allocations.reduce((sum, allocation) => sum + allocation.deliveredQty, 0);
        return {
            blockTypeId: item.blockTypeId,
            orderedQty: item.quantity,
            deliveredQty,
            remainingQty: Math.max(0, item.quantity - deliveredQty),
        };
    });
    return {
        ...order,
        subtotal,
        total,
        paid,
        outstanding: total - paid,
        plannedLeadTimeDays,
        actualLeadTimeDays,
        daysOverdue,
        remainingProduction,
        remainingDelivery,
    };
};
// ========================================
// CANCEL ORDER
// ========================================
const cancelOrder = async (id, reason, actor) => {
    if (!reason?.trim()) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Cancellation reason required");
    }
    const NON_CANCELLABLE_STATUSES = [
        client_1.OrderStatus.DELIVERED,
        client_1.OrderStatus.CANCELLED,
    ];
    return prisma_1.default.$transaction(async (tx) => {
        const order = await tx.order.findUnique({
            where: { id },
            include: { allocations: true },
        });
        if (!order) {
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Order not found");
        }
        if (isSalesRep(actor) && order.salesRepId !== actor.id) {
            throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "You cannot cancel this order");
        }
        if (NON_CANCELLABLE_STATUSES.includes(order.status)) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Order cannot be cancelled");
        }
        const hasReservedStock = order.allocations.some((allocation) => allocation.quantity > allocation.deliveredQty + allocation.releasedQty);
        if (hasReservedStock) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Release reserved stock before cancellation");
        }
        const updated = await tx.order.update({
            where: { id },
            data: {
                status: client_1.OrderStatus.CANCELLED,
                cancellationReason: reason.trim(),
            },
        });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "CANCEL",
                entity: "Order",
                entityId: id,
                oldData: { status: order.status },
                newData: { status: updated.status },
                reason: reason.trim(),
            },
        });
        return updated;
    });
};
// ========================================
// CHANGE ORDER STATUS
// ========================================
const allowedTransitions = {
    [client_1.OrderStatus.CONFIRMED]: [client_1.OrderStatus.SCHEDULED],
    [client_1.OrderStatus.SCHEDULED]: [client_1.OrderStatus.IN_PRODUCTION],
    [client_1.OrderStatus.IN_PRODUCTION]: [client_1.OrderStatus.CURING],
    [client_1.OrderStatus.CURING]: [client_1.OrderStatus.READY_FOR_DELIVERY],
};
const changeStatus = async (id, status, actor, reason) => {
    if (!Object.values(client_1.OrderStatus).includes(status)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid order status");
    }
    return prisma_1.default.$transaction(async (tx) => {
        const oldOrder = await tx.order.findUnique({
            where: { id },
        });
        if (!oldOrder) {
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Order not found");
        }
        if (isSalesRep(actor) && oldOrder.salesRepId !== actor.id) {
            throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "You cannot update this order");
        }
        if (!allowedTransitions[oldOrder.status]?.includes(status)) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, `Cannot change order status from ${oldOrder.status} to ${status}`);
        }
        const updated = await tx.order.update({
            where: { id },
            data: { status },
        });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "CHANGE_ORDER_STATUS",
                entity: "Order",
                entityId: id,
                oldData: { status: oldOrder.status },
                newData: { status: updated.status },
                reason: reason?.trim() || null,
            },
        });
        return updated;
    });
};
// ========================================
// EXPORT
// ========================================
exports.OrderServices = {
    createOrder,
    getAllOrders,
    getOrderById,
    cancelOrder,
    changeStatus,
};
