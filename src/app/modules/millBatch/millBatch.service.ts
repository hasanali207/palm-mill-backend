import {
  IntakeStatus,
  MillBatchStatus,
  MillUnit,
  OutputType,
  Prisma,
  ProcessStage,
  StageLine,
} from "@prisma/client";
import httpStatus from "http-status";
import {
  clientId,
  getMillSettings,
  isMillAdmin,
  MillActor,
  millDayRange,
  nextMillNumber,
  optionalInt,
  optionalNumber,
  parseDateOr,
  pct,
  positiveNumber,
  requireReason,
  round,
  toNum,
} from "../../../helpers/millHelpers";
import { paginationHelper } from "../../../helpers/paginationHelper";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import { IPaginationOptions } from "../../interfaces/pagination";
import type { ReadingField } from "../millConfig/millConfig.service";
import { cleanText } from "../../../helpers/millText";

/* ==========================================================================
   PRODUCTION BATCHES — stages come from ProcessStage (set by the mill).
   OER = measured CPO kg ÷ FFB kg × 100 (only when CPO was weighed)
   Mass balance variance = input − (CPO + recorded outputs incl. WIP)
   ========================================================================== */

const SORTABLE_FIELDS = ["startedAt", "createdAt", "batchNumber", "inputKg"];

const STAGE_SELECT = { id: true, code: true, nameEn: true, nameFr: true, line: true, sortOrder: true } as const;

const asUnit = (value: unknown, fallback: MillUnit): MillUnit => {
  if (value === undefined || value === null || value === "") return fallback;
  const u = String(value).toUpperCase();
  if (!(u in MillUnit)) throw new ApiError(httpStatus.BAD_REQUEST, "Invalid unit");
  return u as MillUnit;
};

const intakeStatusFor = (remaining: number, total: number) =>
  remaining <= 0
    ? IntakeStatus.USED
    : remaining < total
      ? IntakeStatus.PARTLY_USED
      : IntakeStatus.STORED;

const findStage = async (tx: Prisma.TransactionClient, data: any) => {
  const stage = data.stageId
    ? await tx.processStage.findUnique({ where: { id: String(data.stageId) } })
    : data.stageCode || data.stage
      ? await tx.processStage.findUnique({ where: { code: String(data.stageCode || data.stage).toUpperCase() } })
      : null;
  if (!stage) throw new ApiError(httpStatus.BAD_REQUEST, "stageId is required (see /mill-config/stages)");
  if (!stage.isActive) throw new ApiError(httpStatus.BAD_REQUEST, `Stage ${stage.nameEn} is switched off`);
  return stage;
};

/** keeps only the stage's own reading keys; flags values outside min/max (never blocks) */
const checkReadings = (stage: ProcessStage, raw: unknown) => {
  const fields = (Array.isArray(stage.readingFields) ? stage.readingFields : []) as unknown as ReadingField[];
  if (!raw || typeof raw !== "object" || !fields.length) return { readings: null, outOfRange: null };
  const input = raw as Record<string, unknown>;
  const readings: Record<string, string | number> = {};
  const outOfRange: string[] = [];
  for (const f of fields) {
    const v = input[f.key];
    if (v === undefined || v === null || v === "") continue;
    if (f.type === "text") {
      readings[f.key] = String(v).slice(0, 200);
      continue;
    }
    const n = Number(v);
    if (!Number.isFinite(n)) throw new ApiError(httpStatus.BAD_REQUEST, `${f.labelEn} must be a number`);
    readings[f.key] = n;
    if ((f.min !== null && f.min !== undefined && n < f.min) || (f.max !== null && f.max !== undefined && n > f.max)) {
      outOfRange.push(f.key);
    }
  }
  return {
    readings: Object.keys(readings).length ? readings : null,
    outOfRange: outOfRange.length ? outOfRange : null,
  };
};

