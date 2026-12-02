"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.reportService = void 0;
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const actor_1 = require("../../../shared/actor");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const dateRange = (query) => {
    const range = {};
    if (query.from) {
        const from = new Date(query.from);
        if (Number.isNaN(from.getTime())) {
            throw new ApiErrors_1.default(400, "Invalid from date");
        }
        from.setHours(0, 0, 0, 0);
        range.gte = from;
    }
    if (query.to) {
        const to = new Date(query.to);
        if (Number.isNaN(to.getTime())) {
            throw new ApiErrors_1.default(400, "Invalid to date");
        }
        to.setHours(23, 59, 59, 999);
        range.lte = to;
    }
    if (query.from && query.to && new Date(query.from) > new Date(query.to)) {
        throw new ApiErrors_1.default(400, "'from' date cannot be after 'to' date");
    }
    return range;
};
const buildOrderWhere = (query, actor) => {
    const { searchTerm, from, to, clientId, blockTypeId, employeeId, status } = query;
    const where = {
        ...(clientId && { clientId }),
        ...(status && {
            status: status,
        }),
        ...(employeeId && { salesRepId: employeeId }),
        ...((from || to) && {
            orderDate: dateRange({ from, to }),
        }),
        ...(blockTypeId && {
            items: {
                some: { blockTypeId },
            },
        }),
        ...(searchTerm && {
            OR: [
                {
                    orderNumber: {
                        contains: searchTerm,
                        mode: "insensitive",
                    },
                },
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
    };
    if ((0, actor_1.isSalesRep)(actor)) {
        where.salesRepId = actor.id;
    }
    return where;
};
const buildPaymentWhere = (query, actor) => {
    const { searchTerm, from, to, clientId, blockTypeId, employeeId, status, method, orderId, orderStatus, } = query;
    const orderWhere = {
        ...(clientId && { clientId }),
        ...(orderStatus && { status: orderStatus }),
        ...(blockTypeId && {
            items: {
                some: { blockTypeId },
            },
        }),
        ...(searchTerm && {
            OR: [
                {
                    orderNumber: {
                        contains: searchTerm,
                        mode: "insensitive",
                    },
                },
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
        ...((0, actor_1.isSalesRep)(actor) && {
            salesRepId: actor.id,
        }),
    };
    return {
        ...(method && {
            method: method,
        }),
        ...(status && {
            status: status,
        }),
        ...(orderId && { orderId }),
        ...(employeeId && { receivedById: employeeId }),
        ...((from || to) && {
            paymentDate: dateRange({ from, to }),
        }),
        ...((clientId ||
            blockTypeId ||
            orderStatus ||
            searchTerm ||
            (0, actor_1.isSalesRep)(actor)) && {
            order: orderWhere,
        }),
    };
};
const orders = async (query, options, actor) => {
    const { limit, page, skip } = paginationHelper_1.paginationHelper.calculatePagination(options);
    const where = buildOrderWhere(query, actor);
    const [result, total] = await Promise.all([
        prisma_1.default.order.findMany({
            where,
            skip,
            take: limit,
            orderBy: { orderDate: "desc" },
            include: {
                client: true,
                salesRep: {
                    select: { id: true, name: true },
                },
                items: {
                    include: { blockType: true },
                },
                payments: true,
            },
        }),
        prisma_1.default.order.count({ where }),
    ]);
    const data = result.map((order) => {
        const subtotal = order.items.reduce((sum, item) => sum + Number(item.unitPrice) * item.quantity, 0);
        const total = subtotal - Number(order.discount) + Number(order.deliveryFee);
        const paid = order.payments.reduce((sum, payment) => {
            if (payment.status !== "COMPLETED")
                return sum;
            if (payment.type === "PAYMENT") {
                return sum + Number(payment.amount);
            }
            if (payment.type === "REFUND") {
                return sum - Number(payment.amount);
            }
            return sum;
        }, 0);
        return {
            ...order,
            subtotal,
            total,
            paid,
            balance: total - paid,
        };
    });
    return {
        meta: { page, limit, total },
        data,
    };
};
const payments = async (query, options, actor) => {
    const { limit, page, skip } = paginationHelper_1.paginationHelper.calculatePagination(options);
    const where = buildPaymentWhere(query, actor);
    const [data, total] = await Promise.all([
        prisma_1.default.payment.findMany({
            where,
            skip,
            take: limit,
            orderBy: { paymentDate: "desc" },
            include: {
                order: {
                    include: {
                        client: true,
                    },
                },
                receivedBy: {
                    select: { id: true, name: true },
                },
            },
        }),
        prisma_1.default.payment.count({ where }),
    ]);
    return {
        meta: { page, limit, total },
        data,
    };
};
const exportOrders = async (query, actor) => {
    const where = buildOrderWhere(query, actor);
    return prisma_1.default.order.findMany({
        where,
        orderBy: { orderDate: "desc" },
        include: {
            client: true,
            salesRep: {
                select: { id: true, name: true },
            },
            items: {
                include: { blockType: true },
            },
            payments: true,
        },
    });
};
const exportPayments = async (query, actor) => {
    const where = buildPaymentWhere(query, actor);
    return prisma_1.default.payment.findMany({
        where,
        orderBy: { paymentDate: "desc" },
        include: {
            order: {
                include: { client: true },
            },
            receivedBy: {
                select: { id: true, name: true },
            },
        },
    });
};
exports.reportService = {
    orders,
    payments,
    exportOrders,
    exportPayments,
};
