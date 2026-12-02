"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.auditService = void 0;
const http_status_1 = __importDefault(require("http-status"));
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const list = async (params, options) => {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper_1.paginationHelper.calculatePagination(options);
    const { searchTerm, entity, entityId, userId, action, from, to } = params;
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
    const orderBy = sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
        ? { [sortBy]: sortOrder }
        : { createdAt: "desc" };
    const [result, total] = await Promise.all([
        prisma_1.default.auditLog.findMany({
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
        prisma_1.default.auditLog.count({ where }),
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
const getById = async (id) => {
    return prisma_1.default.auditLog.findUniqueOrThrow({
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
exports.auditService = {
    list,
    getById,
};
