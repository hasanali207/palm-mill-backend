import { IntakeDecision, IntakeStatus, Locale, Prisma } from "@prisma/client";
import httpStatus from "http-status";
import {
  clientId,
  dateText,
  findPriceRule,
  getMillSettings,
  isMillAdmin,
  MillActor,
  millDayRange,
  money,
  nextMillNumber,
  optionalInt,
  optionalNumber,
  parseDateOr,
  positiveNumber,
  qty,
  requireReason,
  round,
  smsLink,
  toNum,
  tr,
  whatsappLink,
} from "../../../helpers/millHelpers";
import { paginationHelper } from "../../../helpers/paginationHelper";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import { IPaginationOptions } from "../../interfaces/pagination";
import { cleanText } from "../../../helpers/millText";
import { farmerBalance } from "../supplierPayment/supplierPayment.service";

const SORTABLE_FIELDS = ["receivedAt", "createdAt", "acceptedKg", "netKg", "intakeNumber"];

const MILL_NAME = () => process.env.MILL_NAME || "Palm Oil Mill";

/* ==========================================================================
   WEIGHBRIDGE / RECEPTION
   net = gross − tare · accepted = net − rejected · amount = accepted × price
   ========================================================================== */

type Weights = {
  grossKg: number;
  tareKg: number;
  netKg: number;
  rejectedKg: number;
  acceptedKg: number;
  decision: IntakeDecision;
};

const computeWeights = (
  gross: number,
  tare: number,
  rejected: number,
  maxGrossKg: number,
): Weights => {
  if (gross > maxGrossKg) {
    throw new ApiError(httpStatus.BAD_REQUEST, `Gross ${gross} kg is above the limit (${maxGrossKg} kg). Check the scale.`);
  }
  if (tare >= gross) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Tare must be less than gross weight");
  }
  const net = round(gross - tare);
  if (rejected > net + 1e-6) {
    throw new ApiError(httpStatus.BAD_REQUEST, `Rejected (${rejected} kg) is more than net (${net} kg)`);
  }
  const accepted = round(net - rejected);
  const decision =
    accepted <= 0 ? IntakeDecision.REJECTED : rejected > 0 ? IntakeDecision.PARTLY_REJECTED : IntakeDecision.ACCEPTED;
  return { grossKg: gross, tareKg: tare, netKg: net, rejectedKg: rejected, acceptedKg: Math.max(0, accepted), decision };
};

const priceFor = async (tx: Prisma.TransactionClient, gradeId: string | null, at: Date, acceptedKg: number) => {
  const rule = await findPriceRule(tx, gradeId, at);
  if (!rule) return { priceRuleId: null, unitPrice: null, amountDue: 0 };
  const unit = toNum(rule.pricePerKg);
  return { priceRuleId: rule.id, unitPrice: unit, amountDue: Math.round(acceptedKg * unit) };
};

// ===============================
// CREATE — a truck / farmer arrives
// body: { id?, farmerId, storageAreaId?, grossKg, tareKg?, rejectedKg?, rejectReason?,
//         gradeId?, vehicleNumber?, driverName?, bags?, notes?, receivedAt?, manualWeight? }
// (v1 body with only quantityKg still works: gross = quantityKg, tare = 0)
// ===============================

