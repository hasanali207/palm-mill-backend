"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StorageAreaServices = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const millText_1 = require("../../../helpers/millText");
// ===============================
// LIST  (with how much raw palm nut is lying in each area now)
// ===============================
const getStorageAreas = async (includeInactive = false) => {
    const areas = await prisma_1.default.storageArea.findMany({
        where: includeInactive ? {} : { isActive: true },
        orderBy: { code: "asc" },
    });
    const stock = await prisma_1.default.palmIntake.groupBy({
        by: ["storageAreaId"],
        where: { status: { in: [client_1.IntakeStatus.STORED, client_1.IntakeStatus.PARTLY_USED] } },
        _sum: { remainingKg: true },
        _count: { _all: true },
    });
    const stockOf = new Map(stock.map((s) => [s.storageAreaId, s]));
    // latest picture of each area
    const photos = await prisma_1.default.millPhoto.findMany({
        where: { entityType: "STORAGE", entityId: { in: areas.map((a) => a.id) } },
        orderBy: { takenAt: "desc" },
        select: { entityId: true, url: true, takenAt: true },
    });
    const photoOf = new Map();
    for (const p of photos)
        if (p.entityId && !photoOf.has(p.entityId))
            photoOf.set(p.entityId, p);
    return areas.map((a) => {
        const s = stockOf.get(a.id);
        const currentKg = (0, millHelpers_1.toNum)(s?._sum.remainingKg);
        return {
            ...a,
            currentKg,
            lotsWaiting: s?._count._all || 0,
            fillPercent: a.capacityKg ? Math.min(100, Math.round((currentKg / (0, millHelpers_1.toNum)(a.capacityKg)) * 100)) : null,
            latestPhoto: photoOf.get(a.id) || null,
        };
    });
};
// ===============================
// DETAIL  (lots waiting in this area)
// ===============================
const getStorageAreaById = async (id) => {
    const area = await prisma_1.default.storageArea.findUnique({
        where: { id },
        include: {
            intakes: {
                where: { status: { in: [client_1.IntakeStatus.STORED, client_1.IntakeStatus.PARTLY_USED] } },
                orderBy: { receivedAt: "asc" },
                include: { farmer: { select: { id: true, name: true, farmerNumber: true, phone: true } } },
            },
        },
    });
    if (!area)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Storage area not found");
    const photos = await prisma_1.default.millPhoto.findMany({
        where: { entityType: "STORAGE", entityId: id },
        orderBy: { takenAt: "desc" },
        take: 30,
    });
    return { ...area, photos };
};
// ===============================
// CREATE / UPDATE  (owner/admin)
// ===============================
const createStorageArea = async (data, actor) => {
    const code = (0, millText_1.cleanText)(data.code, 20)?.toUpperCase();
    const name = (0, millText_1.cleanText)(data.name, 80);
    if (!code || !name) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "code and name are required");
    }
    const exists = await prisma_1.default.storageArea.findUnique({ where: { code } });
    if (exists)
        throw new ApiErrors_1.default(http_status_1.default.CONFLICT, `Storage area ${code} already exists`);
    const capacityKg = (0, millHelpers_1.optionalNumber)(data.capacityKg, "capacityKg");
    return prisma_1.default.$transaction(async (tx) => {
        const area = await tx.storageArea.create({
            data: { code, name, capacityKg },
        });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "CREATE",
                entity: "StorageArea",
                entityId: area.id,
                newData: { code, name, capacityKg },
            },
        });
        return area;
    });
};
const updateStorageArea = async (id, payload, actor) => {
    return prisma_1.default.$transaction(async (tx) => {
        const old = await tx.storageArea.findUnique({ where: { id } });
        if (!old)
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Storage area not found");
        const data = {};
        if (payload.name !== undefined) {
            const name = (0, millText_1.cleanText)(payload.name, 80);
            if (!name)
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Name cannot be empty");
            data.name = name;
        }
        if (payload.capacityKg !== undefined)
            data.capacityKg = (0, millHelpers_1.optionalNumber)(payload.capacityKg, "capacityKg");
        if (payload.isActive !== undefined)
            data.isActive = Boolean(payload.isActive);
        const updated = await tx.storageArea.update({ where: { id }, data });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "UPDATE",
                entity: "StorageArea",
                entityId: id,
                oldData: { name: old.name, capacityKg: (0, millHelpers_1.toNum)(old.capacityKg), isActive: old.isActive },
                newData: data,
            },
        });
        return updated;
    });
};
exports.StorageAreaServices = {
    getStorageAreas,
    getStorageAreaById,
    createStorageArea,
    updateStorageArea,
};
