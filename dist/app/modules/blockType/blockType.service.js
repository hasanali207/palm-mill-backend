"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.blockTypeService = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
// ========================================
// CREATE BLOCK TYPE
// ========================================
const create = async (payload) => {
    const name = String(payload.name ?? "").trim();
    if (!Object.values(client_1.BlockSize).includes(payload.size)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid block size");
    }
    const size = payload.size;
    const defaultUnitPrice = Number(payload.defaultUnitPrice);
    const curingDays = payload.curingDays ?? 7;
    if (!name ||
        !size ||
        payload.defaultUnitPrice === undefined ||
        payload.defaultUnitPrice === null ||
        !Number.isFinite(defaultUnitPrice) ||
        defaultUnitPrice < 0 ||
        !Number.isInteger(curingDays) ||
        curingDays < 0) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid block type data");
    }
    return prisma_1.default.blockType.create({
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
const list = async (params = {}) => {
    const { searchTerm, isActive } = params;
    const searchConditions = [];
    if (searchTerm) {
        searchConditions.push({
            name: { contains: searchTerm, mode: "insensitive" },
        });
        // searchTerm jodi valid enum value hoy tokhon-i size e match koro
        const matchedSize = Object.values(client_1.BlockSize).find((s) => s.toLowerCase() === searchTerm.toLowerCase());
        if (matchedSize) {
            searchConditions.push({ size: matchedSize });
        }
    }
    return prisma_1.default.blockType.findMany({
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
const getById = async (id) => {
    const result = await prisma_1.default.blockType.findUnique({
        where: { id },
    });
    if (!result) {
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Block type not found");
    }
    return result;
};
// ========================================
// UPDATE BLOCK TYPE
// ========================================
const update = async (id, payload) => {
    const oldData = await prisma_1.default.blockType.findUnique({
        where: { id },
    });
    if (!oldData) {
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Block type not found");
    }
    const data = {};
    if (payload.name !== undefined) {
        const name = String(payload.name).trim();
        if (!name) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Block type name cannot be empty");
        }
        data.name = name;
    }
    if (payload.defaultUnitPrice !== undefined) {
        const price = Number(payload.defaultUnitPrice);
        if (!Number.isFinite(price) || price < 0) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid default unit price");
        }
        data.defaultUnitPrice = price;
    }
    if (payload.curingDays !== undefined) {
        if (!Number.isInteger(payload.curingDays) || payload.curingDays < 0) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid curing days");
        }
        data.curingDays = payload.curingDays;
    }
    if (payload.isActive !== undefined) {
        if (typeof payload.isActive !== "boolean") {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "isActive must be a boolean");
        }
        data.isActive = payload.isActive;
    }
    return prisma_1.default.blockType.update({
        where: { id },
        data,
    });
};
// ========================================
// DELETE BLOCK TYPE
// ========================================
const remove = async (id) => {
    const blockType = await prisma_1.default.blockType.findUnique({
        where: { id },
    });
    if (!blockType) {
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Block type not found");
    }
    // Order item-এ ব্যবহৃত হলে delete না করে deactivate করা নিরাপদ।
    const orderItemCount = await prisma_1.default.orderItem.count({
        where: { blockTypeId: id },
    });
    if (orderItemCount > 0) {
        throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "This block type is already used in orders. Deactivate it instead.");
    }
    return prisma_1.default.blockType.delete({
        where: { id },
    });
};
// ========================================
// EXPORT
// ========================================
exports.blockTypeService = {
    create,
    list,
    getById,
    update,
    remove,
};
