import { OrderStatus, Prisma } from "@prisma/client";

import { paginationHelper } from "../../../helpers/paginationHelper";
import { Actor, isSalesRep } from "../../../shared/actor";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import { IPaginationOptions } from "../../interfaces/pagination";

type ReportQuery = {
  searchTerm?: string;
  from?: string;
  to?: string;
  clientId?: string;
  blockTypeId?: string;
  employeeId?: string;
  status?: string;
  orderStatus?: OrderStatus;
  method?: string;
  orderId?: string;
};

const dateRange = (
  query: Pick<ReportQuery, "from" | "to">,
): Prisma.DateTimeFilter => {
  const range: Prisma.DateTimeFilter = {};

  if (query.from) {
    const from = new Date(query.from);

    if (Number.isNaN(from.getTime())) {
      throw new ApiError(400, "Invalid from date");
    }

    from.setHours(0, 0, 0, 0);
    range.gte = from;
  }

  if (query.to) {
    const to = new Date(query.to);

    if (Number.isNaN(to.getTime())) {
      throw new ApiError(400, "Invalid to date");
    }

    to.setHours(23, 59, 59, 999);
    range.lte = to;
  }

  if (query.from && query.to && new Date(query.from) > new Date(query.to)) {
    throw new ApiError(400, "'from' date cannot be after 'to' date");
  }

  return range;
};

const buildOrderWhere = (
  query: ReportQuery,
  actor: Actor,
): Prisma.OrderWhereInput => {
  const { searchTerm, from, to, clientId, blockTypeId, employeeId, status } =
    query;

  const where: Prisma.OrderWhereInput = {
    ...(clientId && { clientId }),
    ...(status && {
      status: status as OrderStatus,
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

  if (isSalesRep(actor)) {
    where.salesRepId = actor.id;
  }

  return where;
};

const buildPaymentWhere = (
  query: ReportQuery,
  actor: Actor,
): Prisma.PaymentWhereInput => {
  const {
    searchTerm,
    from,
    to,
    clientId,
    blockTypeId,
    employeeId,
    status,
    method,
    orderId,
    orderStatus,
  } = query;

  const orderWhere: Prisma.OrderWhereInput = {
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
    ...(isSalesRep(actor) && {
      salesRepId: actor.id,
    }),
  };

  return {
    ...(method && {
      method: method as Prisma.PaymentWhereInput["method"],
    }),
    ...(status && {
      status: status as Prisma.PaymentWhereInput["status"],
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
      isSalesRep(actor)) && {
      order: orderWhere,
    }),
  };
};

const orders = async (
  query: ReportQuery,
  options: IPaginationOptions,
  actor: Actor,
) => {
  const { limit, page, skip } = paginationHelper.calculatePagination(options);

  const where = buildOrderWhere(query, actor);

  const [result, total] = await Promise.all([
    prisma.order.findMany({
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
    prisma.order.count({ where }),
  ]);

  const data = result.map((order) => {
    const subtotal = order.items.reduce(
      (sum, item) => sum + Number(item.unitPrice) * item.quantity,
      0,
    );

    const total = subtotal - Number(order.discount) + Number(order.deliveryFee);

    const paid = order.payments.reduce((sum, payment) => {
      if (payment.status !== "COMPLETED") return sum;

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

const payments = async (
  query: ReportQuery,
  options: IPaginationOptions,
  actor: Actor,
) => {
  const { limit, page, skip } = paginationHelper.calculatePagination(options);

  const where = buildPaymentWhere(query, actor);

  const [data, total] = await Promise.all([
    prisma.payment.findMany({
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
    prisma.payment.count({ where }),
  ]);

  return {
    meta: { page, limit, total },
    data,
  };
};

const exportOrders = async (query: ReportQuery, actor: Actor) => {
  const where = buildOrderWhere(query, actor);

  return prisma.order.findMany({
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

const exportPayments = async (query: ReportQuery, actor: Actor) => {
  const where = buildPaymentWhere(query, actor);

  return prisma.payment.findMany({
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

export const reportService = {
  orders,
  payments,
  exportOrders,
  exportPayments,
};
