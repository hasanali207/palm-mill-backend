import { IntakeStatus, Prisma } from "@prisma/client";
import httpStatus from "http-status";
import { MillActor, optionalNumber, toNum } from "../../../helpers/millHelpers";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import { cleanText } from "../../../helpers/millText";

// ===============================
// LIST  (with how much raw palm nut is lying in each area now)
// ===============================

const getStorageAreas = async (includeInactive = false) => {
  const areas = await prisma.storageArea.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: { code: "asc" },
  });

  const stock = await prisma.palmIntake.groupBy({
    by: ["storageAreaId"],
    where: { status: { in: [IntakeStatus.STORED, IntakeStatus.PARTLY_USED] } },
    _sum: { remainingKg: true },
    _count: { _all: true },
  });
  const stockOf = new Map(stock.map((s) => [s.storageAreaId, s]));

  // latest picture of each area
  const photos = await prisma.millPhoto.findMany({
    where: { entityType: "STORAGE", entityId: { in: areas.map((a) => a.id) } },
    orderBy: { takenAt: "desc" },
    select: { entityId: true, url: true, takenAt: true },
  });
  const photoOf = new Map<string, { url: string; takenAt: Date }>();
  for (const p of photos) if (p.entityId && !photoOf.has(p.entityId)) photoOf.set(p.entityId, p);

  return areas.map((a) => {
    const s = stockOf.get(a.id);
    const currentKg = toNum(s?._sum.remainingKg);
    return {
      ...a,
      currentKg,
      lotsWaiting: s?._count._all || 0,
      fillPercent: a.capacityKg ? Math.min(100, Math.round((currentKg / toNum(a.capacityKg)) * 100)) : null,
      latestPhoto: photoOf.get(a.id) || null,
    };
  });
};

// ===============================
// DETAIL  (lots waiting in this area)
// ===============================

const getStorageAreaById = async (id: string) => {
  const area = await prisma.storageArea.findUnique({
    where: { id },
    include: {
      intakes: {
        where: { status: { in: [IntakeStatus.STORED, IntakeStatus.PARTLY_USED] } },
        orderBy: { receivedAt: "asc" },
        include: { farmer: { select: { id: true, name: true, farmerNumber: true, phone: true } } },
      },
    },
  });
  if (!area) throw new ApiError(httpStatus.NOT_FOUND, "Storage area not found");

  const photos = await prisma.millPhoto.findMany({
    where: { entityType: "STORAGE", entityId: id },
    orderBy: { takenAt: "desc" },
    take: 30,
  });

  return { ...area, photos };
};

// ===============================
// CREATE / UPDATE  (owner/admin)
// ===============================

const createStorageArea = async (data: any, actor: MillActor) => {
  const code = cleanText(data.code, 20)?.toUpperCase();
  const name = cleanText(data.name, 80);
  if (!code || !name) {
    throw new ApiError(httpStatus.BAD_REQUEST, "code and name are required");
  }

  const exists = await prisma.storageArea.findUnique({ where: { code } });
  if (exists) throw new ApiError(httpStatus.CONFLICT, `Storage area ${code} already exists`);

  const capacityKg = optionalNumber(data.capacityKg, "capacityKg");

  return prisma.$transaction(async (tx) => {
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

const updateStorageArea = async (id: string, payload: any, actor: MillActor) => {
  return prisma.$transaction(async (tx) => {
    const old = await tx.storageArea.findUnique({ where: { id } });
    if (!old) throw new ApiError(httpStatus.NOT_FOUND, "Storage area not found");

    const data: Prisma.StorageAreaUpdateInput = {};
    if (payload.name !== undefined) {
      const name = cleanText(payload.name, 80);
      if (!name) throw new ApiError(httpStatus.BAD_REQUEST, "Name cannot be empty");
      data.name = name;
    }
    if (payload.capacityKg !== undefined)
      data.capacityKg = optionalNumber(payload.capacityKg, "capacityKg");
    if (payload.isActive !== undefined) data.isActive = Boolean(payload.isActive);

    const updated = await tx.storageArea.update({ where: { id }, data });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "UPDATE",
        entity: "StorageArea",
        entityId: id,
        oldData: { name: old.name, capacityKg: toNum(old.capacityKg), isActive: old.isActive },
        newData: data as Prisma.InputJsonValue,
      },
    });
    return updated;
  });
};

export const StorageAreaServices = {
  getStorageAreas,
  getStorageAreaById,
  createStorageArea,
  updateStorageArea,
};
