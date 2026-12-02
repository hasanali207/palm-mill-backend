import { Prisma, UserRole } from "@prisma/client";
import httpStatus from "http-status";
import { paginationHelper } from "../../../helpers/paginationHelper";
import { isSalesRep } from "../../../shared/actor";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import { IPaginationOptions } from "../../interfaces/pagination";

type Actor = { id: string; role: UserRole };

const SEARCHABLE_FIELDS = ["name", "phone", "clientNumber", "city"] as const;
const SORTABLE_FIELDS = [
  "createdAt",
  "updatedAt",
  "name",
  "city",
  "clientNumber",
];

const UPDATABLE_FIELDS = [
  "name",
  "phone",
  "whatsapp",
  "city",
  "neighbourhood",
  "deliveryAddress",
  "notes",
] as const;

// ===============================
// CREATE
// ===============================

const createClient = async (data: any, actor: Actor) => {
  if (!data.name || !data.phone || !data.city || !data.deliveryAddress) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "name, phone, city and deliveryAddress are required",
    );
  }

  return prisma.$transaction(async (tx) => {
    // Sales reps can only assign themselves.
    const salesRepId = isSalesRep(actor)
      ? actor.id
      : typeof data.salesRepId === "string" && data.salesRepId.trim()
        ? data.salesRepId.trim()
        : null;

    // Validate the sales representative before creating the client.
    if (salesRepId) {
      const salesRep = await tx.user.findUnique({
        where: { id: salesRepId },
        select: {
          id: true,
          role: true,
          isActive: true,
        },
      });

      if (!salesRep) {
        throw new ApiError(
          isSalesRep(actor) ? httpStatus.UNAUTHORIZED : httpStatus.BAD_REQUEST,
          isSalesRep(actor)
            ? "Authenticated user was not found. Please log in again."
            : "Selected sales representative does not exist.",
        );
      }

      if (salesRep.role !== UserRole.SALES_REPRESENTATIVE) {
        throw new ApiError(
          isSalesRep(actor) ? httpStatus.FORBIDDEN : httpStatus.BAD_REQUEST,
          "Selected user is not a sales representative.",
        );
      }

      if (!salesRep.isActive) {
        throw new ApiError(
          isSalesRep(actor) ? httpStatus.FORBIDDEN : httpStatus.BAD_REQUEST,
          "Selected sales representative is inactive.",
        );
      }
    }

    const client = await tx.client.create({
      data: {
        clientNumber: `CLI-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 6)
          .toUpperCase()}`,

        name: data.name.trim(),
        phone: data.phone.trim(),
        whatsapp: data.whatsapp || null,
        city: data.city.trim(),
        neighbourhood: data.neighbourhood || null,
        deliveryAddress: data.deliveryAddress.trim(),
        notes: data.notes || null,
        salesRepId,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "CREATE",
        entity: "Client",
        entityId: client.id,
        newData: {
          name: client.name,
          phone: client.phone,
        },
      },
    });

    return client;
  });
};

// ===============================
// GET ALL (pagination pattern)
// ===============================

const getAllClients = async (
  params: { searchTerm?: string; city?: string; salesRepId?: string },
  options: IPaginationOptions,
  actor: Actor,
) => {
  const { limit, page, skip, sortBy, sortOrder } =
    paginationHelper.calculatePagination(options);

  const { searchTerm, city, salesRepId } = params;

  const where: Prisma.ClientWhereInput = {
    ...(searchTerm && {
      OR: SEARCHABLE_FIELDS.map((field) => ({
        [field]: { contains: searchTerm, mode: "insensitive" },
      })) as Prisma.ClientWhereInput[],
    }),
    ...(city && { city: { equals: city, mode: "insensitive" } }),
    // sales reps can only see their own clients
    ...(isSalesRep(actor)
      ? { salesRepId: actor.id }
      : salesRepId && { salesRepId }),
  };

  const orderBy =
    sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
      ? { [sortBy]: sortOrder }
      : { createdAt: "desc" as const };

  const result = await prisma.client.findMany({
    where,
    skip,
    take: limit,
    orderBy,
    include: { salesRep: { select: { id: true, name: true } } },
  });

  const total = await prisma.client.count({ where });

  return {
    meta: {
      page,
      limit,
      total,
    },
    data: result,
  };
};

// ===============================
// GET BY ID
// ===============================

const getClientById = async (id: string, actor: Actor) => {
  const client = await prisma.client.findUnique({
    where: { id },
    include: {
      salesRep: { select: { id: true, name: true } },
      orders: {
        include: { items: { include: { blockType: true } }, payments: true },
        orderBy: { orderDate: "desc" },
      },
    },
  });

  if (!client) {
    throw new ApiError(httpStatus.NOT_FOUND, "Client not found");
  }

  if (isSalesRep(actor) && client.salesRepId !== actor.id) {
    throw new ApiError(httpStatus.FORBIDDEN, "You cannot access this client");
  }

  return client;
};

// ===============================
// UPDATE
// ===============================

const updateClient = async (id: string, payload: any, actor: Actor) => {
  return prisma.$transaction(async (tx) => {
    const old = await tx.client.findUnique({ where: { id } });

    if (!old) {
      throw new ApiError(httpStatus.NOT_FOUND, "Client not found");
    }

    if (isSalesRep(actor) && old.salesRepId !== actor.id) {
      throw new ApiError(httpStatus.FORBIDDEN, "You cannot update this client");
    }

    const data: Prisma.ClientUncheckedUpdateInput = {};

    for (const key of UPDATABLE_FIELDS) {
      if (payload[key] !== undefined) {
        (data as any)[key] = payload[key];
      }
    }

    // only non-sales roles can reassign a client
    if (!isSalesRep(actor) && payload.salesRepId !== undefined) {
      data.salesRepId = payload.salesRepId || null;
    }

    const updated = await tx.client.update({ where: { id }, data });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "UPDATE",
        entity: "Client",
        entityId: id,
        oldData: {
          name: old.name,
          phone: old.phone,
          city: old.city,
          deliveryAddress: old.deliveryAddress,
          salesRepId: old.salesRepId,
        },
        newData: data as Prisma.InputJsonValue,
      },
    });

    return updated;
  });
};
const deleteClient = async (id: string, actor: Actor) => {
  return prisma.$transaction(async (tx) => {
    const client = await tx.client.findUnique({
      where: { id },
    });

    if (!client) {
      throw new ApiError(httpStatus.NOT_FOUND, "Client not found");
    }

    if (isSalesRep(actor) && client.salesRepId !== actor.id) {
      throw new ApiError(httpStatus.FORBIDDEN, "You cannot delete this client");
    }

    // FIX: check first so the user gets a clear message instead of a
    // foreign-key error (500) when the client already has orders.
    const orderCount = await tx.order.count({ where: { clientId: id } });

    if (orderCount > 0) {
      throw new ApiError(
        httpStatus.CONFLICT,
        `This client has ${orderCount} order(s) and cannot be deleted`,
      );
    }

    await tx.client.delete({
      where: { id },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "DELETE",
        entity: "Client",
        entityId: id,
        oldData: {
          name: client.name,
          phone: client.phone,
          clientNumber: client.clientNumber,
        },
      },
    });

    return { id, message: "Client deleted successfully" };
  });
};

export const ClientServices = {
  createClient,
  getAllClients,
  getClientById,
  updateClient,
  deleteClient,
};