const createIntake = async (data: any, actor: MillActor) => {
  const id = clientId(data.id);

  if (id) {
    const existing = await prisma.palmIntake.findUnique({ where: { id } });
    if (existing) return existing; // already synced
  }

  if (!data.farmerId) {
    throw new ApiError(httpStatus.BAD_REQUEST, "farmerId is required");
  }

  const settings = await getMillSettings();
  const gross = positiveNumber(data.grossKg ?? data.quantityKg, "grossKg");
  const tare = optionalNumber(data.tareKg, "tareKg") ?? 0;
  const rejected = optionalNumber(data.rejectedKg, "rejectedKg") ?? 0;
  const w = computeWeights(gross, tare, rejected, settings.maxGrossKg);

  const rejectReason = cleanText(data.rejectReason, 500);
  if (w.rejectedKg > 0 && !rejectReason) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Write why fruit was rejected (rejectReason)");
  }

  const receivedAt = parseDateOr(data.receivedAt, new Date(), "receivedAt");

  return prisma.$transaction(async (tx) => {
    const farmer = await tx.farmer.findUnique({ where: { id: String(data.farmerId) } });
    if (!farmer) throw new ApiError(httpStatus.NOT_FOUND, "Farmer not found");
    if (!farmer.isActive) throw new ApiError(httpStatus.BAD_REQUEST, "Farmer is inactive");

    let storageAreaId: string | null = null;
    if (w.acceptedKg > 0) {
      if (!data.storageAreaId) throw new ApiError(httpStatus.BAD_REQUEST, "Choose where the accepted fruit is stored");
      const area = await tx.storageArea.findUnique({ where: { id: String(data.storageAreaId) } });
      if (!area || !area.isActive) throw new ApiError(httpStatus.NOT_FOUND, "Active storage area not found");
      storageAreaId = area.id;
    }

    let gradeId: string | null = null;
    if (data.gradeId) {
      const g = await tx.ffbGrade.findUnique({ where: { id: String(data.gradeId) } });
      if (!g || !g.isActive) throw new ApiError(httpStatus.NOT_FOUND, "Grade not found");
      gradeId = g.id;
    }

    const price = await priceFor(tx, gradeId, receivedAt, w.acceptedKg);

    const intake = await tx.palmIntake.create({
      data: {
        ...(id ? { id } : {}),
        intakeNumber: await nextMillNumber(tx, "intake", "INT"),
        farmerId: farmer.id,
        storageAreaId,
        receivedAt,
        vehicleNumber: cleanText(data.vehicleNumber, 30)?.toUpperCase() || null,
        driverName: cleanText(data.driverName, 80),
        ...w,
        remainingKg: w.acceptedKg,
        rejectReason,
        manualWeight: data.manualWeight === undefined ? true : Boolean(data.manualWeight),
        gradeId,
        ...price,
        bags: optionalInt(data.bags, "bags"),
        notes: cleanText(data.notes, 1000),
        status: w.acceptedKg > 0 ? IntakeStatus.STORED : IntakeStatus.USED,
        recordedById: actor.id,
      },
      include: {
        farmer: { select: { id: true, name: true, farmerNumber: true, phone: true, whatsapp: true, language: true } },
        storageArea: { select: { id: true, code: true, name: true } },
        grade: { select: { id: true, code: true, nameEn: true, nameFr: true } },
      },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "CREATE",
        entity: "PalmIntake",
        entityId: intake.id,
        newData: {
          farmer: farmer.name,
          grossKg: w.grossKg,
          tareKg: w.tareKg,
          rejectedKg: w.rejectedKg,
          acceptedKg: w.acceptedKg,
          unitPrice: price.unitPrice,
          amountDue: price.amountDue,
          manualWeight: intake.manualWeight,
        },
      },
    });

    return { ...intake, priceMissing: price.unitPrice === null && w.acceptedKg > 0 };
  });
};

// ===============================
// GET ALL (daily reception register)
// ===============================

