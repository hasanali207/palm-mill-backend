import {
  DeliveryStatus,
  OrderStatus,
  PaymentStatus,
  PaymentType,
  Prisma,
  ProductionStatus,
  QualityStatus,
} from "@prisma/client";
import prisma from "../../../shared/prisma";

const startOfUtcDay = (date: Date) =>
  new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );

const asNumber = (value: Prisma.Decimal | number | null | undefined) =>
  Number(value ?? 0);

const getDashboardSummary = async () => {
  const now = new Date();
  const startOfMonth = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  );
  const today = startOfUtcDay(now);
  const chartStart = new Date(today);
  chartStart.setUTCDate(chartStart.getUTCDate() - 6);

  const [
    totalClients,
    totalOrders,
    monthlyOrders,
    productionInProgress,
    readyForDelivery,
    activeDeliveries,
    pendingQuality,
    monthlyPayments,
    monthlyRefunds,
    inventoryAggregate,
    groupedOrders,
    chartPayments,
    recentOrders,
    recentActivity,
  ] = await Promise.all([
    prisma.client.count(),
    prisma.order.count(),
    prisma.order.count({ where: { orderDate: { gte: startOfMonth } } }),
    prisma.productionBatch.count({
      where: { status: ProductionStatus.IN_PROGRESS },
    }),
    prisma.order.count({
      where: {
        status: {
          in: [OrderStatus.READY_FOR_DELIVERY, OrderStatus.PARTIALLY_DELIVERED],
        },
      },
    }),
    prisma.delivery.count({
      where: {
        status: {
          in: [
            DeliveryStatus.PLANNED,
            DeliveryStatus.IN_TRANSIT,
            DeliveryStatus.PARTIALLY_DELIVERED,
          ],
        },
      },
    }),
    prisma.productionBatch.count({
      where: { qualityStatus: QualityStatus.PENDING },
    }),
    prisma.payment.aggregate({
      where: {
        status: PaymentStatus.COMPLETED,
        type: PaymentType.PAYMENT,
        paymentDate: { gte: startOfMonth },
      },
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: {
        status: PaymentStatus.COMPLETED,
        type: PaymentType.REFUND,
        paymentDate: { gte: startOfMonth },
      },
      _sum: { amount: true },
    }),
    prisma.inventoryBalance.aggregate({
      _sum: {
        curingQty: true,
        availableQty: true,
        reservedQty: true,
        deliveredQty: true,
        damagedQty: true,
      },
    }),
    prisma.order.groupBy({
      by: ["status"],
      _count: { _all: true },
      orderBy: { status: "asc" },
    }),
    prisma.payment.findMany({
      where: {
        status: PaymentStatus.COMPLETED,
        type: { in: [PaymentType.PAYMENT, PaymentType.REFUND] },
        paymentDate: { gte: chartStart },
      },
      select: { amount: true, paymentDate: true, type: true },
      orderBy: { paymentDate: "asc" },
    }),
    prisma.order.findMany({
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
    prisma.auditLog.findMany({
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
    const day = revenueByDate.get(
      startOfUtcDay(payment.paymentDate).toISOString().slice(0, 10),
    );
    if (!day) continue;

    const amount = asNumber(payment.amount);
    if (payment.type === PaymentType.PAYMENT) day.revenue += amount;
    if (payment.type === PaymentType.REFUND) day.refunds += amount;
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
      monthlyRevenue:
        asNumber(monthlyPayments._sum.amount) -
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

export const dashboardService = {
  getDashboardSummary,
};
