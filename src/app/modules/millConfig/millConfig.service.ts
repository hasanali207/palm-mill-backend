import { MillUnit, Prisma, StageLine } from "@prisma/client";
import httpStatus from "http-status";
import {
  getMillSettings,
  MillActor,
  positiveNumber,
  toNum,
} from "../../../helpers/millHelpers";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import { cleanText } from "../../../helpers/millText";

/* ==========================================================================
   Everything the owner configures: settings, fruit grades, prices, stages.
   Nothing is hard-coded — the mill sets these with its equipment supplier.
   ========================================================================== */

const audit = (
  tx: Prisma.TransactionClient,
  actor: MillActor,
  action: string,
  entity: string,
  entityId: string,
  oldData?: unknown,
  newData?: unknown,
  reason?: string | null,
) =>
  tx.auditLog.create({
    data: {
      userId: actor.id,
      action,
      entity,
      entityId,
      ...(oldData !== undefined && { oldData: oldData as Prisma.InputJsonValue }),
      ...(newData !== undefined && { newData: newData as Prisma.InputJsonValue }),
      ...(reason && { reason }),
    },
  });

// ===============================
// SETTINGS
// ===============================

const SETTING_RULES: Record<string, (v: unknown) => Prisma.InputJsonValue> = {
  currency: (v) => {
    const c = String(v || "").toUpperCase();
    if (!/^[A-Z]{3}$/.test(c)) throw new ApiError(httpStatus.BAD_REQUEST, "currency must be a 3-letter code (XAF)");
    return c;
  },
  massBalanceTolerancePct: (v) => {
    if (v === null || v === "") return null as unknown as Prisma.InputJsonValue;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 100)
      throw new ApiError(httpStatus.BAD_REQUEST, "massBalanceTolerancePct must be 0–100 (or empty)");
    return n;
  },
  maxGrossKg: (v) => positiveNumber(v, "maxGrossKg"),
  deductionNeedsApproval: (v) => Boolean(v),
};

const getSettings = () => getMillSettings();

const updateSettings = async (payload: Record<string, unknown>, actor: MillActor) => {
  const entries = Object.entries(payload).filter(([k]) => k in SETTING_RULES);
  if (!entries.length) {
    throw new ApiError(httpStatus.BAD_REQUEST, `Allowed: ${Object.keys(SETTING_RULES).join(", ")}`);
  }

  const before = await getMillSettings();

  await prisma.$transaction(async (tx) => {
    for (const [key, raw] of entries) {
      const value = SETTING_RULES[key](raw);
      await tx.millSetting.upsert({
        where: { key },
        update: { value: value ?? Prisma.JsonNull, updatedById: actor.id },
        create: { key, value: value ?? Prisma.JsonNull, updatedById: actor.id },
      });
    }
    await audit(
      tx,
      actor,
      "UPDATE",
      "MillSetting",
      "settings",
      Object.fromEntries(entries.map(([k]) => [k, (before as any)[k] ?? null])),
      Object.fromEntries(entries),
    );
  });

  return getMillSettings();
};

// ===============================
// FFB GRADES
// ===============================

const getGrades = (includeInactive = false) =>
  prisma.ffbGrade.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
  });

const createGrade = async (data: any, actor: MillActor) => {
  const code = cleanText(data.code, 20)?.toUpperCase();
  const nameEn = cleanText(data.nameEn, 80);
  const nameFr = cleanText(data.nameFr, 80) || nameEn;
  if (!code || !nameEn) throw new ApiError(httpStatus.BAD_REQUEST, "code and nameEn are required");
  if (await prisma.ffbGrade.findUnique({ where: { code } })) {
    throw new ApiError(httpStatus.CONFLICT, `Grade ${code} already exists`);
  }

  return prisma.$transaction(async (tx) => {
    const g = await tx.ffbGrade.create({
      data: { code, nameEn, nameFr: nameFr!, sortOrder: Number(data.sortOrder) || 0 },
    });
    await audit(tx, actor, "CREATE", "FfbGrade", g.id, undefined, { code, nameEn, nameFr });
    return g;
  });
};

const updateGrade = async (id: string, data: any, actor: MillActor) =>
  prisma.$transaction(async (tx) => {
    const old = await tx.ffbGrade.findUnique({ where: { id } });
    if (!old) throw new ApiError(httpStatus.NOT_FOUND, "Grade not found");
    const upd: Prisma.FfbGradeUpdateInput = {};
    if (data.nameEn !== undefined) upd.nameEn = cleanText(data.nameEn, 80) || old.nameEn;
    if (data.nameFr !== undefined) upd.nameFr = cleanText(data.nameFr, 80) || old.nameFr;
    if (data.sortOrder !== undefined) upd.sortOrder = Number(data.sortOrder) || 0;
    if (data.isActive !== undefined) upd.isActive = Boolean(data.isActive);
    const g = await tx.ffbGrade.update({ where: { id }, data: upd });
    await audit(tx, actor, "UPDATE", "FfbGrade", id, old, upd);
    return g;
  });

