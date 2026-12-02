"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillConfigServices = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const millText_1 = require("../../../helpers/millText");
/* ==========================================================================
   Everything the owner configures: settings, fruit grades, prices, stages.
   Nothing is hard-coded — the mill sets these with its equipment supplier.
   ========================================================================== */
const audit = (tx, actor, action, entity, entityId, oldData, newData, reason) => tx.auditLog.create({
    data: {
        userId: actor.id,
        action,
        entity,
        entityId,
        ...(oldData !== undefined && { oldData: oldData }),
        ...(newData !== undefined && { newData: newData }),
        ...(reason && { reason }),
    },
});
// ===============================
// SETTINGS
// ===============================
const SETTING_RULES = {
    currency: (v) => {
        const c = String(v || "").toUpperCase();
        if (!/^[A-Z]{3}$/.test(c))
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "currency must be a 3-letter code (XAF)");
        return c;
    },
    massBalanceTolerancePct: (v) => {
        if (v === null || v === "")
            return null;
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > 100)
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "massBalanceTolerancePct must be 0–100 (or empty)");
        return n;
    },
    maxGrossKg: (v) => (0, millHelpers_1.positiveNumber)(v, "maxGrossKg"),
    deductionNeedsApproval: (v) => Boolean(v),
};
const getSettings = () => (0, millHelpers_1.getMillSettings)();
const updateSettings = async (payload, actor) => {
    const entries = Object.entries(payload).filter(([k]) => k in SETTING_RULES);
    if (!entries.length) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Allowed: ${Object.keys(SETTING_RULES).join(", ")}`);
    }
    const before = await (0, millHelpers_1.getMillSettings)();
    await prisma_1.default.$transaction(async (tx) => {
        for (const [key, raw] of entries) {
            const value = SETTING_RULES[key](raw);
            await tx.millSetting.upsert({
                where: { key },
                update: { value: value ?? client_1.Prisma.JsonNull, updatedById: actor.id },
                create: { key, value: value ?? client_1.Prisma.JsonNull, updatedById: actor.id },
            });
        }
        await audit(tx, actor, "UPDATE", "MillSetting", "settings", Object.fromEntries(entries.map(([k]) => [k, before[k] ?? null])), Object.fromEntries(entries));
    });
    return (0, millHelpers_1.getMillSettings)();
};
// ===============================
// FFB GRADES
// ===============================
const getGrades = (includeInactive = false) => prisma_1.default.ffbGrade.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
});
const createGrade = async (data, actor) => {
    const code = (0, millText_1.cleanText)(data.code, 20)?.toUpperCase();
    const nameEn = (0, millText_1.cleanText)(data.nameEn, 80);
    const nameFr = (0, millText_1.cleanText)(data.nameFr, 80) || nameEn;
    if (!code || !nameEn)
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "code and nameEn are required");
    if (await prisma_1.default.ffbGrade.findUnique({ where: { code } })) {
        throw new ApiErrors_1.default(http_status_1.default.CONFLICT, `Grade ${code} already exists`);
    }
    return prisma_1.default.$transaction(async (tx) => {
        const g = await tx.ffbGrade.create({
            data: { code, nameEn, nameFr: nameFr, sortOrder: Number(data.sortOrder) || 0 },
        });
        await audit(tx, actor, "CREATE", "FfbGrade", g.id, undefined, { code, nameEn, nameFr });
        return g;
    });
};
const updateGrade = async (id, data, actor) => prisma_1.default.$transaction(async (tx) => {
    const old = await tx.ffbGrade.findUnique({ where: { id } });
    if (!old)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Grade not found");
    const upd = {};
    if (data.nameEn !== undefined)
        upd.nameEn = (0, millText_1.cleanText)(data.nameEn, 80) || old.nameEn;
    if (data.nameFr !== undefined)
        upd.nameFr = (0, millText_1.cleanText)(data.nameFr, 80) || old.nameFr;
    if (data.sortOrder !== undefined)
        upd.sortOrder = Number(data.sortOrder) || 0;
    if (data.isActive !== undefined)
        upd.isActive = Boolean(data.isActive);
    const g = await tx.ffbGrade.update({ where: { id }, data: upd });
    await audit(tx, actor, "UPDATE", "FfbGrade", id, old, upd);
    return g;
});
// ===============================
// PRICES (FCFA per kg, from a date)
// A new rule for the same grade closes the previous one the day it starts,
// so old tickets keep the price they were made with.
// ===============================
const getPrices = async (params) => {
    const now = new Date();
    const rules = await prisma_1.default.priceRule.findMany({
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
const createPrice = async (data, actor) => {
    const pricePerKg = (0, millHelpers_1.positiveNumber)(data.pricePerKg, "pricePerKg");
    const gradeId = data.gradeId ? String(data.gradeId) : null;
    // future dates allowed for prices (start next week)
    const effectiveFrom = data.effectiveFrom ? new Date(String(data.effectiveFrom)) : new Date();
    if (Number.isNaN(effectiveFrom.getTime()))
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid effectiveFrom");
    return prisma_1.default.$transaction(async (tx) => {
        if (gradeId && !(await tx.ffbGrade.findUnique({ where: { id: gradeId } }))) {
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Grade not found");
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
                note: (0, millText_1.cleanText)(data.note, 300),
                createdById: actor.id,
            },
        });
        await audit(tx, actor, "CREATE", "PriceRule", rule.id, open.length ? open.map((o) => ({ id: o.id, pricePerKg: (0, millHelpers_1.toNum)(o.pricePerKg) })) : undefined, {
            gradeId,
            pricePerKg,
            effectiveFrom,
        });
        return rule;
    });
};
/** stop a price (wrong entry). Tickets already made keep their copied price. */
const endPrice = async (id, reason, actor) => {
    const why = (0, millText_1.cleanText)(reason, 300);
    if (!why)
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "reason is required");
    return prisma_1.default.$transaction(async (tx) => {
        const old = await tx.priceRule.findUnique({ where: { id } });
        if (!old)
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Price not found");
        const now = new Date();
        const r = await tx.priceRule.update({
            where: { id },
            data: old.effectiveFrom > now ? { isActive: false } : { effectiveTo: now },
        });
        await audit(tx, actor, "END", "PriceRule", id, { pricePerKg: (0, millHelpers_1.toNum)(old.pricePerKg), effectiveTo: old.effectiveTo }, { effectiveTo: r.effectiveTo, isActive: r.isActive }, why);
        return r;
    });
};
const cleanReadingFields = (value) => {
    if (value === undefined || value === null)
        return [];
    if (!Array.isArray(value))
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "readingFields must be a list");
    const seen = new Set();
    return value.slice(0, 20).map((f) => {
        const key = String(f?.key || "").trim();
        if (!/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(key)) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Reading key "${key}" — letters/numbers only`);
        }
        if (seen.has(key))
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Reading key "${key}" twice`);
        seen.add(key);
        const num = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
        const min = num(f.min);
        const max = num(f.max);
        if ((min !== null && !Number.isFinite(min)) || (max !== null && !Number.isFinite(max)) || (min !== null && max !== null && min > max)) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Reading "${key}": wrong min/max`);
        }
        return {
            key,
            labelEn: (0, millText_1.cleanText)(f.labelEn, 60) || key,
            labelFr: (0, millText_1.cleanText)(f.labelFr, 60) || (0, millText_1.cleanText)(f.labelEn, 60) || key,
            unit: (0, millText_1.cleanText)(f.unit, 15) || undefined,
            type: f.type === "text" ? "text" : "number",
            min,
            max,
        };
    });
};
const asLine = (v) => (String(v || "").toUpperCase() === "KERNEL" ? client_1.StageLine.KERNEL : client_1.StageLine.MAIN);
const asUnit = (v, fallback) => {
    const u = String(v || "").toUpperCase();
    return u in client_1.MillUnit ? u : fallback;
};
const getStages = (includeInactive = false) => prisma_1.default.processStage.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: [{ line: "asc" }, { sortOrder: "asc" }],
});
const createStage = async (data, actor) => {
    const code = (0, millText_1.cleanText)(data.code, 40)?.toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    const nameEn = (0, millText_1.cleanText)(data.nameEn, 80);
    if (!code || !nameEn)
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "code and nameEn are required");
    if (await prisma_1.default.processStage.findUnique({ where: { code } })) {
        throw new ApiErrors_1.default(http_status_1.default.CONFLICT, `Stage ${code} already exists`);
    }
    const readingFields = cleanReadingFields(data.readingFields);
    return prisma_1.default.$transaction(async (tx) => {
        const last = await tx.processStage.findFirst({ where: { line: asLine(data.line) }, orderBy: { sortOrder: "desc" } });
        const s = await tx.processStage.create({
            data: {
                code,
                nameEn,
                nameFr: (0, millText_1.cleanText)(data.nameFr, 80) || nameEn,
                line: asLine(data.line),
                sortOrder: data.sortOrder !== undefined ? Number(data.sortOrder) || 0 : (last?.sortOrder || 0) + 10,
                defaultUnit: asUnit(data.defaultUnit, client_1.MillUnit.KG),
                isRequired: data.isRequired === undefined ? true : Boolean(data.isRequired),
                readingFields: readingFields,
            },
        });
        await audit(tx, actor, "CREATE", "ProcessStage", s.id, undefined, { code, nameEn });
        return s;
    });
};
const updateStage = async (id, data, actor) => prisma_1.default.$transaction(async (tx) => {
    const old = await tx.processStage.findUnique({ where: { id } });
    if (!old)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Stage not found");
    const upd = {};
    if (data.nameEn !== undefined)
        upd.nameEn = (0, millText_1.cleanText)(data.nameEn, 80) || old.nameEn;
    if (data.nameFr !== undefined)
        upd.nameFr = (0, millText_1.cleanText)(data.nameFr, 80) || old.nameFr;
    if (data.line !== undefined)
        upd.line = asLine(data.line);
    if (data.sortOrder !== undefined)
        upd.sortOrder = Number(data.sortOrder) || 0;
    if (data.defaultUnit !== undefined)
        upd.defaultUnit = asUnit(data.defaultUnit, old.defaultUnit);
    if (data.isRequired !== undefined)
        upd.isRequired = Boolean(data.isRequired);
    if (data.isActive !== undefined)
        upd.isActive = Boolean(data.isActive);
    if (data.readingFields !== undefined)
        upd.readingFields = cleanReadingFields(data.readingFields);
    const s = await tx.processStage.update({ where: { id }, data: upd });
    await audit(tx, actor, "UPDATE", "ProcessStage", id, { nameEn: old.nameEn, sortOrder: old.sortOrder, isActive: old.isActive, readingFields: old.readingFields }, upd);
    return s;
});
/** body: { ids: [stageId, …] } in the new order (one line at a time) */
const reorderStages = async (ids, actor) => {
    if (!Array.isArray(ids) || !ids.length)
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "ids must be a list");
    await prisma_1.default.$transaction(async (tx) => {
        for (let i = 0; i < ids.length; i++) {
            await tx.processStage.update({ where: { id: String(ids[i]) }, data: { sortOrder: (i + 1) * 10 } });
        }
        await audit(tx, actor, "REORDER", "ProcessStage", "stages", undefined, { ids });
    });
    return getStages(true);
};
exports.MillConfigServices = {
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
