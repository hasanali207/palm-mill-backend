import { MillPhotoEntity, Prisma, UserRole } from "@prisma/client";
import httpStatus from "http-status";
import {
  clientId,
  MillActor,
  millDayRange,
  parseDateOr,
} from "../../../helpers/millHelpers";
import { paginationHelper } from "../../../helpers/paginationHelper";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import { IPaginationOptions } from "../../interfaces/pagination";
import { cleanText } from "../../../helpers/millText";
import { MillPhotoStorage, sniffImage } from "./millPhoto.storage";

const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

const asEntity = (value: unknown): MillPhotoEntity => {
  const e = String(value || "").toUpperCase();
  if (!(e in MillPhotoEntity)) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      `entityType must be one of ${Object.keys(MillPhotoEntity).join(", ")}`,
    );
  }
  return e as MillPhotoEntity;
};

/** BATCH pictures: which ProcessStage (accepts the stage id or its code) */
const resolveStageId = async (value: unknown): Promise<string | null> => {
  if (value === undefined || value === null || value === "") return null;
  const v = String(value);
  const stage = await prisma.processStage.findFirst({
    where: { OR: [{ id: v }, { code: v.toUpperCase() }] },
    select: { id: true },
  });
  if (!stage) throw new ApiError(httpStatus.BAD_REQUEST, "Unknown stage");
  return stage.id;
};

// ===============================
// UPLOAD — multipart: file + { id?, entityType, entityId?, stageId?, caption?, takenAt? }
// ===============================

const uploadPhoto = async (
  file: Express.Multer.File | undefined,
  body: any,
  actor: MillActor,
) => {
  const id = clientId(body.id);

  // phone retried after a weak connection — picture is already here
  if (id) {
    const existing = await prisma.millPhoto.findUnique({ where: { id } });
    if (existing) return existing;
  }

  if (!file?.buffer?.length) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Picture file is required (field: file)");
  }

  const info = sniffImage(file.buffer);
  if (!info || !ALLOWED.includes(info.mime)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Only JPG, PNG or WEBP pictures");
  }

  const entityType = asEntity(body.entityType);
  const entityId = body.entityId ? String(body.entityId).slice(0, 64) : null;
  if (entityType !== MillPhotoEntity.DAILY && !entityId) {
    throw new ApiError(httpStatus.BAD_REQUEST, "entityId is required");
  }

  const stored = await MillPhotoStorage.save(
    file.buffer,
    info.ext,
    info.mime,
    entityType.toLowerCase(),
  );

  try {
    return await prisma.millPhoto.create({
      data: {
        ...(id ? { id } : {}),
        entityType,
        entityId,
        stageId: await resolveStageId(body.stageId ?? body.stage),
        caption: cleanText(body.caption, 300),
        url: stored.url,
        storageKey: stored.storageKey,
        mimeType: info.mime,
        size: file.size,
        width: stored.width ?? info.width ?? null,
        height: stored.height ?? info.height ?? null,
        takenAt: parseDateOr(body.takenAt, new Date(), "takenAt"),
        uploadedById: actor.id,
      },
    });
  } catch (err) {
    // two retries arrived together: keep one row, drop the extra file
    await MillPhotoStorage.remove(stored.storageKey);
    if (id && err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const existing = await prisma.millPhoto.findUnique({ where: { id } });
      if (existing) return existing;
    }
    throw err;
  }
};

// ===============================
// LIST — gallery by record, by day, by stage
// ===============================

const getPhotos = async (
  params: { entityType?: string; entityId?: string; stageId?: string; date?: string },
  options: IPaginationOptions,
) => {
  const { limit, page, skip } = paginationHelper.calculatePagination({
    ...options,
    limit: options.limit || 40,
  });

  const range = params.date ? millDayRange(params.date) : null;

  const where: Prisma.MillPhotoWhereInput = {
    ...(params.entityType && { entityType: asEntity(params.entityType) }),
    ...(params.entityId && { entityId: params.entityId }),
    ...(params.stageId && { stageId: await resolveStageId(params.stageId) }),
    ...(range && { takenAt: { gte: range.start, lte: range.end } }),
  };

  const [data, total] = await Promise.all([
    prisma.millPhoto.findMany({
      where,
      skip,
      take: limit,
      orderBy: { takenAt: "desc" },
      include: { uploadedBy: { select: { id: true, name: true } } },
    }),
    prisma.millPhoto.count({ where }),
  ]);

  return { meta: { page, limit, total }, data };
};

// ===============================
// DELETE — owner/admin, or the person who took it
// ===============================

const deletePhoto = async (id: string, actor: MillActor) => {
  const photo = await prisma.millPhoto.findUnique({ where: { id } });
  if (!photo) throw new ApiError(httpStatus.NOT_FOUND, "Picture not found");

  const isAdmin = actor.role === UserRole.OWNER || actor.role === UserRole.ADMIN;
  if (!isAdmin && photo.uploadedById !== actor.id) {
    throw new ApiError(httpStatus.FORBIDDEN, "You can only delete your own pictures");
  }

  await prisma.$transaction(async (tx) => {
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

  await MillPhotoStorage.remove(photo.storageKey);

  return { id };
};

export const MillPhotoServices = {
  uploadPhoto,
  getPhotos,
  deletePhoto,
};