// ===============================
// CREATE — take accepted fruit out of storage and start a batch
// body: { id?, startedAt?, shift?, notes?, intakes: [{ intakeId, quantityKg? }] }
// ===============================

const createBatch = async (data: any, actor: MillActor) => {
  const id = clientId(data.id);

  if (id) {
    const existing = await prisma.millBatch.findUnique({ where: { id } });
    if (existing) return existing;
  }

  const lines: { intakeId: string; quantityKg?: number }[] = Array.isArray(data.intakes)
    ? data.intakes
    : [];
  if (!lines.length) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Choose at least one accepted delivery (intakes)");
  }
  const ids = lines.map((l) => String(l.intakeId));
  if (new Set(ids).size !== ids.length) {
    throw new ApiError(httpStatus.BAD_REQUEST, "The same ticket is listed twice");
  }

  const startedAt = parseDateOr(data.startedAt, new Date(), "startedAt");

  return prisma.$transaction(async (tx) => {
    const intakes = await tx.palmIntake.findMany({ where: { id: { in: ids } } });
    const byId = new Map(intakes.map((i) => [i.id, i]));

    let inputKg = 0;
    const links: { intakeId: string; quantityKg: number }[] = [];

    for (const line of lines) {
      const intake = byId.get(String(line.intakeId));
      if (!intake) throw new ApiError(httpStatus.NOT_FOUND, `Ticket ${line.intakeId} not found`);

      const left = toNum(intake.remainingKg);
      const take =
        line.quantityKg === undefined || line.quantityKg === null
          ? left
          : positiveNumber(line.quantityKg, "quantityKg");

      if (take <= 0 || take > left + 1e-6) {
        throw new ApiError(httpStatus.CONFLICT, `${intake.intakeNumber} has only ${left} kg left`);
      }

      const changed = await tx.palmIntake.updateMany({
        where: { id: intake.id, remainingKg: { gte: take } },
        data: {
          remainingKg: { decrement: take },
          status: intakeStatusFor(left - take, toNum(intake.acceptedKg)),
        },
      });
      if (changed.count !== 1) {
        throw new ApiError(httpStatus.CONFLICT, `${intake.intakeNumber} was changed, try again`);
      }

      inputKg += take;
      links.push({ intakeId: intake.id, quantityKg: take });
    }

    const batch = await tx.millBatch.create({
      data: {
        ...(id ? { id } : {}),
        batchNumber: await nextMillNumber(tx, "batch", "MB"),
        startedAt,
        shift: cleanText(data.shift, 20),
        inputKg: round(inputKg),
        notes: cleanText(data.notes, 1000),
        managerId: actor.id,
        intakes: { create: links },
      },
      include: { intakes: true },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "CREATE",
        entity: "MillBatch",
        entityId: batch.id,
        newData: { batchNumber: batch.batchNumber, inputKg, tickets: links.length },
      },
    });

    return batch;
  });
};

// ===============================
// GET ALL — batch board
// ===============================

const getBatches = async (
  params: { status?: string; stageId?: string; date?: string; searchTerm?: string; shift?: string },
  options: IPaginationOptions,
) => {
  const { limit, page, skip, sortBy, sortOrder } =
    paginationHelper.calculatePagination(options);

  if (params.status && !(params.status in MillBatchStatus)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid status");
  }

  const range = params.date ? millDayRange(params.date) : null;

  const where: Prisma.MillBatchWhereInput = {
    ...(params.status && { status: params.status as MillBatchStatus }),
    ...(params.stageId && { currentStageId: params.stageId }),
    ...(params.shift && { shift: params.shift }),
    ...(params.searchTerm && {
      batchNumber: { contains: params.searchTerm, mode: "insensitive" },
    }),
    ...(range && {
      OR: [
        { startedAt: { gte: range.start, lte: range.end } },
        { stages: { some: { startedAt: { gte: range.start, lte: range.end } } } },
      ],
    }),
  };

  const orderBy =
    sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
      ? { [sortBy]: sortOrder }
      : { startedAt: "desc" as const };

  const [data, total, mainStages] = await Promise.all([
    prisma.millBatch.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: {
        manager: { select: { id: true, name: true } },
        currentStage: { select: STAGE_SELECT },
        _count: { select: { stages: true, intakes: true } },
      },
    }),
    prisma.millBatch.count({ where }),
    prisma.processStage.findMany({
      where: { isActive: true, line: StageLine.MAIN },
      orderBy: { sortOrder: "asc" },
      select: { id: true },
    }),
  ]);

  return {
    meta: { page, limit, total },
    data: data.map((b) => ({
      ...b,
      stageIndex: b.currentStageId ? mainStages.findIndex((s) => s.id === b.currentStageId) : -1,
      stageCount: mainStages.length,
    })),
  };
};