const getIntakes = async (
  params: {
    searchTerm?: string;
    farmerId?: string;
    storageAreaId?: string;
    status?: string;
    decision?: string;
    date?: string;
    from?: string;
    to?: string;
    waitingOnly?: boolean;
  },
  options: IPaginationOptions,
) => {
  const { limit, page, skip, sortBy, sortOrder } =
    paginationHelper.calculatePagination(options);

  let receivedAt: Prisma.DateTimeFilter | undefined;
  if (params.date) {
    const r = millDayRange(params.date);
    receivedAt = { gte: r.start, lte: r.end };
  } else if (params.from || params.to) {
    receivedAt = {
      ...(params.from && { gte: millDayRange(params.from).start }),
      ...(params.to && { lte: millDayRange(params.to).end }),
    };
  }

  if (params.status && !(params.status in IntakeStatus)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid status");
  }
  if (params.decision && !(params.decision in IntakeDecision)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid decision");
  }

  const where: Prisma.PalmIntakeWhereInput = {
    ...(params.searchTerm && {
      OR: [
        { intakeNumber: { contains: params.searchTerm, mode: "insensitive" } },
        { vehicleNumber: { contains: params.searchTerm, mode: "insensitive" } },
        { farmer: { name: { contains: params.searchTerm, mode: "insensitive" } } },
        { farmer: { phone: { contains: params.searchTerm } } },
      ],
    }),
    ...(params.farmerId && { farmerId: params.farmerId }),
    ...(params.storageAreaId && { storageAreaId: params.storageAreaId }),
    ...(params.status && { status: params.status as IntakeStatus }),
    ...(params.decision && { decision: params.decision as IntakeDecision }),
    ...(params.waitingOnly && {
      status: { in: [IntakeStatus.STORED, IntakeStatus.PARTLY_USED] },
    }),
    ...(receivedAt && { receivedAt }),
  };

  const orderBy =
    sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
      ? { [sortBy]: sortOrder }
      : { receivedAt: "desc" as const };

  const [data, total, sum] = await Promise.all([
    prisma.palmIntake.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: {
        farmer: { select: { id: true, name: true, farmerNumber: true, phone: true } },
        storageArea: { select: { id: true, code: true, name: true } },
        grade: { select: { id: true, code: true, nameEn: true, nameFr: true } },
        recordedBy: { select: { id: true, name: true } },
      },
    }),
    prisma.palmIntake.count({ where }),
    prisma.palmIntake.aggregate({
      where,
      _sum: { grossKg: true, netKg: true, rejectedKg: true, acceptedKg: true, remainingKg: true, amountDue: true },
    }),
  ]);

  const photoCounts = data.length
    ? await prisma.millPhoto.groupBy({
        by: ["entityId"],
        where: { entityType: "INTAKE", entityId: { in: data.map((d) => d.id) } },
        _count: { _all: true },
      })
    : [];
  const countOf = new Map(photoCounts.map((p) => [p.entityId, p._count._all]));

  const netKg = toNum(sum._sum.netKg);
  const rejectedKg = toNum(sum._sum.rejectedKg);

  return {
    meta: { page, limit, total },
    data: {
      items: data.map((d) => ({ ...d, photoCount: countOf.get(d.id) || 0 })),
      totals: {
        grossKg: toNum(sum._sum.grossKg),
        netKg,
        rejectedKg,
        acceptedKg: toNum(sum._sum.acceptedKg),
        remainingKg: toNum(sum._sum.remainingKg),
        amountDue: toNum(sum._sum.amountDue),
        rejectedPct: netKg ? round((rejectedKg / netKg) * 100, 1) : null,
        quantityKg: toNum(sum._sum.acceptedKg), // v1 name
      },
    },
  };
};

// ===============================
// GET BY ID
// ===============================

const getIntakeById = async (id: string) => {
  const intake = await prisma.palmIntake.findUnique({
    where: { id },
    include: {
      farmer: true,
      storageArea: true,
      grade: true,
      priceRule: { select: { id: true, pricePerKg: true, effectiveFrom: true } },
      recordedBy: { select: { id: true, name: true } },
      batchLinks: {
        include: {
          batch: { select: { id: true, batchNumber: true, status: true } },
        },
      },
    },
  });
  if (!intake) throw new ApiError(httpStatus.NOT_FOUND, "Intake not found");

  const [photos, history] = await Promise.all([
    prisma.millPhoto.findMany({
      where: { entityType: "INTAKE", entityId: id },
      orderBy: { takenAt: "asc" },
    }),
    // every correction, with the original values
    prisma.auditLog.findMany({
      where: { entity: "PalmIntake", entityId: id },
      orderBy: { createdAt: "asc" },
      select: { id: true, action: true, oldData: true, newData: true, reason: true, createdAt: true, userId: true },
    }),
  ]);

  return { ...intake, photos, history };
};

// ===============================
// UPDATE
// - storage / bags / notes / vehicle: reception
// - weights or grade (money changes): OWNER / ADMIN only, reason required,
//   and only while the fruit is untouched in storage
// ===============================

