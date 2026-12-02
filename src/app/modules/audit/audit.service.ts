import { Prisma } from "@prisma/client";
import httpStatus from "http-status";

import { paginationHelper } from "../../../helpers/paginationHelper";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import { IPaginationOptions } from "../../interfaces/pagination";

const list = async (
  params: {
    searchTerm?: string;
    entity?: string;
    entityId?: string;
    userId?: string;
    action?: string;
    from?: string;
    to?: string;
  },
  options: IPaginationOptions,
) => {
  const { limit, page, skip, sortBy, sortOrder } =
    paginationHelper.calculatePagination(options);

  const { searchTerm, entity, entityId, userId, action, from, to } = params;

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

  const where: Prisma.AuditLogWhereInput = {
    ...(searchTerm && {
      OR: [
        {
          entity: {
            contains: searchTerm,
            mode: "insensitive",
          },
        },
        {
          entityId: {
            contains: searchTerm,
            mode: "insensitive",
          },
        },
        {
          action: {
            contains: searchTerm,
            mode: "insensitive",
          },
        },
        {
          user: {
            name: {
              contains: searchTerm,
              mode: "insensitive",
            },
          },
        },
        {
          user: {
            email: {
              contains: searchTerm,
              mode: "insensitive",
            },
          },
        },
      ],
    }),
    ...(entity && { entity }),
    ...(entityId && { entityId }),
    ...(userId && { userId }),
    ...(action && { action }),
    ...(Object.keys(createdAt).length > 0 && { createdAt }),
  };

  const SORTABLE_FIELDS = ["createdAt", "entity", "action"];

  const orderBy: Prisma.AuditLogOrderByWithRelationInput =
    sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
      ? { [sortBy]: sortOrder }
      : { createdAt: "desc" };

  const [result, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
      },
    }),

    prisma.auditLog.count({ where }),
  ]);

  return {
    meta: {
      page,
      limit,
      total,
    },
    data: result,
  };
};

const getById = async (id: string) => {
  return prisma.auditLog.findUniqueOrThrow({
    where: { id },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
        },
      },
    },
  });
};

export const auditService = {
  list,
  getById,
};
