"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.inventoryService = void 0;
const client_1 = require("@prisma/client");
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const searchAbleFields = ["name", "size"];
const filterableFields = ["searchTerm", "blockTypeId", "isActive"];
/* -------------------------------------------------------------------------- */
/*                              Inventory Summary                             */
/* -------------------------------------------------------------------------- */
const summary = async () => {
    const [inventory, totals] = await Promise.all([
        prisma_1.default.inventoryBalance.findMany({
            orderBy: {
                blockTypeId: "asc",
            },
            include: {
                blockType: true,
            },
        }),
        prisma_1.default.inventoryBalance.aggregate({
            _sum: {
                availableQty: true,
                curingQty: true,
                reservedQty: true,
                damagedQty: true,
            },
        }),
    ]);
    return {
        totals: {
            availableQty: totals._sum.availableQty ?? 0,
            curingQty: totals._sum.curingQty ?? 0,
            reservedQty: totals._sum.reservedQty ?? 0,
            damagedQty: totals._sum.damagedQty ?? 0,
        },
        data: inventory,
    };
};
/* -------------------------------------------------------------------------- */
/*                            Inventory Pagination                            */
/* -------------------------------------------------------------------------- */
const getAllInventory = async (params, options) => {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper_1.paginationHelper.calculatePagination(options);
    const { searchTerm, ...filterData } = params;
    const andConditions = [];
    // Search by block type name or size
    if (searchTerm) {
        andConditions.push({
            blockType: {
                OR: searchAbleFields.map((field) => ({
                    [field]: {
                        contains: searchTerm,
                        mode: "insensitive",
                    },
                })),
            },
        });
    }
    // Filter by block type
    if (filterData.blockTypeId) {
        andConditions.push({
            blockTypeId: filterData.blockTypeId,
        });
    }
    // Filter by active block type
    if (filterData.isActive !== undefined) {
        if (!["true", "false"].includes(filterData.isActive)) {
            throw new ApiErrors_1.default(400, "isActive must be true or false");
        }
        andConditions.push({
            blockType: {
                isActive: filterData.isActive === "true",
            },
        });
    }
    const whereConditions = andConditions.length > 0 ? { AND: andConditions } : {};
    // Validate sorting fields
    const allowedSortFields = [
        "availableQty",
        "curingQty",
        "reservedQty",
        "damagedQty",
        "blockTypeId",
    ];
    const finalSortBy = allowedSortFields.includes(sortBy)
        ? sortBy
        : "blockTypeId";
    const finalSortOrder = sortOrder === "desc" ? "desc" : "asc";
    const [result, total] = await Promise.all([
        prisma_1.default.inventoryBalance.findMany({
            where: whereConditions,
            skip,
            take: limit,
            orderBy: {
                [finalSortBy]: finalSortOrder,
            },
            include: {
                blockType: true,
            },
        }),
        prisma_1.default.inventoryBalance.count({
            where: whereConditions,
        }),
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
/* -------------------------------------------------------------------------- */
/*                            Inventory Adjustment                            */
/* -------------------------------------------------------------------------- */
const adjust = async (payload, actorId) => {
    const { blockTypeId, quantity, reason } = payload;
    if (!blockTypeId ||
        !Number.isInteger(quantity) ||
        quantity === 0 ||
        !reason?.trim()) {
        throw new ApiErrors_1.default(400, "blockTypeId, non-zero integer quantity and reason are required");
    }
    return prisma_1.default.$transaction(async (tx) => {
        const blockType = await tx.blockType.findUnique({
            where: {
                id: blockTypeId,
            },
        });
        if (!blockType) {
            throw new ApiErrors_1.default(404, "Block type not found");
        }
        if (!blockType.isActive) {
            throw new ApiErrors_1.default(400, "Inactive block type cannot be adjusted");
        }
        const inventory = await tx.inventoryBalance.upsert({
            where: {
                blockTypeId,
            },
            // FIX: create the row at 0 — the increment below applies the quantity.
            // (Before, a first positive adjustment was counted twice.)
            create: {
                blockTypeId,
                availableQty: 0,
            },
            update: {},
        });
        // Prevent negative inventory
        if (quantity < 0 && inventory.availableQty < Math.abs(quantity)) {
            throw new ApiErrors_1.default(409, "Adjustment exceeds available inventory");
        }
        const balanceUpdate = await tx.inventoryBalance.updateMany({
            where: {
                blockTypeId,
                ...(quantity < 0
                    ? {
                        availableQty: {
                            gte: Math.abs(quantity),
                        },
                    }
                    : {}),
            },
            data: {
                availableQty: {
                    increment: quantity,
                },
            },
        });
        if (balanceUpdate.count !== 1) {
            throw new ApiErrors_1.default(409, "Inventory balance changed concurrently; please retry");
        }
        const updatedInventory = await tx.inventoryBalance.findUniqueOrThrow({
            where: {
                blockTypeId,
            },
            include: {
                blockType: true,
            },
        });
        await tx.stockMovement.create({
            data: {
                blockTypeId,
                type: client_1.StockMovementType.ADJUSTMENT,
                quantity: Math.abs(quantity),
                // direction is kept in the reason because quantity is stored unsigned
                reason: `${quantity > 0 ? "+" : "-"}${Math.abs(quantity)} · ${reason.trim()}`,
                createdById: actorId,
            },
        });
        await tx.auditLog.create({
            data: {
                userId: actorId,
                action: "ADJUST_INVENTORY",
                entity: "InventoryBalance",
                entityId: updatedInventory.id,
                oldData: {
                    availableQty: inventory.availableQty,
                },
                newData: {
                    availableQty: updatedInventory.availableQty,
                },
                reason,
            },
        });
        return updatedInventory;
    });
};
/* -------------------------------------------------------------------------- */
/*                              Damaged Inventory                             */
/* -------------------------------------------------------------------------- */
const damage = async (payload, actorId) => {
    const { blockTypeId, quantity, reason } = payload;
    if (!blockTypeId ||
        !Number.isInteger(quantity) ||
        quantity <= 0 ||
        !reason?.trim()) {
        throw new ApiErrors_1.default(400, "blockTypeId, positive quantity and reason are required");
    }
    return prisma_1.default.$transaction(async (tx) => {
        const inventory = await tx.inventoryBalance.findUnique({
            where: {
                blockTypeId,
            },
            include: {
                blockType: true,
            },
        });
        if (!inventory) {
            throw new ApiErrors_1.default(404, "Inventory balance not found");
        }
        // Only available stock can be marked damaged
        const inventoryUpdate = await tx.inventoryBalance.updateMany({
            where: {
                blockTypeId,
                availableQty: {
                    gte: quantity,
                },
            },
            data: {
                availableQty: {
                    decrement: quantity,
                },
                damagedQty: {
                    increment: quantity,
                },
            },
        });
        if (inventoryUpdate.count !== 1) {
            throw new ApiErrors_1.default(409, "Insufficient available stock or inventory changed concurrently");
        }
        const updatedInventory = await tx.inventoryBalance.findUniqueOrThrow({
            where: {
                blockTypeId,
            },
            include: {
                blockType: true,
            },
        });
        await tx.stockMovement.create({
            data: {
                blockTypeId,
                type: client_1.StockMovementType.DAMAGE,
                quantity,
                reason,
                createdById: actorId,
            },
        });
        await tx.auditLog.create({
            data: {
                userId: actorId,
                action: "DAMAGE_INVENTORY",
                entity: "InventoryBalance",
                entityId: updatedInventory.id,
                oldData: {
                    availableQty: inventory.availableQty,
                    damagedQty: inventory.damagedQty,
                },
                newData: {
                    availableQty: updatedInventory.availableQty,
                    damagedQty: updatedInventory.damagedQty,
                },
                reason,
            },
        });
        return updatedInventory;
    });
};
exports.inventoryService = {
    summary,
    getAllInventory,
    adjust,
    damage,
};
