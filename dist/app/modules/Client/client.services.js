"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ClientServices = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const actor_1 = require("../../../shared/actor");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const SEARCHABLE_FIELDS = ["name", "phone", "clientNumber", "city"];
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
];
// ===============================
// CREATE
// ===============================
const createClient = async (data, actor) => {
    if (!data.name || !data.phone || !data.city || !data.deliveryAddress) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "name, phone, city and deliveryAddress are required");
    }
    return prisma_1.default.$transaction(async (tx) => {
        // Sales reps can only assign themselves.
        const salesRepId = (0, actor_1.isSalesRep)(actor)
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
                throw new ApiErrors_1.default((0, actor_1.isSalesRep)(actor) ? http_status_1.default.UNAUTHORIZED : http_status_1.default.BAD_REQUEST, (0, actor_1.isSalesRep)(actor)
                    ? "Authenticated user was not found. Please log in again."
                    : "Selected sales representative does not exist.");
            }
            if (salesRep.role !== client_1.UserRole.SALES_REPRESENTATIVE) {
                throw new ApiErrors_1.default((0, actor_1.isSalesRep)(actor) ? http_status_1.default.FORBIDDEN : http_status_1.default.BAD_REQUEST, "Selected user is not a sales representative.");
            }
            if (!salesRep.isActive) {
                throw new ApiErrors_1.default((0, actor_1.isSalesRep)(actor) ? http_status_1.default.FORBIDDEN : http_status_1.default.BAD_REQUEST, "Selected sales representative is inactive.");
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
const getAllClients = async (params, options, actor) => {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper_1.paginationHelper.calculatePagination(options);
    const { searchTerm, city, salesRepId } = params;
    const where = {
        ...(searchTerm && {
            OR: SEARCHABLE_FIELDS.map((field) => ({
                [field]: { contains: searchTerm, mode: "insensitive" },
            })),
        }),
        ...(city && { city: { equals: city, mode: "insensitive" } }),
        // sales reps can only see their own clients
        ...((0, actor_1.isSalesRep)(actor)
            ? { salesRepId: actor.id }
            : salesRepId && { salesRepId }),
    };
    const orderBy = sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
        ? { [sortBy]: sortOrder }
        : { createdAt: "desc" };
    const result = await prisma_1.default.client.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: { salesRep: { select: { id: true, name: true } } },
    });
    const total = await prisma_1.default.client.count({ where });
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
const getClientById = async (id, actor) => {
    const client = await prisma_1.default.client.findUnique({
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
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Client not found");
    }
    if ((0, actor_1.isSalesRep)(actor) && client.salesRepId !== actor.id) {
        throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "You cannot access this client");
    }
    return client;
};
// ===============================
// UPDATE
// ===============================
const updateClient = async (id, payload, actor) => {
    return prisma_1.default.$transaction(async (tx) => {
        const old = await tx.client.findUnique({ where: { id } });
        if (!old) {
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Client not found");
        }
        if ((0, actor_1.isSalesRep)(actor) && old.salesRepId !== actor.id) {
            throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "You cannot update this client");
        }
        const data = {};
        for (const key of UPDATABLE_FIELDS) {
            if (payload[key] !== undefined) {
                data[key] = payload[key];
            }
        }
        // only non-sales roles can reassign a client
        if (!(0, actor_1.isSalesRep)(actor) && payload.salesRepId !== undefined) {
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
                newData: data,
            },
        });
        return updated;
    });
};
const deleteClient = async (id, actor) => {
    return prisma_1.default.$transaction(async (tx) => {
        const client = await tx.client.findUnique({
            where: { id },
        });
        if (!client) {
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Client not found");
        }
        if ((0, actor_1.isSalesRep)(actor) && client.salesRepId !== actor.id) {
            throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "You cannot delete this client");
        }
        // FIX: check first so the user gets a clear message instead of a
        // foreign-key error (500) when the client already has orders.
        const orderCount = await tx.order.count({ where: { clientId: id } });
        if (orderCount > 0) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, `This client has ${orderCount} order(s) and cannot be deleted`);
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
exports.ClientServices = {
    createClient,
    getAllClients,
    getClientById,
    updateClient,
    deleteClient,
};
