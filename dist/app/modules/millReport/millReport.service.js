"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillReportServices = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const machine_service_1 = require("../machine/machine.service");
const millText_1 = require("../../../helpers/millText");
const supplierPayment_service_1 = require("../supplierPayment/supplierPayment.service");
const MILL_NAME = () => process.env.MILL_NAME || "Palm Oil Mill";
const hm = (minutes) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
// ===============================
// DAILY REPORT — everything that happened at the mill on one day, with pictures
// ===============================
const getDailyReport = async (date) => {
    const r = (0, millHelpers_1.millDayRange)(date);
    const inDay = { gte: r.start, lte: r.end };
    const [intakes, newFarmers, stageLogs, closedBatches, kernels, photos, note, storageStock, storageAreas, machines, paymentsToday, payables,] = await Promise.all([
        prisma_1.default.palmIntake.findMany({
            where: { receivedAt: inDay },
            orderBy: { receivedAt: "asc" },
            include: {
                farmer: { select: { id: true, name: true, farmerNumber: true, phone: true } },
                storageArea: { select: { id: true, code: true, name: true } },
                grade: { select: { id: true, code: true, nameEn: true, nameFr: true } },
            },
        }),
        prisma_1.default.farmer.count({ where: { createdAt: inDay } }),
        prisma_1.default.millStageLog.findMany({
            where: { startedAt: inDay },
            orderBy: { startedAt: "asc" },
            include: {
                batch: { select: { id: true, batchNumber: true, status: true, shift: true, currentStageId: true } },
                stage: { select: { id: true, code: true, nameEn: true, nameFr: true, line: true, sortOrder: true } },
                machine: { select: { id: true, name: true } },
                recordedBy: { select: { id: true, name: true } },
            },
        }),
        prisma_1.default.millBatch.findMany({
            where: {
                completedAt: inDay,
                status: { in: [client_1.MillBatchStatus.COMPLETED, client_1.MillBatchStatus.AWAITING_APPROVAL] },
            },
            orderBy: { completedAt: "asc" },
            include: { outputs: true },
        }),
        prisma_1.default.kernelRecord.findMany({ where: { recordDate: inDay }, orderBy: { recordDate: "asc" } }),
        prisma_1.default.millPhoto.findMany({
            where: { takenAt: inDay },
            orderBy: { takenAt: "asc" },
            include: { uploadedBy: { select: { id: true, name: true } } },
        }),
        prisma_1.default.millDailyNote.findUnique({
            where: { day: r.day },
            include: { updatedBy: { select: { id: true, name: true } } },
        }),
        prisma_1.default.palmIntake.groupBy({
            by: ["storageAreaId"],
            where: { status: { in: [client_1.IntakeStatus.STORED, client_1.IntakeStatus.PARTLY_USED] } },
            _sum: { remainingKg: true },
        }),
        prisma_1.default.storageArea.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
        machine_service_1.MachineServices.getDailySummary(r.day),
        prisma_1.default.supplierPayment.groupBy({
            by: ["type"],
            where: { paidAt: inDay, status: client_1.SupplierPaymentStatus.APPROVED },
            _sum: { amount: true },
        }),
        supplierPayment_service_1.SupplierPaymentServices.getPayables({ onlyOwed: true }),
    ]);
    // batches worked today, with their stage cards (in configured order)
    const batchMap = new Map();
    for (const log of stageLogs) {
        const entry = batchMap.get(log.batchId) || { batch: log.batch, logs: [] };
        entry.logs.push(log);
        batchMap.set(log.batchId, entry);
    }
    const photosOf = (type, ids) => photos.filter((p) => p.entityType === type && (!ids || (p.entityId && ids.has(p.entityId))));
    const stock = new Map(storageStock.map((s) => [s.storageAreaId, (0, millHelpers_1.toNum)(s._sum.remainingKg)]));
    const sum = (rows, key) => (0, millHelpers_1.round)(rows.reduce((s, x) => s + (0, millHelpers_1.toNum)(x[key]), 0));
    const grossKg = sum(intakes, "grossKg");
    const netKg = sum(intakes, "netKg");
    const rejectedKg = sum(intakes, "rejectedKg");
    const acceptedKg = sum(intakes, "acceptedKg");
    const amountDue = sum(intakes, "amountDue");
    // OER for the day = CPO weighed ÷ FFB of the batches that had CPO weighed
    const withCpo = closedBatches.filter((b) => b.cpoKg !== null);
    const cpoKg = sum(withCpo, "cpoKg");
    const ffbForOer = sum(withCpo, "inputKg");
    const oilLitres = sum(closedBatches, "oilLitres");
    const packagedUnits = closedBatches.reduce((s, b) => s + (b.packagedUnits || 0), 0);
    const kernelKg = sum(kernels, "kernelKg");
    const kernelOilL = sum(kernels, "kernelOilL");
    const kWithNut = kernels.filter((k) => k.nutInputKg !== null);
    const nutKg = sum(kWithNut, "nutInputKg");
    const paidOf = (t) => (0, millHelpers_1.toNum)(paymentsToday.find((p) => p.type === t)?._sum.amount);
    return {
        day: r.day,
        summary: {
            intakeCount: intakes.length,
            grossKg,
            netKg,
            rejectedKg,
            acceptedKg,
            rejectedPct: (0, millHelpers_1.pct)(rejectedKg, netKg),
            intakeKg: acceptedKg, // v1 name
            amountDue,
            farmersServed: new Set(intakes.map((i) => i.farmerId)).size,
            newFarmers,
            batchesWorked: batchMap.size,
            batchesCompleted: closedBatches.length,
            awaitingApproval: closedBatches.filter((b) => b.status === client_1.MillBatchStatus.AWAITING_APPROVAL).length,
            cpoKg,
            oerPercent: (0, millHelpers_1.pct)(withCpo.length ? cpoKg : null, ffbForOer),
            oilLitres,
            packagedUnits,
            kernelKg,
            kernelOilL,
            kernelRecoveryPct: (0, millHelpers_1.pct)(nutKg ? sum(kWithNut, "kernelKg") : null, nutKg),
            outOfRangeReadings: stageLogs.filter((l) => Array.isArray(l.outOfRange) && l.outOfRange.length).length,
            machineRunMinutes: machines.totals.runMinutes,
            machineDownMinutes: machines.totals.downMinutes,
            machineDownCount: machines.totals.downCount,
            paidToday: paidOf(client_1.SupplierPaymentType.PAYMENT),
            advancesToday: paidOf(client_1.SupplierPaymentType.ADVANCE),
            owedToSuppliers: payables.totals.owedToSuppliers,
            photoCount: photos.length,
        },
        // daily reception register
        intakes: intakes.map((i) => ({
            ...i,
            photos: photosOf("INTAKE", new Set([i.id])),
        })),
        batches: [...batchMap.entries()].map(([batchId, { batch, logs }]) => {
            const stageIds = [...new Set(logs.map((l) => l.stageId))];
            const stages = stageIds
                .map((sid) => logs.find((l) => l.stageId === sid).stage)
                .sort((a, b) => (a.line === b.line ? a.sortOrder - b.sortOrder : a.line === "MAIN" ? -1 : 1));
            return {
                ...batch,
                stages: stages.map((stage) => ({
                    stage,
                    label: stage.nameEn, // v1 field
                    logs: logs.filter((l) => l.stageId === stage.id),
                    photos: photos.filter((p) => p.entityType === "BATCH" && p.entityId === batchId && p.stageId === stage.id),
                })),
            };
        }),
        completedBatches: closedBatches.map((b) => ({
            ...b,
            oerPercent: b.oerPercent === null ? null : (0, millHelpers_1.toNum)(b.oerPercent),
            variancePct: b.variancePct === null ? null : (0, millHelpers_1.toNum)(b.variancePct),
        })),
        kernels: kernels.map((k) => ({ ...k, photos: photosOf("KERNEL", new Set([k.id])) })),
        storage: storageAreas.map((a) => ({
            id: a.id,
            code: a.code,
            name: a.name,
            capacityKg: (0, millHelpers_1.toNum)(a.capacityKg) || null,
            currentKg: stock.get(a.id) || 0,
            photos: photosOf("STORAGE", new Set([a.id])),
        })),
        machines,
        machinePhotos: photosOf("MACHINE"),
        dayPhotos: photosOf("DAILY"),
        allPhotos: photos,
        topPayables: payables.items.slice(0, 10),
        note,
    };
};
// ===============================
// MANAGER NOTE
// ===============================
const saveDailyNote = async (data, actor) => {
    const { day } = (0, millHelpers_1.millDayRange)(data.date);
    const summary = (0, millText_1.cleanText)(data.summary, 3000);
    const problems = (0, millText_1.cleanText)(data.problems, 3000);
    if (!summary && !problems) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Write a summary or problems");
    }
    return prisma_1.default.millDailyNote.upsert({
        where: { day },
        update: { summary, problems, updatedById: actor.id },
        create: { day, summary, problems, updatedById: actor.id },
    });
};
// ===============================
// WHATSAPP TEXT — short daily report (EN / FR)
// ===============================
const getDailyWhatsapp = async (date, phone, lang = client_1.Locale.EN) => {
    const report = await getDailyReport(date);
    const s = report.summary;
    const kg = (n) => `${(0, millHelpers_1.qty)(n, lang, 0)} kg`;
    const appUrl = (process.env.MILL_APP_URL || "").replace(/\/$/, "");
    const machineLines = report.machines.machines
        .filter((m) => m.runMinutes || m.downMinutes)
        .map((m) => `• ${m.machine.name}: ${(0, millHelpers_1.tr)("ran", lang)} ${hm(m.runMinutes)}, ${(0, millHelpers_1.tr)("down", lang)} ${hm(m.downMinutes)}${m.downCount ? ` (${m.downCount}x)` : ""}`);
    const text = [
        `*${MILL_NAME()} – ${(0, millHelpers_1.tr)("dailyReport", lang)} ${report.day}*`,
        ``,
        `🌴 ${(0, millHelpers_1.tr)("ffbIn", lang)}: ${kg(s.netKg)} net · ${(0, millHelpers_1.tr)("accepted", lang)} ${kg(s.acceptedKg)}${s.rejectedKg ? ` · ${(0, millHelpers_1.tr)("rejected", lang)} ${kg(s.rejectedKg)}` : ""} (${s.farmersServed} ${(0, millHelpers_1.tr)("fromSuppliers", lang)})`,
        `🛢️ ${(0, millHelpers_1.tr)("cpo", lang)}: ${s.cpoKg ? kg(s.cpoKg) : "—"}${s.oilLitres ? ` · ${(0, millHelpers_1.qty)(s.oilLitres, lang, 0)} L` : ""}${s.oerPercent !== null ? ` · ${(0, millHelpers_1.tr)("oer", lang)} ${(0, millHelpers_1.qty)(s.oerPercent, lang, 2)} %` : ""}`,
        `🥜 ${(0, millHelpers_1.tr)("kernel", lang)}: ${kg(s.kernelKg)}`,
        `⚙️ ${(0, millHelpers_1.tr)("batches", lang)}: ${s.batchesWorked} / ${s.batchesCompleted}`,
        `💰 ${(0, millHelpers_1.tr)("paidToday", lang)}: ${(0, millHelpers_1.money)(s.paidToday, lang)} · ${(0, millHelpers_1.tr)("payable", lang)}: ${(0, millHelpers_1.money)(s.owedToSuppliers, lang)}`,
        ...(machineLines.length ? [``, `*${(0, millHelpers_1.tr)("machines", lang)}*`, ...machineLines] : []),
        ...(report.note?.problems ? [``, `⚠️ ${(0, millHelpers_1.tr)("problems", lang)}: ${report.note.problems}`] : []),
        ...(report.note?.summary ? [``, `📝 ${report.note.summary}`] : []),
        ``,
        `📷 ${s.photoCount} ${(0, millHelpers_1.tr)("pictures", lang)}`,
        ...(appUrl ? [`${appUrl}/mill/report?date=${report.day}`] : []),
    ].join("\n");
    const to = phone || process.env.MILL_OWNER_WHATSAPP || "";
    return { day: report.day, lang, text, whatsappUrl: (0, millHelpers_1.whatsappLink)(to, text) };
};
// ===============================
// RANGE — one row per day (owner trend screen, up to 93 days = 3 months)
// ===============================
const getRangeReport = async (from, to) => {
    const end = (0, millHelpers_1.millDayRange)(to || (0, millHelpers_1.millDay)());
    const start = (0, millHelpers_1.millDayRange)(from || (0, millHelpers_1.millDay)(new Date(end.start.getTime() - 6 * 86_400_000)));
    if (start.start > end.start)
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "from is after to");
    const days = Math.round((end.start.getTime() - start.start.getTime()) / 86_400_000) + 1;
    if (days > 93)
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Maximum 93 days at a time");
    const span = { gte: start.start, lte: end.end };
    const [intakes, batches, kernels, photos, payments] = await Promise.all([
        prisma_1.default.palmIntake.findMany({
            where: { receivedAt: span },
            select: { receivedAt: true, netKg: true, acceptedKg: true, rejectedKg: true, amountDue: true },
        }),
        prisma_1.default.millBatch.findMany({
            where: { completedAt: span, status: { in: [client_1.MillBatchStatus.COMPLETED, client_1.MillBatchStatus.AWAITING_APPROVAL] } },
            select: { completedAt: true, oilLitres: true, cpoKg: true, inputKg: true },
        }),
        prisma_1.default.kernelRecord.findMany({ where: { recordDate: span }, select: { recordDate: true, kernelKg: true } }),
        prisma_1.default.millPhoto.findMany({ where: { takenAt: span }, select: { takenAt: true } }),
        prisma_1.default.supplierPayment.findMany({
            where: { paidAt: span, status: client_1.SupplierPaymentStatus.APPROVED, type: client_1.SupplierPaymentType.PAYMENT },
            select: { paidAt: true, amount: true },
        }),
    ]);
    const rows = new Map();
    for (let i = 0; i < days; i++) {
        const day = (0, millHelpers_1.millDay)(new Date(start.start.getTime() + i * 86_400_000 + 60_000 * 60 * 12));
        rows.set(day, {
            day,
            netKg: 0,
            acceptedKg: 0,
            rejectedKg: 0,
            intakeKg: 0,
            amountDue: 0,
            paid: 0,
            oilLitres: 0,
            cpoKg: 0,
            ffbWithCpo: 0,
            oerPercent: null,
            kernelKg: 0,
            photos: 0,
        });
    }
    for (const i of intakes) {
        const row = rows.get((0, millHelpers_1.millDay)(i.receivedAt));
        if (!row)
            continue;
        row.netKg += (0, millHelpers_1.toNum)(i.netKg);
        row.acceptedKg += (0, millHelpers_1.toNum)(i.acceptedKg);
        row.intakeKg = row.acceptedKg;
        row.rejectedKg += (0, millHelpers_1.toNum)(i.rejectedKg);
        row.amountDue += (0, millHelpers_1.toNum)(i.amountDue);
    }
    for (const b of batches) {
        const row = b.completedAt && rows.get((0, millHelpers_1.millDay)(b.completedAt));
        if (!row)
            continue;
        row.oilLitres += (0, millHelpers_1.toNum)(b.oilLitres);
        if (b.cpoKg !== null) {
            row.cpoKg += (0, millHelpers_1.toNum)(b.cpoKg);
            row.ffbWithCpo += (0, millHelpers_1.toNum)(b.inputKg);
        }
    }
    for (const k of kernels) {
        const row = rows.get((0, millHelpers_1.millDay)(k.recordDate));
        if (row)
            row.kernelKg += (0, millHelpers_1.toNum)(k.kernelKg);
    }
    for (const p of photos) {
        const row = rows.get((0, millHelpers_1.millDay)(p.takenAt));
        if (row)
            row.photos += 1;
    }
    for (const p of payments) {
        const row = rows.get((0, millHelpers_1.millDay)(p.paidAt));
        if (row)
            row.paid += (0, millHelpers_1.toNum)(p.amount);
    }
    const list = [...rows.values()].map((d) => ({
        ...d,
        oerPercent: (0, millHelpers_1.pct)(d.ffbWithCpo ? d.cpoKg : null, d.ffbWithCpo),
    }));
    const totals = list.reduce((t, d) => ({
        netKg: t.netKg + d.netKg,
        acceptedKg: t.acceptedKg + d.acceptedKg,
        intakeKg: t.intakeKg + d.intakeKg,
        rejectedKg: t.rejectedKg + d.rejectedKg,
        amountDue: t.amountDue + d.amountDue,
        paid: t.paid + d.paid,
        oilLitres: t.oilLitres + d.oilLitres,
        cpoKg: t.cpoKg + d.cpoKg,
        ffbWithCpo: t.ffbWithCpo + d.ffbWithCpo,
        kernelKg: t.kernelKg + d.kernelKg,
        photos: t.photos + d.photos,
    }), { netKg: 0, acceptedKg: 0, intakeKg: 0, rejectedKg: 0, amountDue: 0, paid: 0, oilLitres: 0, cpoKg: 0, ffbWithCpo: 0, kernelKg: 0, photos: 0 });
    return {
        from: start.day,
        to: end.day,
        days: list,
        totals: {
            ...totals,
            oerPercent: (0, millHelpers_1.pct)(totals.ffbWithCpo ? totals.cpoKg : null, totals.ffbWithCpo),
            rejectedPct: (0, millHelpers_1.pct)(totals.rejectedKg, totals.netKg),
        },
    };
};
exports.MillReportServices = {
    getDailyReport,
    saveDailyNote,
    getDailyWhatsapp,
    getRangeReport,
};
