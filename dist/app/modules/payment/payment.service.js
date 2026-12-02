"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.paymentService = void 0;
const client_1 = require("@prisma/client");
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const ALLOWED_PAYMENT_METHODS = [
    "CASH",
    "MTN_MOBILE_MONEY",
    "ORANGE_MONEY",
    "BANK_TRANSFER",
];
const PAYMENT_SEQUENCE_ID = "payment";
const getPaymentNumber = async (tx) => {
    // upsert: row na thakle toiri hobe (lastValue 1), thakle +1 hobe
    const seq = await tx.paymentSequence.upsert({
        where: { id: PAYMENT_SEQUENCE_ID },
        create: { id: PAYMENT_SEQUENCE_ID, lastValue: 1 },
        update: { lastValue: { increment: 1 } },
    });
    return `PAY-${String(seq.lastValue).padStart(8, "0")}`;
};
const validatePaymentMethod = (method) => {
    if (!ALLOWED_PAYMENT_METHODS.includes(method)) {
        throw new ApiErrors_1.default(400, `Invalid payment method. Allowed methods: ${ALLOWED_PAYMENT_METHODS.join(", ")}`);
    }
};
const getOrderTotal = (order) => {
    const itemTotal = order.items.reduce((sum, item) => sum + Number(item.unitPrice) * item.quantity, 0);
    return itemTotal - Number(order.discount) + Number(order.deliveryFee);
};
const createPayment = async (payload, actorId) => {
    const amount = Number(payload.amount);
    if (!payload.orderId || !Number.isFinite(amount) || amount <= 0) {
        throw new ApiErrors_1.default(400, "Valid orderId and positive amount are required");
    }
    if (!payload.method) {
        throw new ApiErrors_1.default(400, "Payment method is required");
    }
    validatePaymentMethod(payload.method);
    let paymentDate;
    if (payload.paymentDate) {
        paymentDate = new Date(payload.paymentDate);
        if (Number.isNaN(paymentDate.getTime())) {
            throw new ApiErrors_1.default(400, "Invalid payment date");
        }
    }
    return prisma_1.default.$transaction(async (tx) => {
        // Prevent duplicate payment creation for the same request.
        if (payload.idempotencyKey) {
            const existing = await tx.payment.findUnique({
                where: {
                    idempotencyKey: String(payload.idempotencyKey),
                },
            });
            if (existing) {
                return existing;
            }
        }
        const order = await tx.order.findUnique({
            where: { id: payload.orderId },
            include: {
                items: true,
                payments: true,
            },
        });
        if (!order) {
            throw new ApiErrors_1.default(404, "Order not found");
        }
        if (order.status === "CANCELLED") {
            throw new ApiErrors_1.default(400, "Cannot record payment for a cancelled order");
        }
        const orderTotal = getOrderTotal(order);
        if (orderTotal < 0) {
            throw new ApiErrors_1.default(400, "Order total cannot be negative");
        }
        const paidAmount = order.payments
            .filter((payment) => payment.status === "COMPLETED")
            .reduce((sum, payment) => {
            if (payment.type === client_1.PaymentType.PAYMENT) {
                return sum + Number(payment.amount);
            }
            if (payment.type === client_1.PaymentType.REFUND) {
                return sum - Number(payment.amount);
            }
            return sum;
        }, 0);
        // Explicit policy: overpayments are rejected, not silently accepted.
        if (paidAmount + amount > orderTotal) {
            throw new ApiErrors_1.default(409, `Overpayment is not allowed. Outstanding balance: ${Math.max(0, orderTotal - paidAmount).toFixed(2)}`);
        }
        const paymentNumber = await getPaymentNumber(tx);
        const payment = await tx.payment.create({
            data: {
                paymentNumber,
                idempotencyKey: payload.idempotencyKey
                    ? String(payload.idempotencyKey)
                    : undefined,
                orderId: order.id,
                amount: new client_1.Prisma.Decimal(amount),
                method: payload.method,
                paymentDate: paymentDate ?? new Date(),
                reference: payload.reference?.trim() || undefined,
                notes: payload.notes?.trim() || undefined,
                receivedById: actorId,
                type: client_1.PaymentType.PAYMENT,
            },
            include: {
                order: {
                    select: {
                        orderNumber: true,
                        client: {
                            select: { name: true },
                        },
                    },
                },
                receivedBy: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
            },
        });
        await tx.auditLog.create({
            data: {
                userId: actorId,
                action: "CREATE_PAYMENT",
                entity: "Payment",
                entityId: payment.id,
                newData: {
                    paymentNumber: payment.paymentNumber,
                    orderId: order.id,
                    amount,
                    method: payload.method,
                    reference: payload.reference ?? null,
                    paymentDate: payment.paymentDate.toISOString(),
                },
            },
        });
        return payment;
    }, {
        isolationLevel: client_1.Prisma.TransactionIsolationLevel.Serializable,
    });
};
const listPayments = async (params, options) => {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper_1.paginationHelper.calculatePagination(options);
    const { searchTerm, ...filterData } = params;
    const andConditions = [];
    // Search
    if (searchTerm) {
        andConditions.push({
            OR: [
                {
                    paymentNumber: {
                        contains: searchTerm,
                        mode: "insensitive",
                    },
                },
                {
                    reference: {
                        contains: searchTerm,
                        mode: "insensitive",
                    },
                },
                {
                    order: {
                        orderNumber: {
                            contains: searchTerm,
                            mode: "insensitive",
                        },
                    },
                },
            ],
        });
    }
    // Filters
    if (Object.keys(filterData).length) {
        andConditions.push({
            AND: Object.entries(filterData).map(([key, value]) => {
                switch (key) {
                    case "orderId":
                        return { orderId: String(value) };
                    case "method":
                        return { method: String(value) };
                    case "status":
                        return { status: String(value) };
                    case "type":
                        return { type: String(value) };
                    default:
                        return {};
                }
            }),
        });
    }
    const where = andConditions.length
        ? { AND: andConditions }
        : {};
    // FIX: sortBy came straight from the query string; an unknown field crashed Prisma (500).
    const SORTABLE = ["paymentDate", "createdAt", "amount", "paymentNumber"];
    const finalSortBy = SORTABLE.includes(String(sortBy))
        ? String(sortBy)
        : "paymentDate";
    const finalSortOrder = sortOrder === "asc" ? "asc" : "desc";
    const [result, total] = await Promise.all([
        prisma_1.default.payment.findMany({
            where,
            skip,
            take: limit,
            orderBy: {
                [finalSortBy]: finalSortOrder,
            },
            include: {
                order: {
                    select: {
                        orderNumber: true,
                        client: {
                            select: {
                                name: true,
                            },
                        },
                    },
                },
                receivedBy: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
            },
        }),
        prisma_1.default.payment.count({ where }),
    ]);
    return {
        meta: {
            page,
            limit,
            total,
            totalPage: Math.ceil(total / limit),
        },
        data: result,
    };
};
const refundPayment = async (id, amount, reason, actorId, idempotencyKey) => {
    if (!id) {
        throw new ApiErrors_1.default(400, "Payment ID is required");
    }
    if (!Number.isFinite(amount) || amount <= 0 || !reason?.trim()) {
        throw new ApiErrors_1.default(400, "A positive refund amount and reason are required");
    }
    return prisma_1.default.$transaction(async (tx) => {
        if (idempotencyKey) {
            const existing = await tx.payment.findUnique({
                where: { idempotencyKey },
            });
            if (existing) {
                return existing;
            }
        }
        const original = await tx.payment.findUnique({
            where: { id },
        });
        if (!original ||
            original.status !== "COMPLETED" ||
            original.type !== client_1.PaymentType.PAYMENT) {
            throw new ApiErrors_1.default(404, "Completed original payment not found");
        }
        const refunds = await tx.payment.aggregate({
            where: {
                correctionOfId: id,
                type: client_1.PaymentType.REFUND,
                status: "COMPLETED",
            },
            _sum: {
                amount: true,
            },
        });
        const alreadyRefunded = Number(refunds._sum.amount ?? 0);
        const refundableAmount = Number(original.amount) - alreadyRefunded;
        if (amount > refundableAmount) {
            throw new ApiErrors_1.default(409, `Refund exceeds refundable amount. Remaining refundable amount: ${Math.max(0, refundableAmount).toFixed(2)}`);
        }
        const paymentNumber = await getPaymentNumber(tx);
        const refund = await tx.payment.create({
            data: {
                paymentNumber,
                idempotencyKey: idempotencyKey || undefined,
                orderId: original.orderId,
                type: client_1.PaymentType.REFUND,
                method: original.method,
                amount: new client_1.Prisma.Decimal(amount),
                reference: original.reference,
                notes: reason.trim(),
                receivedById: actorId,
                correctionOfId: original.id,
            },
            include: {
                receivedBy: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
            },
        });
        await tx.auditLog.create({
            data: {
                userId: actorId,
                action: "REFUND_PAYMENT",
                entity: "Payment",
                entityId: refund.id,
                oldData: {
                    originalPaymentId: original.id,
                    originalAmount: Number(original.amount),
                    alreadyRefunded,
                },
                newData: {
                    refundPaymentId: refund.id,
                    amount,
                    reason: reason.trim(),
                },
                reason: reason.trim(),
            },
        });
        return refund;
    }, {
        isolationLevel: client_1.Prisma.TransactionIsolationLevel.Serializable,
    });
};
exports.paymentService = {
    createPayment,
    listPayments,
    refundPayment,
};