// ===============================
// GET BY ID — timeline per configured stage, missing stages, mass balance
// ===============================

const getBatchById = async (id: string) => {
  const [batch, stages, settings] = await Promise.all([
    prisma.millBatch.findUnique({
      where: { id },
      include: {
        manager: { select: { id: true, name: true } },
        approvedBy: { select: { id: true, name: true } },
        currentStage: { select: STAGE_SELECT },
        intakes: {
          include: {
            intake: {
              include: {
                farmer: { select: { id: true, name: true, farmerNumber: true } },
                storageArea: { select: { id: true, code: true, name: true } },
                grade: { select: { code: true } },
              },
            },
          },
        },
        stages: {
          orderBy: { startedAt: "asc" },
          include: {
            recordedBy: { select: { id: true, name: true } },
            machine: { select: { id: true, code: true, name: true } },
          },
        },
        outputs: true,
        kernelRecords: { orderBy: { recordDate: "asc" } },
        machineEvents: {
          orderBy: { startedAt: "asc" },
          include: { machine: { select: { id: true, code: true, name: true } } },
        },
      },
    }),
    prisma.processStage.findMany({ orderBy: [{ line: "asc" }, { sortOrder: "asc" }] }),
    getMillSettings(),
  ]);
  if (!batch) throw new ApiError(httpStatus.NOT_FOUND, "Batch not found");

  const photos = await prisma.millPhoto.findMany({
    where: { entityType: "BATCH", entityId: id },
    orderBy: { takenAt: "asc" },
  });

  // active stages + any switched-off stage that already has records
  const usedIds = new Set(batch.stages.map((s) => s.stageId));
  const shown = stages.filter((s) => s.isActive || usedIds.has(s.id));

  const timeline = shown.map((stage) => ({
    stage,
    logs: batch.stages.filter((l) => l.stageId === stage.id),
    photos: photos.filter((p) => p.stageId === stage.id),
  }));

  const missingStages = shown
    .filter((s) => s.isActive && s.isRequired && s.line === StageLine.MAIN && !usedIds.has(s.id))
    .map((s) => ({ id: s.id, code: s.code, nameEn: s.nameEn, nameFr: s.nameFr }));

  const kernelWithNut = batch.kernelRecords.filter((k) => k.nutInputKg !== null);
  const nutKg = kernelWithNut.reduce((s, k) => s + toNum(k.nutInputKg), 0);
  const kernelKgMeasured = kernelWithNut.reduce((s, k) => s + toNum(k.kernelKg), 0);

  return {
    ...batch,
    timeline,
    otherPhotos: photos.filter((p) => !p.stageId),
    missingStages,
    outOfRangeCount: batch.stages.filter((l) => Array.isArray(l.outOfRange) && (l.outOfRange as unknown[]).length).length,
    yield: {
      inputKg: toNum(batch.inputKg),
      cpoKg: batch.cpoKg === null ? null : toNum(batch.cpoKg),
      oilLitres: batch.oilLitres === null ? null : toNum(batch.oilLitres),
      oerPercent: batch.oerPercent === null ? null : toNum(batch.oerPercent),
      kernelRecoveryPct: pct(nutKg ? kernelKgMeasured : null, nutKg),
      varianceKg: batch.varianceKg === null ? null : toNum(batch.varianceKg),
      variancePct: batch.variancePct === null ? null : toNum(batch.variancePct),
      tolerancePct: settings.massBalanceTolerancePct,
      // v1 name kept for old screens
      litresPer100Kg: batch.oilLitres && toNum(batch.inputKg) ? round((toNum(batch.oilLitres) / toNum(batch.inputKg)) * 100, 2) : null,
    },
  };
};

