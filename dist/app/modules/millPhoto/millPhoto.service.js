"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillPhotoServices = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const millText_1 = require("../../../helpers/millText");
const millPhoto_storage_1 = require("./millPhoto.storage");
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];
const asEntity = (value) => {
    const e = String(value || "").toUpperCase();
    if (!(e in client_1.MillPhotoEntity)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `entityType must be one of ${Object.keys(client_1.MillPhotoEntity).join(", ")}`);
    }
    return e;
};
/** BATCH pictures: which ProcessStage (accepts the stage id or its code) */
const resolveStageId = async (value) => {
    if (value === undefined || value === null || value === "")
        return null;
    const v = String(value);
    const stage = await prisma_1.default.processStage.findFirst({
        where: { OR: [{ id: v }, { code: v.toUpperCase() }] },
        select: { id: true },
    });
    if (!stage)
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Unknown stage");
    return stage.id;
};
// ===============================
// UPLOAD — multipart: file + { id?, entityType, entityId?, stageId?, caption?, takenAt? }
// ===============================
const uploadPhoto = async (file, body, actor) => {
    const id = (0, millHelpers_1.clientId)(body.id);
    // phone retried after a weak connection — picture is already here
    if (id) {
        const existing = await prisma_1.default.millPhoto.findUnique({ where: { id } });
        if (existing)
            return existing;
    }
    if (!file?.buffer?.length) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Picture file is required (field: file)");
    }
    const info = (0, millPhoto_storage_1.sniffImage)(file.buffer);
    if (!info || !ALLOWED.includes(info.mime)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Only JPG, PNG or WEBP pictures");
    }
    const entityType = asEntity(body.entityType);
    const entityId = body.entityId ? String(body.entityId).slice(0, 64) : null;
    if (entityType !== client_1.MillPhotoEntity.DAILY && !entityId) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "entityId is required");
    }
    const stored = await millPhoto_storage_1.MillPhotoStorage.save(file.buffer, info.ext, info.mime, entityType.toLowerCase());
    try {
        return await prisma_1.default.millPhoto.create({
            data: {
                ...(id ? { id } : {}),
                entityType,
                entityId,
                stageId: await resolveStageId(body.stageId ?? body.stage),
                caption: (0, millText_1.cleanText)(body.caption, 300),
                url: stored.url,
                storageKey: stored.storageKey,
                mimeType: info.mime,
                size: file.size,
                width: stored.width ?? info.width ?? null,
                height: stored.height ?? info.height ?? null,
                takenAt: (0, millHelpers_1.parseDateOr)(body.takenAt, new Date(), "takenAt"),
                uploadedById: actor.id,
            },
        });
    }
    catch (err) {
        // two retries arrived together: keep one row, drop the extra file
        await millPhoto_storage_1.MillPhotoStorage.remove(stored.storageKey);
        if (id && err instanceof client_1.Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
            const existing = await prisma_1.default.millPhoto.findUnique({ where: { id } });
            if (existing)
                return existing;
        }
        throw err;
    }
};
// ===============================
// LIST — gallery by record, by day, by stage
// ===============================
const getPhotos = async (params, options) => {
    const { limit, page, skip } = paginationHelper_1.paginationHelper.calculatePagination({
        ...options,
        limit: options.limit || 40,
    });
    const range = params.date ? (0, millHelpers_1.millDayRange)(params.date) : null;
    const where = {
        ...(params.entityType && { entityType: asEntity(params.entityType) }),
        ...(params.entityId && { entityId: params.entityId }),
        ...(params.stageId && { stageId: await resolveStageId(params.stageId) }),
        ...(range && { takenAt: { gte: range.start, lte: range.end } }),
    };
    const [data, total] = await Promise.all([
        prisma_1.default.millPhoto.findMany({
            where,
            skip,
            take: limit,
            orderBy: { takenAt: "desc" },
            include: { uploadedBy: { select: { id: true, name: true } } },
        }),
        prisma_1.default.millPhoto.count({ where }),
    ]);
    return { meta: { page, limit, total }, data };
};
// ===============================
// DELETE — owner/admin, or the person who took it
// ===============================
const deletePhoto = async (id, actor) => {
    const photo = await prisma_1.default.millPhoto.findUnique({ where: { id } });
    if (!photo)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Picture not found");
    const isAdmin = actor.role === client_1.UserRole.OWNER || actor.role === client_1.UserRole.ADMIN;
    if (!isAdmin && photo.uploadedById !== actor.id) {
        throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "You can only delete your own pictures");
    }
    await prisma_1.default.$transaction(async (tx) => {
        await tx.millPhoto.delete({ where: { id } });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "DELETE",
                entity: "MillPhoto",
                entityId: id,
                oldData: {
                    entityType: photo.entityType,
                    entityId: photo.entityId,
                    url: photo.url,
                },
            },
        });
    });
    await millPhoto_storage_1.MillPhotoStorage.remove(photo.storageKey);
    return { id };
};
exports.MillPhotoServices = {
    uploadPhoto,
    getPhotos,
    deletePhoto,
};