// ===============================
// PRICES (FCFA per kg, from a date)
// A new rule for the same grade closes the previous one the day it starts,
// so old tickets keep the price they were made with.
// ===============================

const getPrices = async (params: { gradeId?: string; includeEnded?: boolean }) => {
  const now = new Date();
  const rules = await prisma.priceRule.findMany({
    where: {
      isActive: true,
      ...(params.gradeId && { gradeId: params.gradeId }),
      ...(!params.includeEnded && { OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] }),
    },
    orderBy: [{ effectiveFrom: "desc" }],
    include: {
      grade: { select: { id: true, code: true, nameEn: true, nameFr: true } },
      createdBy: { select: { id: true, name: true } },
    },
  });
  return rules.map((r) => ({
    ...r,
    inForce: r.effectiveFrom <= now && (!r.effectiveTo || r.effectiveTo > now),
  }));
};

const createPrice = async (data: any, actor: MillActor) => {
  const pricePerKg = positiveNumber(data.pricePerKg, "pricePerKg");
  const gradeId = data.gradeId ? String(data.gradeId) : null;
  // future dates allowed for prices (start next week)
  const effectiveFrom = data.effectiveFrom ? new Date(String(data.effectiveFrom)) : new Date();
  if (Number.isNaN(effectiveFrom.getTime())) throw new ApiError(httpStatus.BAD_REQUEST, "Invalid effectiveFrom");

  return prisma.$transaction(async (tx) => {
    if (gradeId && !(await tx.ffbGrade.findUnique({ where: { id: gradeId } }))) {
      throw new ApiError(httpStatus.NOT_FOUND, "Grade not found");
    }

    // close the rule that is open for the same grade
    const open = await tx.priceRule.findMany({
      where: {
        isActive: true,
        gradeId,
        effectiveFrom: { lt: effectiveFrom },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: effectiveFrom } }],
      },
    });
    for (const o of open) {
      await tx.priceRule.update({ where: { id: o.id }, data: { effectiveTo: effectiveFrom } });
    }

    const rule = await tx.priceRule.create({
      data: {
        gradeId,
        pricePerKg,
        effectiveFrom,
        note: cleanText(data.note, 300),
        createdById: actor.id,
      },
    });
    await audit(tx, actor, "CREATE", "PriceRule", rule.id, open.length ? open.map((o) => ({ id: o.id, pricePerKg: toNum(o.pricePerKg) })) : undefined, {
      gradeId,
      pricePerKg,
      effectiveFrom,
    });
    return rule;
  });
};

/** stop a price (wrong entry). Tickets already made keep their copied price. */
const endPrice = async (id: string, reason: unknown, actor: MillActor) => {
  const why = cleanText(reason, 300);
  if (!why) throw new ApiError(httpStatus.BAD_REQUEST, "reason is required");
  return prisma.$transaction(async (tx) => {
    const old = await tx.priceRule.findUnique({ where: { id } });
    if (!old) throw new ApiError(httpStatus.NOT_FOUND, "Price not found");
    const now = new Date();
    const r = await tx.priceRule.update({
      where: { id },
      data: old.effectiveFrom > now ? { isActive: false } : { effectiveTo: now },
    });
    await audit(tx, actor, "END", "PriceRule", id, { pricePerKg: toNum(old.pricePerKg), effectiveTo: old.effectiveTo }, { effectiveTo: r.effectiveTo, isActive: r.isActive }, why);
    return r;
  });
};

// ===============================
// PROCESS STAGES
// ===============================

type ReadingField = {
  key: string;
  labelEn: string;
  labelFr: string;
  unit?: string;
  type: "number" | "text";
  min?: number | null;
  max?: number | null;
};

const cleanReadingFields = (value: unknown): ReadingField[] => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ApiError(httpStatus.BAD_REQUEST, "readingFields must be a list");
  const seen = new Set<string>();
  return value.slice(0, 20).map((f: any) => {
    const key = String(f?.key || "").trim();
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(key)) {
      throw new ApiError(httpStatus.BAD_REQUEST, `Reading key "${key}" — letters/numbers only`);
    }
    if (seen.has(key)) throw new ApiError(httpStatus.BAD_REQUEST, `Reading key "${key}" twice`);
    seen.add(key);
    const num = (v: unknown) => (v === undefined || v === null || v === "" ? null : Number(v));
    const min = num(f.min);
    const max = num(f.max);
    if ((min !== null && !Number.isFinite(min)) || (max !== null && !Number.isFinite(max)) || (min !== null && max !== null && min > max)) {
      throw new ApiError(httpStatus.BAD_REQUEST, `Reading "${key}": wrong min/max`);
    }
    return {
      key,
      labelEn: cleanText(f.labelEn, 60) || key,
      labelFr: cleanText(f.labelFr, 60) || cleanText(f.labelEn, 60) || key,
      unit: cleanText(f.unit, 15) || undefined,
      type: f.type === "text" ? "text" : "number",
      min,
      max,
    };
  });
};

