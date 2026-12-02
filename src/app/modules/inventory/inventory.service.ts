import { Prisma, StockMovementType } from "@prisma/client";

import { paginationHelper } from "../../../helpers/paginationHelper";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";

type IInventoryFilterRequest = {
  searchTerm?: string;
  blockTypeId?: string;
  isActive?: string;
};

type IAdjustInventoryPayload = {
  blockTypeId: string;
  quantity: number;
  reason: string;
};

type IDamageInventoryPayload = {
  blockTypeId: string;
  quantity: number;
  reason: string;
};

const searchAbleFields = ["name", "size"];

const filterableFields = ["searchTerm", "blockTypeId", "isActive"];

/* -------------------------------------------------------------------------- */
/*                              Inventory Summary                             */
/* -------------------------------------------------------------------------- */

const summary = async () => {
  const [inventory, totals] = await Promise.all([
    prisma.inventoryBalance.findMany({
      orderBy: {
        blockTypeId: "asc",
      },
      include: {
        blockType: true,
      },
    }),

    prisma.inventoryBalance.aggregate({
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

const getAllInventory = async (
  params: IInventoryFilterRequest,
  options: any,
) => {
  const { limit, page, skip, sortBy, sortOrder } =
    paginationHelper.calculatePagination(options);

  const { searchTerm, ...filterData } = params;

  const andConditions: Prisma.InventoryBalanceWhereInput[] = [];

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
      throw new ApiError(400, "isActive must be true or false");
    }

    andConditions.push({
      blockType: {
        isActive: filterData.isActive === "true",
      },
    });
  }

  const whereConditions: Prisma.InventoryBalanceWhereInput =
    andConditions.length > 0 ? { AND: andConditions } : {};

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
    prisma.inventoryBalance.findMany({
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

    prisma.inventoryBalance.count({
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

const adjust = async (payload: IAdjustInventoryPayload, actorId: string) => {
  const { blockTypeId, quantity, reason } = payload;

  if (
    !blockTypeId ||
    !Number.isInteger(quantity) ||
    quantity === 0 ||
    !reason?.trim()
  ) {
    throw new ApiError(
      400,
      "blockTypeId, non-zero integer quantity and reason are required",
    );
  }

  return prisma.$transaction(async (tx) => {
    const blockType = await tx.blockType.findUnique({
      where: {
        id: blockTypeId,
      },
    });

    if (!blockType) {
      throw new ApiError(404, "Block type not found");
    }

    if (!blockType.isActive) {
      throw new ApiError(400, "Inactive block type cannot be adjusted");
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
      throw new ApiError(409, "Adjustment exceeds available inventory");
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
      throw new ApiError(
        409,
        "Inventory balance changed concurrently; please retry",
      );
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
        type: StockMovementType.ADJUSTMENT,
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

const damage = async (payload: IDamageInventoryPayload, actorId: string) => {
  const { blockTypeId, quantity, reason } = payload;

  if (
    !blockTypeId ||
    !Number.isInteger(quantity) ||
    quantity <= 0 ||
    !reason?.trim()
  ) {
    throw new ApiError(
      400,
      "blockTypeId, positive quantity and reason are required",
    );
  }

  return prisma.$transaction(async (tx) => {
    const inventory = await tx.inventoryBalance.findUnique({
      where: {
        blockTypeId,
      },
      include: {
        blockType: true,
      },
    });

    if (!inventory) {
      throw new ApiError(404, "Inventory balance not found");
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
      throw new ApiError(
        409,
        "Insufficient available stock or inventory changed concurrently",
      );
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
        type: StockMovementType.DAMAGE,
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

export const inventoryService = {
  summary,
  getAllInventory,
  adjust,
  damage,
};
