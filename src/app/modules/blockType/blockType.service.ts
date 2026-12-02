import { BlockSize, Prisma } from "@prisma/client";
import httpStatus from "http-status";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";

// ========================================
// CREATE BLOCK TYPE
// ========================================

const create = async (payload: any) => {
  const name = String(payload.name ?? "").trim();
  if (!Object.values(BlockSize).includes(payload.size)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid block size");
  }
  const size = payload.size as BlockSize;

  const defaultUnitPrice = Number(payload.defaultUnitPrice);
  const curingDays = payload.curingDays ?? 7;

  if (
    !name ||
    !size ||
    payload.defaultUnitPrice === undefined ||
    payload.defaultUnitPrice === null ||
    !Number.isFinite(defaultUnitPrice) ||
    defaultUnitPrice < 0 ||
    !Number.isInteger(curingDays) ||
    curingDays < 0
  ) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid block type data");
  }

  return prisma.blockType.create({
    data: {
      name,
      size,
      defaultUnitPrice,
      curingDays,
    },
  });
};

// ========================================
// GET ALL BLOCK TYPES
// ========================================

const list = async (
  params: { searchTerm?: string; isActive?: string } = {},
) => {
  const { searchTerm, isActive } = params;

  const searchConditions: Prisma.BlockTypeWhereInput[] = [];

  if (searchTerm) {
    searchConditions.push({
      name: { contains: searchTerm, mode: "insensitive" },
    });

    // searchTerm jodi valid enum value hoy tokhon-i size e match koro
    const matchedSize = Object.values(BlockSize).find(
      (s) => s.toLowerCase() === searchTerm.toLowerCase(),
    );
    if (matchedSize) {
      searchConditions.push({ size: matchedSize });
    }
  }

  return prisma.blockType.findMany({
    where: {
      ...(searchConditions.length && { OR: searchConditions }),
      ...(isActive !== undefined && { isActive: isActive === "true" }),
    },
    orderBy: [{ size: "asc" }, { name: "asc" }],
  });
};
// ========================================
// GET SINGLE BLOCK TYPE
// ========================================

const getById = async (id: string) => {
  const result = await prisma.blockType.findUnique({
    where: { id },
  });

  if (!result) {
    throw new ApiError(httpStatus.NOT_FOUND, "Block type not found");
  }

  return result;
};

// ========================================
// UPDATE BLOCK TYPE
// ========================================

const update = async (id: string, payload: any) => {
  const oldData = await prisma.blockType.findUnique({
    where: { id },
  });

  if (!oldData) {
    throw new ApiError(httpStatus.NOT_FOUND, "Block type not found");
  }

  const data: {
    name?: string;
    defaultUnitPrice?: number;
    curingDays?: number;
    isActive?: boolean;
  } = {};

  if (payload.name !== undefined) {
    const name = String(payload.name).trim();

    if (!name) {
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        "Block type name cannot be empty",
      );
    }

    data.name = name;
  }

  if (payload.defaultUnitPrice !== undefined) {
    const price = Number(payload.defaultUnitPrice);

    if (!Number.isFinite(price) || price < 0) {
      throw new ApiError(httpStatus.BAD_REQUEST, "Invalid default unit price");
    }

    data.defaultUnitPrice = price;
  }

  if (payload.curingDays !== undefined) {
    if (!Number.isInteger(payload.curingDays) || payload.curingDays < 0) {
      throw new ApiError(httpStatus.BAD_REQUEST, "Invalid curing days");
    }

    data.curingDays = payload.curingDays;
  }

  if (payload.isActive !== undefined) {
    if (typeof payload.isActive !== "boolean") {
      throw new ApiError(httpStatus.BAD_REQUEST, "isActive must be a boolean");
    }

    data.isActive = payload.isActive;
  }

  return prisma.blockType.update({
    where: { id },
    data,
  });
};

// ========================================
// DELETE BLOCK TYPE
// ========================================

const remove = async (id: string) => {
  const blockType = await prisma.blockType.findUnique({
    where: { id },
  });

  if (!blockType) {
    throw new ApiError(httpStatus.NOT_FOUND, "Block type not found");
  }

  // Order item-এ ব্যবহৃত হলে delete না করে deactivate করা নিরাপদ।
  const orderItemCount = await prisma.orderItem.count({
    where: { blockTypeId: id },
  });

  if (orderItemCount > 0) {
    throw new ApiError(
      httpStatus.CONFLICT,
      "This block type is already used in orders. Deactivate it instead.",
    );
  }

  return prisma.blockType.delete({
    where: { id },
  });
};

// ========================================
// EXPORT
// ========================================

export const blockTypeService = {
  create,
  list,
  getById,
  update,
  remove,
};