// ===============================
// ADD STAGE LOG
// body: { id?, stageId, machineId?, startedAt?, endedAt?, quantityIn?, quantityOut?,
//         unit?, readings?: { key: value }, notes? }
// ===============================

const addStage = async (batchId: string, data: any, actor: MillActor) => {
  const id = clientId(data.id);

  if (id) {
    const existing = await prisma.millStageLog.findUnique({ where: { id } });
    if (existing) return existing;
  }

  const startedAt = parseDateOr(data.startedAt, new Date(), "startedAt");
  const endedAt =
    data.endedAt !== undefined && data.endedAt !== null && data.endedAt !== ""
      ? parseDateOr(data.endedAt, new Date(), "endedAt")
      : null;
  if (endedAt && endedAt < startedAt) {
    throw new ApiError(httpStatus.BAD_REQUEST, "endedAt is before startedAt");
  }

  return prisma.$transaction(async (tx) => {
    const batch = await tx.millBatch.findUnique({
      where: { id: batchId },
      include: { currentStage: true },
    });
    if (!batch) throw new ApiError(httpStatus.NOT_FOUND, "Batch not found");
    if (batch.status !== MillBatchStatus.IN_PROGRESS) {
      throw new ApiError(httpStatus.CONFLICT, `Batch is ${batch.status.toLowerCase().replace("_", " ")}`);
    }

    const stage = await findStage(tx, data);
    const { readings, outOfRange } = checkReadings(stage, data.readings);

    if (data.machineId && !(await tx.machine.findUnique({ where: { id: String(data.machineId) } }))) {
      throw new ApiError(httpStatus.NOT_FOUND, "Machine not found");
    }

    const log = await tx.millStageLog.create({
      data: {
        ...(id ? { id } : {}),
        batchId,
        stageId: stage.id,
        machineId: data.machineId ? String(data.machineId) : null,
        startedAt,
        endedAt,
        quantityIn: optionalNumber(data.quantityIn, "quantityIn"),
        quantityOut: optionalNumber(data.quantityOut, "quantityOut"),
        unit: asUnit(data.unit, stage.defaultUnit),
        readings: readings ?? Prisma.JsonNull,
        outOfRange: outOfRange ?? Prisma.JsonNull,
        notes: cleanText(data.notes, 1000),
        recordedById: actor.id,
      },
    });

    // the batch moves forward on the main oil line, never backward
    if (
      stage.line === StageLine.MAIN &&
      (!batch.currentStage || stage.sortOrder > batch.currentStage.sortOrder)
    ) {
      await tx.millBatch.update({ where: { id: batchId }, data: { currentStageId: stage.id } });
    }

    return { ...log, outOfRange };
  });
};

// ===============================
// UPDATE STAGE LOG — close it, fix a value (old values go to the audit log)
// ===============================

