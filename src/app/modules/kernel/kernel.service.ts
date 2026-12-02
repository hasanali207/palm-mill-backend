import { Prisma } from "@prisma/client";
import httpStatus from "http-status";
import {
  clientId,
  MillActor,
  millDayRange,
  optionalInt,
  optionalNumber,
  parseDateOr,
  pct,
  positiveNumber,
  toNum,
} from "../../../helpers/millHelpers";
import { paginationHelper } from "../../../helpers/paginationHelper";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import { IPaginationOptions } from "../../interfaces/pagination";
import { cleanText } from "../../../helpers/millText";

const SORTABLE_FIELDS = ["recordDate", "createdAt", "kernelKg"];

// ===============================
// CREATE
// body: { id?, recordDate?, batchId?, nutInputKg?, kernelKg, shellKg?, crackedKg?, kernelOilL?, bagsPacked?, notes? }
// kernel recovery % = kernelKg ÷ nutInputKg × 100, only when both were measured
// ===============================

const createKernelRecord = async (data: any, actor: MillActor) => {
  const id = clientId(data.id);

  if (id) {
    const existing = await prisma.kernelRecord.findUnique({ where: { id } });
    if (existing) return existing;
  }

  const kernelKg = positiveNumber(data.kernelKg, "kernelKg", true);
  const recordDate = parseDateOr(data.recordDate, new Date(), "recordDate");

  return prisma.$transaction(async (tx) => {
    if (data.batchId) {
      const batch = await tx.millBatch.findUnique({ where: { id: String(data.batchId) } });
      if (!batch) throw new ApiError(httpStatus.NOT_FOUND, "Batch not found");
    }

    const record = await tx.kernelRecord.create({
      data: {
        ...(id ? { id } : {}),
        recordDate,
        batchId: data.batchId ? String(data.batchId) : null,
        kernelKg,
        nutInputKg: optionalNumber(data.nutInputKg, "nutInputKg"),
        shellKg: optionalNumber(data.shellKg, "shellKg"),
        crackedKg: optionalNumber(data.crackedKg, "crackedKg"),
        kernelOilL: optionalNumber(data.kernelOilL, "kernelOilL"),
        bagsPacked: optionalInt(data.bagsPacked, "bagsPacked"),
        notes: cleanText(data.notes, 1000),
        recordedById: actor.id,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "CREATE",
        entity: "KernelRecord",
        entityId: record.id,
        newData: { kernelKg, batchId: record.batchId },
      },
    });

    return record;
  });
};

// ===============================
// GET ALL
// ===============================

const getKernelRecords = async (
  params: { date?: string; from?: string; to?: string; batchId?: string },
  options: IPaginationOptions,
) => {
  const { limit, page, skip, sortBy, sortOrder } =
    paginationHelper.calculatePagination(options);

  let recordDate: Prisma.DateTimeFilter | undefined;
  if (params.date) {
    const r = millDayRange(params.date);
    recordDate = { gte: r.start, lte: r.end };
  } else if (params.from || params.to) {
    recordDate = {
      ...(params.from && { gte: millDayRange(params.from).start }),
      ...(params.to && { lte: millDayRange(params.to).end }),
    };
  }

  const where: Prisma.KernelRecordWhereInput = {
    ...(recordDate && { recordDate }),
    ...(params.batchId && { batchId: params.batchId }),
  };

  const orderBy =
    sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
      ? { [sortBy]: sortOrder }
      : { recordDate: "desc" as const };

  const [items, total, sum, measured] = await Promise.all([
    prisma.kernelRecord.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: {
        batch: { select: { id: true, batchNumber: true } },
        recordedBy: { select: { id: true, name: true } },
      },
    }),
    prisma.kernelRecord.count({ where }),
    prisma.kernelRecord.aggregate({
      where,
      _sum: { kernelKg: true, shellKg: true, crackedKg: true, kernelOilL: true, bagsPacked: true },
    }),
    // only rows where the nut input was weighed count for the recovery rate
    prisma.kernelRecord.aggregate({
      where: { ...where, nutInputKg: { not: null } },
      _sum: { nutInputKg: true, kernelKg: true },
    }),
  ]);
  const nutKg = toNum(measured._sum.nutInputKg);

  return {
    meta: { page, limit, total },
    data: {
      items,
      totals: {
        kernelKg: toNum(sum._sum.kernelKg),
        shellKg: toNum(sum._sum.shellKg),
        nutInputKg: nutKg,
        kernelRecoveryPct: pct(nutKg ? toNum(measured._sum.kernelKg) : null, nutKg),
        crackedKg: toNum(sum._sum.crackedKg),
        kernelOilL: toNum(sum._sum.kernelOilL),
        bagsPacked: sum._sum.bagsPacked || 0,
      },
    },
  };
};

// ===============================
// UPDATE
// ===============================

const updateKernelRecord = async (id: string, payload: any, actor: MillActor) => {
  return prisma.$transaction(async (tx) => {
    const old = await tx.kernelRecord.findUnique({ where: { id } });
    if (!old) throw new ApiError(httpStatus.NOT_FOUND, "Kernel record not found");

    const data: Prisma.KernelRecordUncheckedUpdateInput = {};
    if (payload.kernelKg !== undefined) data.kernelKg = positiveNumber(payload.kernelKg, "kernelKg", true);
    if (payload.nutInputKg !== undefined) data.nutInputKg = optionalNumber(payload.nutInputKg, "nutInputKg");
    if (payload.shellKg !== undefined) data.shellKg = optionalNumber(payload.shellKg, "shellKg");
    if (payload.crackedKg !== undefined) data.crackedKg = optionalNumber(payload.crackedKg, "crackedKg");
    if (payload.kernelOilL !== undefined) data.kernelOilL = optionalNumber(payload.kernelOilL, "kernelOilL");
    if (payload.bagsPacked !== undefined) data.bagsPacked = optionalInt(payload.bagsPacked, "bagsPacked");
    if (payload.notes !== undefined) data.notes = cleanText(payload.notes, 1000);

    const updated = await tx.kernelRecord.update({ where: { id }, data });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "UPDATE",
        entity: "KernelRecord",
        entityId: id,
        oldData: {
          kernelKg: toNum(old.kernelKg),
          crackedKg: toNum(old.crackedKg),
          kernelOilL: toNum(old.kernelOilL),
          bagsPacked: old.bagsPacked,
        },
        newData: data as Prisma.InputJsonValue,
      },
    });

    return updated;
  });
};

export const KernelServices = {
  createKernelRecord,
  getKernelRecords,
  updateKernelRecord,
};
