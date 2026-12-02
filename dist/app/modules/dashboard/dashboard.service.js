"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.dashboardService = void 0;
const client_1 = require("@prisma/client");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const startOfUtcDay = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
const asNumber = (value) => Number(value ?? 0);
const getDashboardSummary = async () => {
    const now = new Date();
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const today = startOfUtcDay(now);
    const chartStart = new Date(today);
    chartStart.setUTCDate(chartStart.getUTCDate() - 6);
    const [totalClients, totalOrders, monthlyOrders, productionInProgress, readyForDelivery, activeDeliveries, pendingQuality, monthlyPayments, monthlyRefunds, inventoryAggregate, groupedOrders, chartPayments, recentOrders, recentActivity,] = await Promise.all([
        prisma_1.default.client.count(),
        prisma_1.default.order.count(),
        prisma_1.default.order.count({ where: { orderDate: { gte: startOfMonth } } }),
        prisma_1.default.productionBatch.count({
            where: { status: client_1.ProductionStatus.IN_PROGRESS },
        }),
        prisma_1.default.order.count({
            where: {
                status: {
                    in: [client_1.OrderStatus.READY_FOR_DELIVERY, client_1.OrderStatus.PARTIALLY_DELIVERED],
                },
            },
        }),
        prisma_1.default.delivery.count({
            where: {
                status: {
                    in: [
                        client_1.DeliveryStatus.PLANNED,
                        client_1.DeliveryStatus.IN_TRANSIT,
                        client_1.DeliveryStatus.PARTIALLY_DELIVERED,
                    ],
                },
            },
        }),
        prisma_1.default.productionBatch.count({
            where: { qualityStatus: client_1.QualityStatus.PENDING },
        }),
        prisma_1.default.payment.aggregate({
            where: {
                status: client_1.PaymentStatus.COMPLETED,
                type: client_1.PaymentType.PAYMENT,
                paymentDate: { gte: startOfMonth },
            },
            _sum: { amount: true },
        }),
        prisma_1.default.payment.aggregate({
            where: {
                status: client_1.PaymentStatus.COMPLETED,
                type: client_1.PaymentType.REFUND,
                paymentDate: { gte: startOfMonth },
            },
            _sum: { amount: true },
        }),
        prisma_1.default.inventoryBalance.aggregate({
            _sum: {
                curingQty: true,
                availableQty: true,
                reservedQty: true,
                deliveredQty: true,
                damagedQty: true,
            },
        }),
        prisma_1.default.order.groupBy({
            by: ["status"],
            _count: { _all: true },
            orderBy: { status: "asc" },
        }),
        prisma_1.default.payment.findMany({
            where: {
                status: client_1.PaymentStatus.COMPLETED,
                type: { in: [client_1.PaymentType.PAYMENT, client_1.PaymentType.REFUND] },
                paymentDate: { gte: chartStart },
            },
            select: { amount: true, paymentDate: true, type: true },
            orderBy: { paymentDate: "asc" },
        }),
        prisma_1.default.order.findMany({
            take: 6,
            orderBy: { createdAt: "desc" },
            select: {
                id: true,
                orderNumber: true,
                orderDate: true,
                status: true,
                createdAt: true,
                client: { select: { name: true, clientNumber: true } },
                salesRep: { select: { name: true } },
                _count: { select: { items: true } },
            },
        }),
        prisma_1.default.auditLog.findMany({
            take: 8,
            orderBy: { createdAt: "desc" },
            select: {
                id: true,
                action: true,
                entity: true,
                entityId: true,
                reason: true,
                createdAt: true,
                user: { select: { name: true } },
            },
        }),
    ]);
    const weeklyRevenue = Array.from({ length: 7 }, (_, index) => {
        const date = new Date(chartStart);
        date.setUTCDate(chartStart.getUTCDate() + index);
        return {
            date: date.toISOString().slice(0, 10),
            revenue: 0,
            refunds: 0,
            net: 0,
        };
    });
    const revenueByDate = new Map(weeklyRevenue.map((day) => [day.date, day]));
    for (const payment of chartPayments) {
        const day = revenueByDate.get(startOfUtcDay(payment.paymentDate).toISOString().slice(0, 10));
        if (!day)
            continue;
        const amount = asNumber(payment.amount);
        if (payment.type === client_1.PaymentType.PAYMENT)
            day.revenue += amount;
        if (payment.type === client_1.PaymentType.REFUND)
            day.refunds += amount;
        day.net = day.revenue - day.refunds;
    }
    return {
        stats: {
            totalClients,
            totalOrders,
            monthlyOrders,
            productionInProgress,
            readyForDelivery,
            activeDeliveries,
            pendingQuality,
            monthlyRevenue: asNumber(monthlyPayments._sum.amount) -
                asNumber(monthlyRefunds._sum.amount),
        },
        inventory: {
            curingQty: inventoryAggregate._sum.curingQty ?? 0,
            availableQty: inventoryAggregate._sum.availableQty ?? 0,
            reservedQty: inventoryAggregate._sum.reservedQty ?? 0,
            deliveredQty: inventoryAggregate._sum.deliveredQty ?? 0,
            damagedQty: inventoryAggregate._sum.damagedQty ?? 0,
        },
        orderStatusBreakdown: groupedOrders.map((item) => ({
            status: item.status,
            count: item._count._all,
        })),
        weeklyRevenue,
        recentOrders,
        recentActivity,
        generatedAt: now.toISOString(),
    };
};
exports.dashboardService = {
    getDashboardSummary,
};