const WEIGHT_FIELDS = ["grossKg", "tareKg", "rejectedKg", "gradeId"] as const;

const updateIntake = async (id: string, payload: any, actor: MillActor) => {
  const touchesMoney = WEIGHT_FIELDS.some((f) => payload[f] !== undefined);
  if (touchesMoney && !isMillAdmin(actor.role)) {
    throw new ApiError(httpStatus.FORBIDDEN, "Only the owner/admin can correct weights or grade");
  }
  const reason = touchesMoney ? requireReason(payload.reason, "a weight correction") : cleanText(payload.reason, 500);
  const settings = touchesMoney ? await getMillSettings() : null;

  return prisma.$transaction(async (tx) => {
    const old = await tx.palmIntake.findUnique({ where: { id } });
    if (!old) throw new ApiError(httpStatus.NOT_FOUND, "Intake not found");

    const data: Prisma.PalmIntakeUncheckedUpdateInput = {};

    if (payload.storageAreaId !== undefined) {
      const area = await tx.storageArea.findUnique({ where: { id: String(payload.storageAreaId) } });
      if (!area || !area.isActive)
        throw new ApiError(httpStatus.NOT_FOUND, "Active storage area not found");
      data.storageAreaId = area.id;
    }

    if (touchesMoney) {
      if (old.status !== IntakeStatus.STORED || toNum(old.remainingKg) !== toNum(old.acceptedKg)) {
        throw new ApiError(httpStatus.CONFLICT, "This fruit is already in processing — weights can no longer change");
      }
      const w = computeWeights(
        payload.grossKg !== undefined ? positiveNumber(payload.grossKg, "grossKg") : toNum(old.grossKg),
        payload.tareKg !== undefined ? optionalNumber(payload.tareKg, "tareKg") ?? 0 : toNum(old.tareKg),
        payload.rejectedKg !== undefined ? optionalNumber(payload.rejectedKg, "rejectedKg") ?? 0 : toNum(old.rejectedKg),
        settings!.maxGrossKg,
      );
      let gradeId = old.gradeId;
      if (payload.gradeId !== undefined) {
        gradeId = payload.gradeId ? String(payload.gradeId) : null;
        if (gradeId && !(await tx.ffbGrade.findUnique({ where: { id: gradeId } })))
          throw new ApiError(httpStatus.NOT_FOUND, "Grade not found");
      }
      const price = await priceFor(tx, gradeId, old.receivedAt, w.acceptedKg);
      Object.assign(data, w, { remainingKg: w.acceptedKg, gradeId, ...price, manualWeight: true });
      if (w.acceptedKg <= 0) data.status = IntakeStatus.USED;
      if (payload.rejectReason !== undefined) data.rejectReason = cleanText(payload.rejectReason, 500);
      if (w.rejectedKg > 0 && !(data.rejectReason ?? old.rejectReason)) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Write why fruit was rejected (rejectReason)");
      }
    } else if (payload.rejectReason !== undefined) {
      data.rejectReason = cleanText(payload.rejectReason, 500);
    }

    if (payload.vehicleNumber !== undefined) data.vehicleNumber = cleanText(payload.vehicleNumber, 30)?.toUpperCase() || null;
    if (payload.driverName !== undefined) data.driverName = cleanText(payload.driverName, 80);
    if (payload.bags !== undefined) data.bags = optionalInt(payload.bags, "bags");
    if (payload.notes !== undefined) data.notes = cleanText(payload.notes, 1000);

    const updated = await tx.palmIntake.update({ where: { id }, data });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: touchesMoney ? "CORRECT_WEIGHT" : "UPDATE",
        entity: "PalmIntake",
        entityId: id,
        oldData: {
          storageAreaId: old.storageAreaId,
          grossKg: toNum(old.grossKg),
          tareKg: toNum(old.tareKg),
          rejectedKg: toNum(old.rejectedKg),
          acceptedKg: toNum(old.acceptedKg),
          gradeId: old.gradeId,
          unitPrice: old.unitPrice === null ? null : toNum(old.unitPrice),
          amountDue: toNum(old.amountDue),
        },
        newData: data as Prisma.InputJsonValue,
        reason,
      },
    });

    return updated;
  });
};