const updateStage = async (batchId: string, stageLogId: string, data: any, actor: MillActor) => {
  return prisma.$transaction(async (tx) => {
    const old = await tx.millStageLog.findUnique({ where: { id: stageLogId }, include: { stage: true } });
    if (!old || old.batchId !== batchId) {
      throw new ApiError(httpStatus.NOT_FOUND, "Stage record not found");
    }

    const batch = await tx.millBatch.findUnique({ where: { id: batchId } });
    const changesValues = ["quantityIn", "quantityOut", "readings", "unit"].some((k) => data[k] !== undefined);
    if (batch && batch.status !== MillBatchStatus.IN_PROGRESS && changesValues && !isMillAdmin(actor.role)) {
      throw new ApiError(httpStatus.FORBIDDEN, "Batch is closed — only owner/admin can correct it");
    }
    const reason =
      batch && batch.status !== MillBatchStatus.IN_PROGRESS && changesValues
        ? requireReason(data.reason, "correcting a closed batch")
        : cleanText(data.reason, 500);

    const update: Prisma.MillStageLogUpdateInput = {};
    if (data.endedAt !== undefined) {
      update.endedAt = data.endedAt ? parseDateOr(data.endedAt, new Date(), "endedAt") : null;
      if (update.endedAt && (update.endedAt as Date) < old.startedAt) {
        throw new ApiError(httpStatus.BAD_REQUEST, "endedAt is before startedAt");
      }
    }
    if (data.quantityIn !== undefined) update.quantityIn = optionalNumber(data.quantityIn, "quantityIn");
    if (data.quantityOut !== undefined) update.quantityOut = optionalNumber(data.quantityOut, "quantityOut");
    if (data.unit !== undefined) update.unit = asUnit(data.unit, old.unit);
    if (data.readings !== undefined) {
      const r = checkReadings(old.stage, data.readings);
      update.readings = r.readings ?? Prisma.JsonNull;
      update.outOfRange = r.outOfRange ?? Prisma.JsonNull;
    }
    if (data.notes !== undefined) update.notes = cleanText(data.notes, 1000);

    const updated = await tx.millStageLog.update({ where: { id: stageLogId }, data: update });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "UPDATE",
        entity: "MillStageLog",
        entityId: stageLogId,
        oldData: {
          endedAt: old.endedAt,
          quantityIn: old.quantityIn === null ? null : toNum(old.quantityIn),
          quantityOut: old.quantityOut === null ? null : toNum(old.quantityOut),
          readings: old.readings,
        } as Prisma.InputJsonValue,
        newData: update as Prisma.InputJsonValue,
        reason,
      },
    });

    return updated;
  });
};

// ===============================
// COMPLETE — record measured outputs and close
// body: { cpoKg?, oilLitres?, packagedUnits?, packageSizeL?, completedAt?,
//         outputs?: [{ type: KERNEL|SHELL|FIBER|EFB|SLUDGE|WATER|WASTE|WIP|OTHER, quantityKg, note? }],
//         varianceReason?, missingStagesReason?, notes? }
// Over tolerance or missing stages → reason required; non-admin → AWAITING_APPROVAL
// ===============================