const asLine = (v: unknown) => (String(v || "").toUpperCase() === "KERNEL" ? StageLine.KERNEL : StageLine.MAIN);

const asUnit = (v: unknown, fallback: MillUnit) => {
  const u = String(v || "").toUpperCase();
  return u in MillUnit ? (u as MillUnit) : fallback;
};

const getStages = (includeInactive = false) =>
  prisma.processStage.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: [{ line: "asc" }, { sortOrder: "asc" }],
  });

const createStage = async (data: any, actor: MillActor) => {
  const code = cleanText(data.code, 40)?.toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  const nameEn = cleanText(data.nameEn, 80);
  if (!code || !nameEn) throw new ApiError(httpStatus.BAD_REQUEST, "code and nameEn are required");
  if (await prisma.processStage.findUnique({ where: { code } })) {
    throw new ApiError(httpStatus.CONFLICT, `Stage ${code} already exists`);
  }

  const readingFields = cleanReadingFields(data.readingFields);

  return prisma.$transaction(async (tx) => {
    const last = await tx.processStage.findFirst({ where: { line: asLine(data.line) }, orderBy: { sortOrder: "desc" } });
    const s = await tx.processStage.create({
      data: {
        code,
        nameEn,
        nameFr: cleanText(data.nameFr, 80) || nameEn,
        line: asLine(data.line),
        sortOrder: data.sortOrder !== undefined ? Number(data.sortOrder) || 0 : (last?.sortOrder || 0) + 10,
        defaultUnit: asUnit(data.defaultUnit, MillUnit.KG),
        isRequired: data.isRequired === undefined ? true : Boolean(data.isRequired),
        readingFields: readingFields as unknown as Prisma.InputJsonValue,
      },
    });
    await audit(tx, actor, "CREATE", "ProcessStage", s.id, undefined, { code, nameEn });
    return s;
  });
};

const updateStage = async (id: string, data: any, actor: MillActor) =>
  prisma.$transaction(async (tx) => {
    const old = await tx.processStage.findUnique({ where: { id } });
    if (!old) throw new ApiError(httpStatus.NOT_FOUND, "Stage not found");
    const upd: Prisma.ProcessStageUpdateInput = {};
    if (data.nameEn !== undefined) upd.nameEn = cleanText(data.nameEn, 80) || old.nameEn;
    if (data.nameFr !== undefined) upd.nameFr = cleanText(data.nameFr, 80) || old.nameFr;
    if (data.line !== undefined) upd.line = asLine(data.line);
    if (data.sortOrder !== undefined) upd.sortOrder = Number(data.sortOrder) || 0;
    if (data.defaultUnit !== undefined) upd.defaultUnit = asUnit(data.defaultUnit, old.defaultUnit);
    if (data.isRequired !== undefined) upd.isRequired = Boolean(data.isRequired);
    if (data.isActive !== undefined) upd.isActive = Boolean(data.isActive);
    if (data.readingFields !== undefined)
      upd.readingFields = cleanReadingFields(data.readingFields) as unknown as Prisma.InputJsonValue;
    const s = await tx.processStage.update({ where: { id }, data: upd });
    await audit(tx, actor, "UPDATE", "ProcessStage", id, { nameEn: old.nameEn, sortOrder: old.sortOrder, isActive: old.isActive, readingFields: old.readingFields }, upd);
    return s;
  });

/** body: { ids: [stageId, …] } in the new order (one line at a time) */
const reorderStages = async (ids: unknown, actor: MillActor) => {
  if (!Array.isArray(ids) || !ids.length) throw new ApiError(httpStatus.BAD_REQUEST, "ids must be a list");
  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < ids.length; i++) {
      await tx.processStage.update({ where: { id: String(ids[i]) }, data: { sortOrder: (i + 1) * 10 } });
    }
    await audit(tx, actor, "REORDER", "ProcessStage", "stages", undefined, { ids });
  });
  return getStages(true);
};

export const MillConfigServices = {
  getSettings,
  updateSettings,
  getGrades,
  createGrade,
  updateGrade,
  getPrices,
  createPrice,
  endPrice,
  getStages,
  createStage,
  updateStage,
  reorderStages,
};

export type { ReadingField };
