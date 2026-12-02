import {
  IntakeStatus,
  Locale,
  MillBatchStatus,
  SupplierPaymentStatus,
  SupplierPaymentType,
} from "@prisma/client";
import httpStatus from "http-status";
import {
  MillActor,
  millDay,
  millDayRange,
  money,
  pct,
  qty,
  round,
  toNum,
  tr,
  whatsappLink,
} from "../../../helpers/millHelpers";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import { MachineServices } from "../machine/machine.service";
import { cleanText } from "../../../helpers/millText";
import { SupplierPaymentServices } from "../supplierPayment/supplierPayment.service";

const MILL_NAME = () => process.env.MILL_NAME || "Palm Oil Mill";

const hm = (minutes: number) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;

// ===============================
// DAILY REPORT — everything that happened at the mill on one day, with pictures
// ===============================

const getDailyReport = async (date?: string) => {
  const r = millDayRange(date);
  const inDay = { gte: r.start, lte: r.end };

  const [
    intakes,
    newFarmers,
    stageLogs,
    closedBatches,
    kernels,
    photos,
    note,
    storageStock,
    storageAreas,
    machines,
    paymentsToday,
    payables,
  ] = await Promise.all([
    prisma.palmIntake.findMany({
      where: { receivedAt: inDay },
      orderBy: { receivedAt: "asc" },
      include: {
        farmer: { select: { id: true, name: true, farmerNumber: true, phone: true } },
        storageArea: { select: { id: true, code: true, name: true } },
        grade: { select: { id: true, code: true, nameEn: true, nameFr: true } },
      },
    }),
    prisma.farmer.count({ where: { createdAt: inDay } }),
    prisma.millStageLog.findMany({
      where: { startedAt: inDay },
      orderBy: { startedAt: "asc" },
      include: {
        batch: { select: { id: true, batchNumber: true, status: true, shift: true, currentStageId: true } },
        stage: { select: { id: true, code: true, nameEn: true, nameFr: true, line: true, sortOrder: true } },
        machine: { select: { id: true, name: true } },
        recordedBy: { select: { id: true, name: true } },
      },
    }),
    prisma.millBatch.findMany({
      where: {
        completedAt: inDay,
        status: { in: [MillBatchStatus.COMPLETED, MillBatchStatus.AWAITING_APPROVAL] },
      },
      orderBy: { completedAt: "asc" },
      include: { outputs: true },
    }),
    prisma.kernelRecord.findMany({ where: { recordDate: inDay }, orderBy: { recordDate: "asc" } }),
    prisma.millPhoto.findMany({
      where: { takenAt: inDay },
      orderBy: { takenAt: "asc" },
      include: { uploadedBy: { select: { id: true, name: true } } },
    }),
    prisma.millDailyNote.findUnique({
      where: { day: r.day },
      include: { updatedBy: { select: { id: true, name: true } } },
    }),
    prisma.palmIntake.groupBy({
      by: ["storageAreaId"],
      where: { status: { in: [IntakeStatus.STORED, IntakeStatus.PARTLY_USED] } },
      _sum: { remainingKg: true },
    }),
    prisma.storageArea.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    MachineServices.getDailySummary(r.day),
    prisma.supplierPayment.groupBy({
      by: ["type"],
      where: { paidAt: inDay, status: SupplierPaymentStatus.APPROVED },
      _sum: { amount: true },
    }),
    SupplierPaymentServices.getPayables({ onlyOwed: true }),
  ]);

  // batches worked today, with their stage cards (in configured order)
  const batchMap = new Map<string, { batch: (typeof stageLogs)[number]["batch"]; logs: typeof stageLogs }>();
  for (const log of stageLogs) {
    const entry = batchMap.get(log.batchId) || { batch: log.batch, logs: [] };
    entry.logs.push(log);
    batchMap.set(log.batchId, entry);
  }

  const photosOf = (type: string, ids?: Set<string>) =>
    photos.filter((p) => p.entityType === type && (!ids || (p.entityId && ids.has(p.entityId))));

  const stock = new Map(storageStock.map((s) => [s.storageAreaId, toNum(s._sum.remainingKg)]));

  const sum = (rows: any[], key: string) => round(rows.reduce((s, x) => s + toNum(x[key]), 0));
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

  const paidOf = (t: SupplierPaymentType) => toNum(paymentsToday.find((p) => p.type === t)?._sum.amount);

  return {
    day: r.day,
    summary: {
      intakeCount: intakes.length,
      grossKg,
      netKg,
      rejectedKg,
      acceptedKg,
      rejectedPct: pct(rejectedKg, netKg),
      intakeKg: acceptedKg, // v1 name
      amountDue,
      farmersServed: new Set(intakes.map((i) => i.farmerId)).size,
      newFarmers,
      batchesWorked: batchMap.size,
      batchesCompleted: closedBatches.length,
      awaitingApproval: closedBatches.filter((b) => b.status === MillBatchStatus.AWAITING_APPROVAL).length,
      cpoKg,
      oerPercent: pct(withCpo.length ? cpoKg : null, ffbForOer),
      oilLitres,
      packagedUnits,
      kernelKg,
      kernelOilL,
      kernelRecoveryPct: pct(nutKg ? sum(kWithNut, "kernelKg") : null, nutKg),
      outOfRangeReadings: stageLogs.filter((l) => Array.isArray(l.outOfRange) && (l.outOfRange as unknown[]).length).length,
      machineRunMinutes: machines.totals.runMinutes,
      machineDownMinutes: machines.totals.downMinutes,
      machineDownCount: machines.totals.downCount,
      paidToday: paidOf(SupplierPaymentType.PAYMENT),
      advancesToday: paidOf(SupplierPaymentType.ADVANCE),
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
        .map((sid) => logs.find((l) => l.stageId === sid)!.stage)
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
      oerPercent: b.oerPercent === null ? null : toNum(b.oerPercent),
      variancePct: b.variancePct === null ? null : toNum(b.variancePct),
    })),
    kernels: kernels.map((k) => ({ ...k, photos: photosOf("KERNEL", new Set([k.id])) })),
    storage: storageAreas.map((a) => ({
      id: a.id,
      code: a.code,
      name: a.name,
      capacityKg: toNum(a.capacityKg) || null,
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

const saveDailyNote = async (data: any, actor: MillActor) => {
  const { day } = millDayRange(data.date);
  const summary = cleanText(data.summary, 3000);
  const problems = cleanText(data.problems, 3000);

  if (!summary && !problems) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Write a summary or problems");
  }

  return prisma.millDailyNote.upsert({
    where: { day },
    update: { summary, problems, updatedById: actor.id },
    create: { day, summary, problems, updatedById: actor.id },
  });
};

// ===============================
// WHATSAPP TEXT — short daily report (EN / FR)
// ===============================

const getDailyWhatsapp = async (date?: string, phone?: string, lang: Locale = Locale.EN) => {
  const report = await getDailyReport(date);
  const s = report.summary;
  const kg = (n: number) => `${qty(n, lang, 0)} kg`;

  const appUrl = (process.env.MILL_APP_URL || "").replace(/\/$/, "");

  const machineLines = report.machines.machines
    .filter((m) => m.runMinutes || m.downMinutes)
    .map(
      (m) =>
        `• ${m.machine.name}: ${tr("ran", lang)} ${hm(m.runMinutes)}, ${tr("down", lang)} ${hm(m.downMinutes)}${
          m.downCount ? ` (${m.downCount}x)` : ""
        }`,
    );

  const text = [
    `*${MILL_NAME()} – ${tr("dailyReport", lang)} ${report.day}*`,
    ``,
    `🌴 ${tr("ffbIn", lang)}: ${kg(s.netKg)} net · ${tr("accepted", lang)} ${kg(s.acceptedKg)}${
      s.rejectedKg ? ` · ${tr("rejected", lang)} ${kg(s.rejectedKg)}` : ""
    } (${s.farmersServed} ${tr("fromSuppliers", lang)})`,
    `🛢️ ${tr("cpo", lang)}: ${s.cpoKg ? kg(s.cpoKg) : "—"}${s.oilLitres ? ` · ${qty(s.oilLitres, lang, 0)} L` : ""}${
      s.oerPercent !== null ? ` · ${tr("oer", lang)} ${qty(s.oerPercent, lang, 2)} %` : ""
    }`,
    `🥜 ${tr("kernel", lang)}: ${kg(s.kernelKg)}`,
    `⚙️ ${tr("batches", lang)}: ${s.batchesWorked} / ${s.batchesCompleted}`,
    `💰 ${tr("paidToday", lang)}: ${money(s.paidToday, lang)} · ${tr("payable", lang)}: ${money(s.owedToSuppliers, lang)}`,
    ...(machineLines.length ? [``, `*${tr("machines", lang)}*`, ...machineLines] : []),
    ...(report.note?.problems ? [``, `⚠️ ${tr("problems", lang)}: ${report.note.problems}`] : []),
    ...(report.note?.summary ? [``, `📝 ${report.note.summary}`] : []),
    ``,
    `📷 ${s.photoCount} ${tr("pictures", lang)}`,
    ...(appUrl ? [`${appUrl}/mill/report?date=${report.day}`] : []),
  ].join("\n");

  const to = phone || process.env.MILL_OWNER_WHATSAPP || "";

  return { day: report.day, lang, text, whatsappUrl: whatsappLink(to, text) };
};

// ===============================
// RANGE — one row per day (owner trend screen, up to 93 days = 3 months)
// ===============================

const getRangeReport = async (from?: string, to?: string) => {
  const end = millDayRange(to || millDay());
  const start = millDayRange(from || millDay(new Date(end.start.getTime() - 6 * 86_400_000)));

  if (start.start > end.start) throw new ApiError(httpStatus.BAD_REQUEST, "from is after to");
  const days = Math.round((end.start.getTime() - start.start.getTime()) / 86_400_000) + 1;
  if (days > 93) throw new ApiError(httpStatus.BAD_REQUEST, "Maximum 93 days at a time");

  const span = { gte: start.start, lte: end.end };

  const [intakes, batches, kernels, photos, payments] = await Promise.all([
    prisma.palmIntake.findMany({
      where: { receivedAt: span },
      select: { receivedAt: true, netKg: true, acceptedKg: true, rejectedKg: true, amountDue: true },
    }),
    prisma.millBatch.findMany({
      where: { completedAt: span, status: { in: [MillBatchStatus.COMPLETED, MillBatchStatus.AWAITING_APPROVAL] } },
      select: { completedAt: true, oilLitres: true, cpoKg: true, inputKg: true },
    }),
    prisma.kernelRecord.findMany({ where: { recordDate: span }, select: { recordDate: true, kernelKg: true } }),
    prisma.millPhoto.findMany({ where: { takenAt: span }, select: { takenAt: true } }),
    prisma.supplierPayment.findMany({
      where: { paidAt: span, status: SupplierPaymentStatus.APPROVED, type: SupplierPaymentType.PAYMENT },
      select: { paidAt: true, amount: true },
    }),
  ]);

  type Row = {
    day: string;
    netKg: number;
    acceptedKg: number;
    rejectedKg: number;
    intakeKg: number;
    amountDue: number;
    paid: number;
    oilLitres: number;
    cpoKg: number;
    ffbWithCpo: number;
    oerPercent: number | null;
    kernelKg: number;
    photos: number;
  };
  const rows = new Map<string, Row>();
  for (let i = 0; i < days; i++) {
    const day = millDay(new Date(start.start.getTime() + i * 86_400_000 + 60_000 * 60 * 12));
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
    const row = rows.get(millDay(i.receivedAt));
    if (!row) continue;
    row.netKg += toNum(i.netKg);
    row.acceptedKg += toNum(i.acceptedKg);
    row.intakeKg = row.acceptedKg;
    row.rejectedKg += toNum(i.rejectedKg);
    row.amountDue += toNum(i.amountDue);
  }
  for (const b of batches) {
    const row = b.completedAt && rows.get(millDay(b.completedAt));
    if (!row) continue;
    row.oilLitres += toNum(b.oilLitres);
    if (b.cpoKg !== null) {
      row.cpoKg += toNum(b.cpoKg);
      row.ffbWithCpo += toNum(b.inputKg);
    }
  }
  for (const k of kernels) {
    const row = rows.get(millDay(k.recordDate));
    if (row) row.kernelKg += toNum(k.kernelKg);
  }
  for (const p of photos) {
    const row = rows.get(millDay(p.takenAt));
    if (row) row.photos += 1;
  }
  for (const p of payments) {
    const row = rows.get(millDay(p.paidAt));
    if (row) row.paid += toNum(p.amount);
  }

  const list = [...rows.values()].map((d) => ({
    ...d,
    oerPercent: pct(d.ffbWithCpo ? d.cpoKg : null, d.ffbWithCpo),
  }));

  const totals = list.reduce(
    (t, d) => ({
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
    }),
    { netKg: 0, acceptedKg: 0, intakeKg: 0, rejectedKg: 0, amountDue: 0, paid: 0, oilLitres: 0, cpoKg: 0, ffbWithCpo: 0, kernelKg: 0, photos: 0 },
  );

  return {
    from: start.day,
    to: end.day,
    days: list,
    totals: {
      ...totals,
      oerPercent: pct(totals.ffbWithCpo ? totals.cpoKg : null, totals.ffbWithCpo),
      rejectedPct: pct(totals.rejectedKg, totals.netKg),
    },
  };
};

export const MillReportServices = {
  getDailyReport,
  saveDailyNote,
  getDailyWhatsapp,
  getRangeReport,
};