const completeBatch = async (batchId: string, data: any, actor: MillActor) => {
  const cpoKg = optionalNumber(data.cpoKg, "cpoKg");
  const oilLitres = optionalNumber(data.oilLitres, "oilLitres");
  if (cpoKg === null && oilLitres === null) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Write the measured oil: cpoKg (weighed) and/or oilLitres");
  }
  const completedAt = parseDateOr(data.completedAt, new Date(), "completedAt");

  const rawOutputs: any[] = Array.isArray(data.outputs) ? data.outputs : [];
  const outputs = rawOutputs
    .filter((o) => o && o.quantityKg !== undefined && o.quantityKg !== null && o.quantityKg !== "")
    .map((o) => {
      const type = String(o.type || "").toUpperCase();
      if (!(type in OutputType) || type === OutputType.CPO) {
        throw new ApiError(httpStatus.BAD_REQUEST, `Output type ${o.type} is not allowed here (CPO goes in cpoKg)`);
      }
      return {
        type: type as OutputType,
        quantityKg: positiveNumber(o.quantityKg, `${type} kg`, true),
        note: cleanText(o.note, 200),
      };
    });

  const settings = await getMillSettings();

  return prisma.$transaction(async (tx) => {
    const batch = await tx.millBatch.findUnique({ where: { id: batchId }, include: { stages: true } });
    if (!batch) throw new ApiError(httpStatus.NOT_FOUND, "Batch not found");

    // offline replay of the same "complete" → just return it
    if (batch.status === MillBatchStatus.COMPLETED || batch.status === MillBatchStatus.AWAITING_APPROVAL) return batch;
    if (batch.status === MillBatchStatus.CANCELLED) {
      throw new ApiError(httpStatus.CONFLICT, "Batch was cancelled");
    }

    const input = toNum(batch.inputKg);

    // missing required stages on the main line
    const required = await tx.processStage.findMany({
      where: { isActive: true, isRequired: true, line: StageLine.MAIN },
    });
    const done = new Set(batch.stages.map((s) => s.stageId));
    const missing = required.filter((s) => !done.has(s.id));
    const missingStagesReason = cleanText(data.missingStagesReason, 500);
    if (missing.length && !missingStagesReason) {
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        `Stages not recorded: ${missing.map((m) => m.nameEn).join(", ")}. Record them or give missingStagesReason.`,
      );
    }

    // mass balance (only with weighed CPO — nothing is guessed)
    let outputKg: number | null = null;
    let varianceKg: number | null = null;
    let variancePct: number | null = null;
    if (cpoKg !== null) {
      outputKg = round(cpoKg + outputs.reduce((s, o) => s + o.quantityKg, 0));
      varianceKg = round(input - outputKg);
      variancePct = input ? round((varianceKg / input) * 100, 3) : null;
    }

    const tol = settings.massBalanceTolerancePct;
    const overTolerance = tol !== null && variancePct !== null && Math.abs(variancePct) > tol;
    const varianceReason = cleanText(data.varianceReason, 500);
    if (overTolerance && !varianceReason) {
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        `Mass balance variance ${variancePct}% is above the ${tol}% tolerance. Give varianceReason.`,
      );
    }

    const needsApproval = (overTolerance || missing.length > 0) && !isMillAdmin(actor.role);

    // replace outputs (a re-opened batch may be completed again)
    await tx.batchOutput.deleteMany({ where: { batchId } });
    if (outputs.length) {
      await tx.batchOutput.createMany({ data: outputs.map((o) => ({ ...o, batchId })) });
    }

    const updated = await tx.millBatch.update({
      where: { id: batchId },
      data: {
        status: needsApproval ? MillBatchStatus.AWAITING_APPROVAL : MillBatchStatus.COMPLETED,
        completedAt,
        cpoKg,
        oilLitres,
        oerPercent: cpoKg !== null && input ? round((cpoKg / input) * 100, 3) : null,
        outputKg,
        varianceKg,
        variancePct,
        varianceReason,
        missingStagesReason: missing.length ? missingStagesReason : null,
        packagedUnits: optionalInt(data.packagedUnits, "packagedUnits"),
        packageSizeL: optionalNumber(data.packageSizeL, "packageSizeL"),
        ...(!needsApproval && { approvedById: actor.id, approvedAt: new Date() }),
        ...(data.notes !== undefined && { notes: cleanText(data.notes, 1000) }),
      },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "COMPLETE",
        entity: "MillBatch",
        entityId: batchId,
        newData: {
          cpoKg,
          oilLitres,
          oerPercent: updated.oerPercent === null ? null : toNum(updated.oerPercent),
          varianceKg,
          variancePct,
          outputs,
          missing: missing.map((m) => m.code),
          status: updated.status,
        } as Prisma.InputJsonValue,
        reason: varianceReason || missingStagesReason,
      },
    });

    return updated;
  });
};

// ===============================
// APPROVE — owner/admin accepts the variance / missing stages
// ===============================