// ===============================
// RECEIPT — in the farmer's language, for WhatsApp / SMS / print
// ===============================

const getIntakeReceipt = async (id: string, langOverride?: Locale) => {
  const intake = await prisma.palmIntake.findUnique({
    where: { id },
    include: { farmer: true, storageArea: true, grade: true },
  });
  if (!intake) throw new ApiError(httpStatus.NOT_FOUND, "Intake not found");

  const lang = langOverride || intake.farmer.language;
  const kg = (v: unknown) => `${qty(toNum(v as any), lang, 1)} kg`;
  const bal = await farmerBalance(intake.farmerId);

  const text = [
    `*${MILL_NAME()}*`,
    `${tr("receipt", lang)} · ${tr("ticket", lang)} ${intake.intakeNumber}`,
    `${tr("farmer", lang)}: ${intake.farmer.name} (${intake.farmer.farmerNumber})`,
    `${tr("date", lang)}: ${dateText(intake.receivedAt, lang)}`,
    ...(intake.vehicleNumber ? [`${tr("vehicle", lang)}: ${intake.vehicleNumber}`] : []),
    `${tr("gross", lang)}: ${kg(intake.grossKg)} · ${tr("tare", lang)}: ${kg(intake.tareKg)}`,
    `${tr("net", lang)}: ${kg(intake.netKg)}`,
    ...(toNum(intake.rejectedKg) > 0
      ? [`${tr("rejected", lang)}: ${kg(intake.rejectedKg)}${intake.rejectReason ? ` (${intake.rejectReason})` : ""}`]
      : []),
    `*${tr("accepted", lang)}: ${kg(intake.acceptedKg)}*`,
    ...(intake.grade ? [`${tr("grade", lang)}: ${lang === Locale.FR ? intake.grade.nameFr : intake.grade.nameEn}`] : []),
    ...(intake.unitPrice
      ? [
          `${tr("price", lang)}: ${money(toNum(intake.unitPrice), lang)}/kg`,
          `*${tr("amountDue", lang)}: ${money(toNum(intake.amountDue), lang)}*`,
        ]
      : []),
    ...(intake.storageArea ? [`${tr("storedIn", lang)}: ${intake.storageArea.code} – ${intake.storageArea.name}`] : []),
    `${tr("balance", lang)}: ${money(bal.balance, lang)}`,
    tr("thanks", lang),
  ].join("\n");

  const target = intake.farmer.whatsapp || intake.farmer.phone;

  return {
    lang,
    text,
    whatsappUrl: whatsappLink(target, text),
    smsUrl: smsLink(intake.farmer.phone, text.replace(/\*/g, "")),
    // structured copy for the printable receipt screen
    ticket: {
      intakeNumber: intake.intakeNumber,
      receivedAt: intake.receivedAt,
      farmer: { name: intake.farmer.name, farmerNumber: intake.farmer.farmerNumber, phone: intake.farmer.phone },
      vehicleNumber: intake.vehicleNumber,
      grossKg: toNum(intake.grossKg),
      tareKg: toNum(intake.tareKg),
      netKg: toNum(intake.netKg),
      rejectedKg: toNum(intake.rejectedKg),
      rejectReason: intake.rejectReason,
      acceptedKg: toNum(intake.acceptedKg),
      manualWeight: intake.manualWeight,
      grade: intake.grade ? { code: intake.grade.code, nameEn: intake.grade.nameEn, nameFr: intake.grade.nameFr } : null,
      unitPrice: intake.unitPrice === null ? null : toNum(intake.unitPrice),
      amountDue: toNum(intake.amountDue),
      storage: intake.storageArea ? `${intake.storageArea.code} – ${intake.storageArea.name}` : null,
      balance: bal.balance,
      millName: MILL_NAME(),
    },
  };
};

export const IntakeServices = {
  createIntake,
  getIntakes,
  getIntakeById,
  updateIntake,
  getIntakeReceipt,
};
