"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillBatchServices = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const millText_1 = require("../../../helpers/millText");
/* ==========================================================================
   PRODUCTION BATCHES — stages come from ProcessStage (set by the mill).
   OER = measured CPO kg ÷ FFB kg × 100 (only when CPO was weighed)
   Mass balance variance = input − (CPO + recorded outputs incl. WIP)
   ========================================================================== */
const SORTABLE_FIELDS = ["startedAt", "createdAt", "batchNumber", "inputKg"];
const STAGE_SELECT = { id: true, code: true, nameEn: true, nameFr: true, line: true, sortOrder: true };
const asUnit = (value, fallback) => {
    if (value === undefined || value === null || value === "")
        return fallback;
    const u = String(value).toUpperCase();
    if (!(u in client_1.MillUnit))
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid unit");
    return u;
};
const intakeStatusFor = (remaining, total) => remaining <= 0
    ? client_1.IntakeStatus.USED
    : remaining < total
        ? client_1.IntakeStatus.PARTLY_USED
        : client_1.IntakeStatus.STORED;
const findStage = async (tx, data) => {
    const stage = data.stageId
        ? await tx.processStage.findUnique({ where: { id: String(data.stageId) } })
        : data.stageCode || data.stage
            ? await tx.processStage.findUnique({ where: { code: String(data.stageCode || data.stage).toUpperCase() } })
            : null;
    if (!stage)
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "stageId is required (see /mill-config/stages)");
    if (!stage.isActive)
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Stage ${stage.nameEn} is switched off`);
    return stage;
};
/** keeps only the stage's own reading keys; flags values outside min/max (never blocks) */
const checkReadings = (stage, raw) => {
    const fields = (Array.isArray(stage.readingFields) ? stage.readingFields : []);
    if (!raw || typeof raw !== "object" || !fields.length)
        return { readings: null, outOfRange: null };
    const input = raw;
    const readings = {};
    const outOfRange = [];
    for (const f of fields) {
        const v = input[f.key];
        if (v === undefined || v === null || v === "")
            continue;
        if (f.type === "text") {
            readings[f.key] = String(v).slice(0, 200);
            continue;
        }
        const n = Number(v);
        if (!Number.isFinite(n))
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `${f.labelEn} must be a number`);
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
const createBatch = async (data, actor) => {
    const id = (0, millHelpers_1.clientId)(data.id);
    if (id) {
        const existing = await prisma_1.default.millBatch.findUnique({ where: { id } });
        if (existing)
            return existing;
    }
    const lines = Array.isArray(data.intakes)
        ? data.intakes
        : [];
    if (!lines.length) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Choose at least one accepted delivery (intakes)");
    }
    const ids = lines.map((l) => String(l.intakeId));
    if (new Set(ids).size !== ids.length) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "The same ticket is listed twice");
    }
    const startedAt = (0, millHelpers_1.parseDateOr)(data.startedAt, new Date(), "startedAt");
    return prisma_1.default.$transaction(async (tx) => {
        const intakes = await tx.palmIntake.findMany({ where: { id: { in: ids } } });
        const byId = new Map(intakes.map((i) => [i.id, i]));
        let inputKg = 0;
        const links = [];
        for (const line of lines) {
            const intake = byId.get(String(line.intakeId));
            if (!intake)
                throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, `Ticket ${line.intakeId} not found`);
            const left = (0, millHelpers_1.toNum)(intake.remainingKg);
            const take = line.quantityKg === undefined || line.quantityKg === null
                ? left
                : (0, millHelpers_1.positiveNumber)(line.quantityKg, "quantityKg");
            if (take <= 0 || take > left + 1e-6) {
                throw new ApiErrors_1.default(http_status_1.default.CONFLICT, `${intake.intakeNumber} has only ${left} kg left`);
            }
            const changed = await tx.palmIntake.updateMany({
                where: { id: intake.id, remainingKg: { gte: take } },
                data: {
                    remainingKg: { decrement: take },
                    status: intakeStatusFor(left - take, (0, millHelpers_1.toNum)(intake.acceptedKg)),
                },
            });
            if (changed.count !== 1) {
                throw new ApiErrors_1.default(http_status_1.default.CONFLICT, `${intake.intakeNumber} was changed, try again`);
            }
            inputKg += take;
            links.push({ intakeId: intake.id, quantityKg: take });
        }
        const batch = await tx.millBatch.create({
            data: {
                ...(id ? { id } : {}),
                batchNumber: await (0, millHelpers_1.nextMillNumber)(tx, "batch", "MB"),
                startedAt,
                shift: (0, millText_1.cleanText)(data.shift, 20),
                inputKg: (0, millHelpers_1.round)(inputKg),
                notes: (0, millText_1.cleanText)(data.notes, 1000),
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
const getBatches = async (params, options) => {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper_1.paginationHelper.calculatePagination(options);
    if (params.status && !(params.status in client_1.MillBatchStatus)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid status");
    }
    const range = params.date ? (0, millHelpers_1.millDayRange)(params.date) : null;
    const where = {
        ...(params.status && { status: params.status }),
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
    const orderBy = sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
        ? { [sortBy]: sortOrder }
        : { startedAt: "desc" };
    const [data, total, mainStages] = await Promise.all([
        prisma_1.default.millBatch.findMany({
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
        prisma_1.default.millBatch.count({ where }),
        prisma_1.default.processStage.findMany({
            where: { isActive: true, line: client_1.StageLine.MAIN },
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
const getBatchById = async (id) => {
    const [batch, stages, settings] = await Promise.all([
        prisma_1.default.millBatch.findUnique({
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
        prisma_1.default.processStage.findMany({ orderBy: [{ line: "asc" }, { sortOrder: "asc" }] }),
        (0, millHelpers_1.getMillSettings)(),
    ]);
    if (!batch)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Batch not found");
    const photos = await prisma_1.default.millPhoto.findMany({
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
        .filter((s) => s.isActive && s.isRequired && s.line === client_1.StageLine.MAIN && !usedIds.has(s.id))
        .map((s) => ({ id: s.id, code: s.code, nameEn: s.nameEn, nameFr: s.nameFr }));
    const kernelWithNut = batch.kernelRecords.filter((k) => k.nutInputKg !== null);
    const nutKg = kernelWithNut.reduce((s, k) => s + (0, millHelpers_1.toNum)(k.nutInputKg), 0);
    const kernelKgMeasured = kernelWithNut.reduce((s, k) => s + (0, millHelpers_1.toNum)(k.kernelKg), 0);
    return {
        ...batch,
        timeline,
        otherPhotos: photos.filter((p) => !p.stageId),
        missingStages,
        outOfRangeCount: batch.stages.filter((l) => Array.isArray(l.outOfRange) && l.outOfRange.length).length,
        yield: {
            inputKg: (0, millHelpers_1.toNum)(batch.inputKg),
            cpoKg: batch.cpoKg === null ? null : (0, millHelpers_1.toNum)(batch.cpoKg),
            oilLitres: batch.oilLitres === null ? null : (0, millHelpers_1.toNum)(batch.oilLitres),
            oerPercent: batch.oerPercent === null ? null : (0, millHelpers_1.toNum)(batch.oerPercent),
            kernelRecoveryPct: (0, millHelpers_1.pct)(nutKg ? kernelKgMeasured : null, nutKg),
            varianceKg: batch.varianceKg === null ? null : (0, millHelpers_1.toNum)(batch.varianceKg),
            variancePct: batch.variancePct === null ? null : (0, millHelpers_1.toNum)(batch.variancePct),
            tolerancePct: settings.massBalanceTolerancePct,
            // v1 name kept for old screens
            litresPer100Kg: batch.oilLitres && (0, millHelpers_1.toNum)(batch.inputKg) ? (0, millHelpers_1.round)(((0, millHelpers_1.toNum)(batch.oilLitres) / (0, millHelpers_1.toNum)(batch.inputKg)) * 100, 2) : null,
        },
    };
};
// ===============================
// ADD STAGE LOG
// body: { id?, stageId, machineId?, startedAt?, endedAt?, quantityIn?, quantityOut?,
//         unit?, readings?: { key: value }, notes? }
// ===============================
const addStage = async (batchId, data, actor) => {
    const id = (0, millHelpers_1.clientId)(data.id);
    if (id) {
        const existing = await prisma_1.default.millStageLog.findUnique({ where: { id } });
        if (existing)
            return existing;
    }
    const startedAt = (0, millHelpers_1.parseDateOr)(data.startedAt, new Date(), "startedAt");
    const endedAt = data.endedAt !== undefined && data.endedAt !== null && data.endedAt !== ""
        ? (0, millHelpers_1.parseDateOr)(data.endedAt, new Date(), "endedAt")
        : null;
    if (endedAt && endedAt < startedAt) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "endedAt is before startedAt");
    }
    return prisma_1.default.$transaction(async (tx) => {
        const batch = await tx.millBatch.findUnique({
            where: { id: batchId },
            include: { currentStage: true },
        });
        if (!batch)
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Batch not found");
        if (batch.status !== client_1.MillBatchStatus.IN_PROGRESS) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, `Batch is ${batch.status.toLowerCase().replace("_", " ")}`);
        }
        const stage = await findStage(tx, data);
        const { readings, outOfRange } = checkReadings(stage, data.readings);
        if (data.machineId && !(await tx.machine.findUnique({ where: { id: String(data.machineId) } }))) {
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Machine not found");
        }
        const log = await tx.millStageLog.create({
            data: {
                ...(id ? { id } : {}),
                batchId,
                stageId: stage.id,
                machineId: data.machineId ? String(data.machineId) : null,
                startedAt,
                endedAt,
                quantityIn: (0, millHelpers_1.optionalNumber)(data.quantityIn, "quantityIn"),
                quantityOut: (0, millHelpers_1.optionalNumber)(data.quantityOut, "quantityOut"),
                unit: asUnit(data.unit, stage.defaultUnit),
                readings: readings ?? client_1.Prisma.JsonNull,
                outOfRange: outOfRange ?? client_1.Prisma.JsonNull,
                notes: (0, millText_1.cleanText)(data.notes, 1000),
                recordedById: actor.id,
            },
        });
        // the batch moves forward on the main oil line, never backward
        if (stage.line === client_1.StageLine.MAIN &&
            (!batch.currentStage || stage.sortOrder > batch.currentStage.sortOrder)) {
            await tx.millBatch.update({ where: { id: batchId }, data: { currentStageId: stage.id } });
        }
        return { ...log, outOfRange };
    });
};
// ===============================
// UPDATE STAGE LOG — close it, fix a value (old values go to the audit log)
// ===============================
const updateStage = async (batchId, stageLogId, data, actor) => {
    return prisma_1.default.$transaction(async (tx) => {
        const old = await tx.millStageLog.findUnique({ where: { id: stageLogId }, include: { stage: true } });
        if (!old || old.batchId !== batchId) {
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Stage record not found");
        }
        const batch = await tx.millBatch.findUnique({ where: { id: batchId } });
        const changesValues = ["quantityIn", "quantityOut", "readings", "unit"].some((k) => data[k] !== undefined);
        if (batch && batch.status !== client_1.MillBatchStatus.IN_PROGRESS && changesValues && !(0, millHelpers_1.isMillAdmin)(actor.role)) {
            throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "Batch is closed — only owner/admin can correct it");
        }
        const reason = batch && batch.status !== client_1.MillBatchStatus.IN_PROGRESS && changesValues
            ? (0, millHelpers_1.requireReason)(data.reason, "correcting a closed batch")
            : (0, millText_1.cleanText)(data.reason, 500);
        const update = {};
        if (data.endedAt !== undefined) {
            update.endedAt = data.endedAt ? (0, millHelpers_1.parseDateOr)(data.endedAt, new Date(), "endedAt") : null;
            if (update.endedAt && update.endedAt < old.startedAt) {
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "endedAt is before startedAt");
            }
        }
        if (data.quantityIn !== undefined)
            update.quantityIn = (0, millHelpers_1.optionalNumber)(data.quantityIn, "quantityIn");
        if (data.quantityOut !== undefined)
            update.quantityOut = (0, millHelpers_1.optionalNumber)(data.quantityOut, "quantityOut");
        if (data.unit !== undefined)
            update.unit = asUnit(data.unit, old.unit);
        if (data.readings !== undefined) {
            const r = checkReadings(old.stage, data.readings);
            update.readings = r.readings ?? client_1.Prisma.JsonNull;
            update.outOfRange = r.outOfRange ?? client_1.Prisma.JsonNull;
        }
        if (data.notes !== undefined)
            update.notes = (0, millText_1.cleanText)(data.notes, 1000);
        const updated = await tx.millStageLog.update({ where: { id: stageLogId }, data: update });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "UPDATE",
                entity: "MillStageLog",
                entityId: stageLogId,
                oldData: {
                    endedAt: old.endedAt,
                    quantityIn: old.quantityIn === null ? null : (0, millHelpers_1.toNum)(old.quantityIn),
                    quantityOut: old.quantityOut === null ? null : (0, millHelpers_1.toNum)(old.quantityOut),
                    readings: old.readings,
                },
                newData: update,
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
const completeBatch = async (batchId, data, actor) => {
    const cpoKg = (0, millHelpers_1.optionalNumber)(data.cpoKg, "cpoKg");
    const oilLitres = (0, millHelpers_1.optionalNumber)(data.oilLitres, "oilLitres");
    if (cpoKg === null && oilLitres === null) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Write the measured oil: cpoKg (weighed) and/or oilLitres");
    }
    const completedAt = (0, millHelpers_1.parseDateOr)(data.completedAt, new Date(), "completedAt");
    const rawOutputs = Array.isArray(data.outputs) ? data.outputs : [];
    const outputs = rawOutputs
        .filter((o) => o && o.quantityKg !== undefined && o.quantityKg !== null && o.quantityKg !== "")
        .map((o) => {
        const type = String(o.type || "").toUpperCase();
        if (!(type in client_1.OutputType) || type === client_1.OutputType.CPO) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Output type ${o.type} is not allowed here (CPO goes in cpoKg)`);
        }
        return {
            type: type,
            quantityKg: (0, millHelpers_1.positiveNumber)(o.quantityKg, `${type} kg`, true),
            note: (0, millText_1.cleanText)(o.note, 200),
        };
    });
    const settings = await (0, millHelpers_1.getMillSettings)();
    return prisma_1.default.$transaction(async (tx) => {
        const batch = await tx.millBatch.findUnique({ where: { id: batchId }, include: { stages: true } });
        if (!batch)
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Batch not found");
        // offline replay of the same "complete" → just return it
        if (batch.status === client_1.MillBatchStatus.COMPLETED || batch.status === client_1.MillBatchStatus.AWAITING_APPROVAL)
            return batch;
        if (batch.status === client_1.MillBatchStatus.CANCELLED) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Batch was cancelled");
        }
        const input = (0, millHelpers_1.toNum)(batch.inputKg);
        // missing required stages on the main line
        const required = await tx.processStage.findMany({
            where: { isActive: true, isRequired: true, line: client_1.StageLine.MAIN },
        });
        const done = new Set(batch.stages.map((s) => s.stageId));
        const missing = required.filter((s) => !done.has(s.id));
        const missingStagesReason = (0, millText_1.cleanText)(data.missingStagesReason, 500);
        if (missing.length && !missingStagesReason) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Stages not recorded: ${missing.map((m) => m.nameEn).join(", ")}. Record them or give missingStagesReason.`);
        }
        // mass balance (only with weighed CPO — nothing is guessed)
        let outputKg = null;
        let varianceKg = null;
        let variancePct = null;
        if (cpoKg !== null) {
            outputKg = (0, millHelpers_1.round)(cpoKg + outputs.reduce((s, o) => s + o.quantityKg, 0));
            varianceKg = (0, millHelpers_1.round)(input - outputKg);
            variancePct = input ? (0, millHelpers_1.round)((varianceKg / input) * 100, 3) : null;
        }
        const tol = settings.massBalanceTolerancePct;
        const overTolerance = tol !== null && variancePct !== null && Math.abs(variancePct) > tol;
        const varianceReason = (0, millText_1.cleanText)(data.varianceReason, 500);
        if (overTolerance && !varianceReason) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Mass balance variance ${variancePct}% is above the ${tol}% tolerance. Give varianceReason.`);
        }
        const needsApproval = (overTolerance || missing.length > 0) && !(0, millHelpers_1.isMillAdmin)(actor.role);
        // replace outputs (a re-opened batch may be completed again)
        await tx.batchOutput.deleteMany({ where: { batchId } });
        if (outputs.length) {
            await tx.batchOutput.createMany({ data: outputs.map((o) => ({ ...o, batchId })) });
        }
        const updated = await tx.millBatch.update({
            where: { id: batchId },
            data: {
                status: needsApproval ? client_1.MillBatchStatus.AWAITING_APPROVAL : client_1.MillBatchStatus.COMPLETED,
                completedAt,
                cpoKg,
                oilLitres,
                oerPercent: cpoKg !== null && input ? (0, millHelpers_1.round)((cpoKg / input) * 100, 3) : null,
                outputKg,
                varianceKg,
                variancePct,
                varianceReason,
                missingStagesReason: missing.length ? missingStagesReason : null,
                packagedUnits: (0, millHelpers_1.optionalInt)(data.packagedUnits, "packagedUnits"),
                packageSizeL: (0, millHelpers_1.optionalNumber)(data.packageSizeL, "packageSizeL"),
                ...(!needsApproval && { approvedById: actor.id, approvedAt: new Date() }),
                ...(data.notes !== undefined && { notes: (0, millText_1.cleanText)(data.notes, 1000) }),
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
                    oerPercent: updated.oerPercent === null ? null : (0, millHelpers_1.toNum)(updated.oerPercent),
                    varianceKg,
                    variancePct,
                    outputs,
                    missing: missing.map((m) => m.code),
                    status: updated.status,
                },
                reason: varianceReason || missingStagesReason,
            },
        });
        return updated;
    });
};
// ===============================
// APPROVE — owner/admin accepts the variance / missing stages
// ===============================
const approveBatch = async (batchId, note, actor) => prisma_1.default.$transaction(async (tx) => {
    const batch = await tx.millBatch.findUnique({ where: { id: batchId } });
    if (!batch)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Batch not found");
    if (batch.status === client_1.MillBatchStatus.COMPLETED)
        return batch;
    if (batch.status !== client_1.MillBatchStatus.AWAITING_APPROVAL) {
        throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Only a batch waiting for approval can be approved");
    }
    const updated = await tx.millBatch.update({
        where: { id: batchId },
        data: { status: client_1.MillBatchStatus.COMPLETED, approvedById: actor.id, approvedAt: new Date() },
    });
    await tx.auditLog.create({
        data: {
            userId: actor.id,
            action: "APPROVE",
            entity: "MillBatch",
            entityId: batchId,
            oldData: { status: batch.status },
            newData: { status: updated.status },
            reason: (0, millText_1.cleanText)(note, 500),
        },
    });
    return updated;
});
// ===============================
// REOPEN — owner/admin sends a closed batch back for more records
// (results stay in the audit log)
// ===============================
const reopenBatch = async (batchId, reason, actor) => {
    const why = (0, millHelpers_1.requireReason)(reason, "re-opening a batch");
    return prisma_1.default.$transaction(async (tx) => {
        const batch = await tx.millBatch.findUnique({ where: { id: batchId }, include: { outputs: true } });
        if (!batch)
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Batch not found");
        if (batch.status !== client_1.MillBatchStatus.COMPLETED && batch.status !== client_1.MillBatchStatus.AWAITING_APPROVAL) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Only a closed batch can be re-opened");
        }
        const updated = await tx.millBatch.update({
            where: { id: batchId },
            data: { status: client_1.MillBatchStatus.IN_PROGRESS, approvedById: null, approvedAt: null, completedAt: null },
        });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "REOPEN",
                entity: "MillBatch",
                entityId: batchId,
                oldData: {
                    status: batch.status,
                    cpoKg: batch.cpoKg === null ? null : (0, millHelpers_1.toNum)(batch.cpoKg),
                    oilLitres: batch.oilLitres === null ? null : (0, millHelpers_1.toNum)(batch.oilLitres),
                    varianceKg: batch.varianceKg === null ? null : (0, millHelpers_1.toNum)(batch.varianceKg),
                    outputs: batch.outputs.map((o) => ({ type: o.type, quantityKg: (0, millHelpers_1.toNum)(o.quantityKg) })),
                },
                newData: { status: client_1.MillBatchStatus.IN_PROGRESS },
                reason: why,
            },
        });
        return updated;
    });
};
// ===============================
// CANCEL — owner/admin; fruit goes back to storage
// ===============================
const cancelBatch = async (batchId, reason, actor) => {
    const why = (0, millHelpers_1.requireReason)(reason, "cancelling a batch");
    return prisma_1.default.$transaction(async (tx) => {
        const batch = await tx.millBatch.findUnique({
            where: { id: batchId },
            include: { intakes: { include: { intake: true } } },
        });
        if (!batch)
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Batch not found");
        if (batch.status !== client_1.MillBatchStatus.IN_PROGRESS) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Only a running batch can be cancelled");
        }
        for (const link of batch.intakes) {
            const back = (0, millHelpers_1.toNum)(link.quantityKg);
            const left = (0, millHelpers_1.toNum)(link.intake.remainingKg) + back;
            await tx.palmIntake.update({
                where: { id: link.intakeId },
                data: {
                    remainingKg: { increment: back },
                    status: intakeStatusFor(left, (0, millHelpers_1.toNum)(link.intake.acceptedKg)),
                },
            });
        }
        const updated = await tx.millBatch.update({
            where: { id: batchId },
            data: { status: client_1.MillBatchStatus.CANCELLED },
        });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "CANCEL",
                entity: "MillBatch",
                entityId: batchId,
                reason: why,
                oldData: { inputKg: (0, millHelpers_1.toNum)(batch.inputKg) },
            },
        });
        return updated;
    });
};
exports.MillBatchServices = {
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