const approveBatch = async (batchId: string, note: unknown, actor: MillActor) =>
  prisma.$transaction(async (tx) => {
    const batch = await tx.millBatch.findUnique({ where: { id: batchId } });
    if (!batch) throw new ApiError(httpStatus.NOT_FOUND, "Batch not found");
    if (batch.status === MillBatchStatus.COMPLETED) return batch;
    if (batch.status !== MillBatchStatus.AWAITING_APPROVAL) {
      throw new ApiError(httpStatus.CONFLICT, "Only a batch waiting for approval can be approved");
    }
    const updated = await tx.millBatch.update({
      where: { id: batchId },
      data: { status: MillBatchStatus.COMPLETED, approvedById: actor.id, approvedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "APPROVE",
        entity: "MillBatch",
        entityId: batchId,
        oldData: { status: batch.status },
        newData: { status: updated.status },
        reason: cleanText(note, 500),
      },
    });
    return updated;
  });

// ===============================
// REOPEN — owner/admin sends a closed batch back for more records
// (results stay in the audit log)
// ===============================

const reopenBatch = async (batchId: string, reason: unknown, actor: MillActor) => {
  const why = requireReason(reason, "re-opening a batch");
  return prisma.$transaction(async (tx) => {
    const batch = await tx.millBatch.findUnique({ where: { id: batchId }, include: { outputs: true } });
    if (!batch) throw new ApiError(httpStatus.NOT_FOUND, "Batch not found");
    if (batch.status !== MillBatchStatus.COMPLETED && batch.status !== MillBatchStatus.AWAITING_APPROVAL) {
      throw new ApiError(httpStatus.CONFLICT, "Only a closed batch can be re-opened");
    }
    const updated = await tx.millBatch.update({
      where: { id: batchId },
      data: { status: MillBatchStatus.IN_PROGRESS, approvedById: null, approvedAt: null, completedAt: null },
    });
    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "REOPEN",
        entity: "MillBatch",
        entityId: batchId,
        oldData: {
          status: batch.status,
          cpoKg: batch.cpoKg === null ? null : toNum(batch.cpoKg),
          oilLitres: batch.oilLitres === null ? null : toNum(batch.oilLitres),
          varianceKg: batch.varianceKg === null ? null : toNum(batch.varianceKg),
          outputs: batch.outputs.map((o) => ({ type: o.type, quantityKg: toNum(o.quantityKg) })),
        },
        newData: { status: MillBatchStatus.IN_PROGRESS },
        reason: why,
      },
    });
    return updated;
  });
};

// ===============================
// CANCEL — owner/admin; fruit goes back to storage
// ===============================

const cancelBatch = async (batchId: string, reason: unknown, actor: MillActor) => {
  const why = requireReason(reason, "cancelling a batch");

  return prisma.$transaction(async (tx) => {
    const batch = await tx.millBatch.findUnique({
      where: { id: batchId },
      include: { intakes: { include: { intake: true } } },
    });
    if (!batch) throw new ApiError(httpStatus.NOT_FOUND, "Batch not found");
    if (batch.status !== MillBatchStatus.IN_PROGRESS) {
      throw new ApiError(httpStatus.CONFLICT, "Only a running batch can be cancelled");
    }

    for (const link of batch.intakes) {
      const back = toNum(link.quantityKg);
      const left = toNum(link.intake.remainingKg) + back;
      await tx.palmIntake.update({
        where: { id: link.intakeId },
        data: {
          remainingKg: { increment: back },
          status: intakeStatusFor(left, toNum(link.intake.acceptedKg)),
        },
      });
    }

    const updated = await tx.millBatch.update({
      where: { id: batchId },
      data: { status: MillBatchStatus.CANCELLED },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "CANCEL",
        entity: "MillBatch",
        entityId: batchId,
        reason: why,
        oldData: { inputKg: toNum(batch.inputKg) },
      },
    });

    return updated;
  });
};

export const MillBatchServices = {
  createBatch,
  getBatches,
  getBatchById,
  addStage,
  updateStage,
  completeBatch,
  approveBatch,
  reopenBatch,
  cancelBatch,
};
