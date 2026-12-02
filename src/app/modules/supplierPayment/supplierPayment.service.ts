import {
  SupplierPaymentStatus,
  PayMethod,
  Prisma,
  SupplierPaymentType,
} from "@prisma/client";
import httpStatus from "http-status";
import {
  clientId,
  dateText,
  getMillSettings,
  isMillAdmin,
  MillActor,
  millDayRange,
  money,
  nextMillNumber,
  parseDateOr,
  positiveNumber,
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

const MILL_NAME = () => process.env.MILL_NAME || "Palm Oil Mill";

const asType = (v: unknown): SupplierPaymentType => {
  const t = String(v || "").toUpperCase();
  if (!(t in SupplierPaymentType)) throw new ApiError(httpStatus.BAD_REQUEST, "type must be PAYMENT, ADVANCE or DEDUCTION");
  return t as SupplierPaymentType;
};

const asMethod = (v: unknown): PayMethod => {
  const m = String(v || "CASH").toUpperCase();
  if (!(m in PayMethod)) throw new ApiError(httpStatus.BAD_REQUEST, "method must be CASH, MOBILE_MONEY or BANK");
  return m as PayMethod;
};

// ===============================
// BALANCES
// owed to farmer = Σ amountDue (tickets) − Σ approved payments/advances/deductions
// positive = the mill owes the farmer; negative = farmer has an advance to work off
// ===============================

export const balancesFor = async (farmerIds?: string[]) => {
  const whereFarmer = farmerIds ? { farmerId: { in: farmerIds } } : {};

  const [due, paid] = await Promise.all([
    prisma.palmIntake.groupBy({
      by: ["farmerId"],
      where: whereFarmer,
      _sum: { amountDue: true, acceptedKg: true },
    }),
    prisma.supplierPayment.groupBy({
      by: ["farmerId", "type"],
      where: { ...whereFarmer, status: SupplierPaymentStatus.APPROVED },
      _sum: { amount: true },
    }),
  ]);

  const out = new Map<string, { earned: number; paid: number; advances: number; deductions: number; balance: number; acceptedKg: number }>();
  const row = (id: string) => {
    if (!out.has(id)) out.set(id, { earned: 0, paid: 0, advances: 0, deductions: 0, balance: 0, acceptedKg: 0 });
    return out.get(id)!;
  };
  for (const d of due) {
    const r = row(d.farmerId);
    r.earned = toNum(d._sum.amountDue);
    r.acceptedKg = toNum(d._sum.acceptedKg);
  }
  for (const p of paid) {
    const r = row(p.farmerId);
    const a = toNum(p._sum.amount);
    if (p.type === SupplierPaymentType.PAYMENT) r.paid += a;
    else if (p.type === SupplierPaymentType.ADVANCE) r.advances += a;
    else r.deductions += a;
  }
  for (const r of out.values()) r.balance = round(r.earned - r.paid - r.advances - r.deductions);
  return out;
};

export const farmerBalance = async (farmerId: string) =>
  (await balancesFor([farmerId])).get(farmerId) || {
    earned: 0,
    paid: 0,
    advances: 0,
    deductions: 0,
    balance: 0,
    acceptedKg: 0,
  };

// ===============================
// CREATE
// body: { id?, farmerId, type, method?, amount, reference?, note?, paidAt?, intakeId? }
// ===============================

const createPayment = async (data: any, actor: MillActor) => {
  const id = clientId(data.id);
  if (id) {
    const existing = await prisma.supplierPayment.findUnique({ where: { id } });
    if (existing) return existing;
  }

  if (!data.farmerId) throw new ApiError(httpStatus.BAD_REQUEST, "farmerId is required");
  const type = asType(data.type);
  const amount = positiveNumber(data.amount, "amount");
  const method = asMethod(data.method);
  const paidAt = parseDateOr(data.paidAt, new Date(), "paidAt");
  const note = cleanText(data.note, 500);

  if (type === SupplierPaymentType.DEDUCTION && !note) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Write what the deduction is for (note)");
  }
  if (method !== PayMethod.CASH && type !== SupplierPaymentType.DEDUCTION && !cleanText(data.reference, 100)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Mobile money / bank needs the transaction reference");
  }

  const settings = await getMillSettings();
  const needsApproval =
    type === SupplierPaymentType.DEDUCTION && settings.deductionNeedsApproval && !isMillAdmin(actor.role);

  return prisma.$transaction(async (tx) => {
    const farmer = await tx.farmer.findUnique({ where: { id: String(data.farmerId) } });
    if (!farmer) throw new ApiError(httpStatus.NOT_FOUND, "Supplier not found");

    if (data.intakeId) {
      const t = await tx.palmIntake.findUnique({ where: { id: String(data.intakeId) } });
      if (!t || t.farmerId !== farmer.id) throw new ApiError(httpStatus.BAD_REQUEST, "Ticket is not from this supplier");
    }

    const p = await tx.supplierPayment.create({
      data: {
        ...(id ? { id } : {}),
        paymentNumber: await nextMillNumber(tx, "payment", "PAY"),
        farmerId: farmer.id,
        type,
        method,
        amount,
        reference: cleanText(data.reference, 100),
        note,
        paidAt,
        intakeId: data.intakeId ? String(data.intakeId) : null,
        status: needsApproval ? SupplierPaymentStatus.PENDING : SupplierPaymentStatus.APPROVED,
        recordedById: actor.id,
        ...(!needsApproval && { approvedById: actor.id, approvedAt: new Date() }),
      },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "CREATE",
        entity: "SupplierPayment",
        entityId: p.id,
        newData: { farmer: farmer.name, type, method, amount, status: p.status },
      },
    });

    return p;
  });
};

// ===============================
// LIST
// ===============================

const getPayments = async (
  params: { farmerId?: string; type?: string; status?: string; date?: string; from?: string; to?: string },
  options: IPaginationOptions,
) => {
  const { limit, page, skip } = paginationHelper.calculatePagination(options);

  let paidAt: Prisma.DateTimeFilter | undefined;
  if (params.date) {
    const r = millDayRange(params.date);
    paidAt = { gte: r.start, lte: r.end };
  } else if (params.from || params.to) {
    paidAt = {
      ...(params.from && { gte: millDayRange(params.from).start }),
      ...(params.to && { lte: millDayRange(params.to).end }),
    };
  }

  const where: Prisma.SupplierPaymentWhereInput = {
    ...(params.farmerId && { farmerId: params.farmerId }),
    ...(params.type && { type: asType(params.type) }),
    ...(params.status && params.status in SupplierPaymentStatus && { status: params.status as SupplierPaymentStatus }),
    ...(paidAt && { paidAt }),
  };

  const [items, total, sums] = await Promise.all([
    prisma.supplierPayment.findMany({
      where,
      skip,
      take: limit,
      orderBy: { paidAt: "desc" },
      include: {
        farmer: { select: { id: true, name: true, farmerNumber: true, phone: true } },
        recordedBy: { select: { id: true, name: true } },
        approvedBy: { select: { id: true, name: true } },
      },
    }),
    prisma.supplierPayment.count({ where }),
    prisma.supplierPayment.groupBy({
      by: ["type"],
      where: { ...where, status: SupplierPaymentStatus.APPROVED },
      _sum: { amount: true },
    }),
  ]);

  const sumOf = (t: SupplierPaymentType) => toNum(sums.find((s) => s.type === t)?._sum.amount);

  return {
    meta: { page, limit, total },
    data: {
      items,
      totals: {
        payments: sumOf(SupplierPaymentType.PAYMENT),
        advances: sumOf(SupplierPaymentType.ADVANCE),
        deductions: sumOf(SupplierPaymentType.DEDUCTION),
      },
    },
  };
};

// ===============================
// APPROVE / VOID  (owner, admin)
// ===============================

const approvePayment = async (id: string, actor: MillActor) =>
  prisma.$transaction(async (tx) => {
    const p = await tx.supplierPayment.findUnique({ where: { id } });
    if (!p) throw new ApiError(httpStatus.NOT_FOUND, "Payment not found");
    if (p.status === SupplierPaymentStatus.APPROVED) return p;
    if (p.status === SupplierPaymentStatus.VOID) throw new ApiError(httpStatus.CONFLICT, "Payment is void");
    const upd = await tx.supplierPayment.update({
      where: { id },
      data: { status: SupplierPaymentStatus.APPROVED, approvedById: actor.id, approvedAt: new Date() },
    });
    await tx.auditLog.create({
      data: { userId: actor.id, action: "APPROVE", entity: "SupplierPayment", entityId: id, oldData: { status: p.status }, newData: { status: upd.status } },
    });
    return upd;
  });

/** nothing is deleted: a wrong payment becomes VOID with a reason */
const voidPayment = async (id: string, reason: unknown, actor: MillActor) => {
  const why = requireReason(reason, "voiding a payment");
  return prisma.$transaction(async (tx) => {
    const p = await tx.supplierPayment.findUnique({ where: { id } });
    if (!p) throw new ApiError(httpStatus.NOT_FOUND, "Payment not found");
    if (p.status === SupplierPaymentStatus.VOID) return p;
    const upd = await tx.supplierPayment.update({ where: { id }, data: { status: SupplierPaymentStatus.VOID, voidReason: why } });
    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "VOID",
        entity: "SupplierPayment",
        entityId: id,
        oldData: { status: p.status, amount: toNum(p.amount) },
        newData: { status: SupplierPaymentStatus.VOID },
        reason: why,
      },
    });
    return upd;
  });
};

// ===============================
// PAYABLES — every supplier the mill still owes (or who has an advance)
// ===============================

const getPayables = async (params: { onlyOwed?: boolean; searchTerm?: string }) => {
  const balances = await balancesFor();
  const ids = [...balances.keys()];
  const farmers = ids.length
    ? await prisma.farmer.findMany({
        where: {
          id: { in: ids },
          ...(params.searchTerm && { name: { contains: params.searchTerm, mode: "insensitive" } }),
        },
        select: { id: true, name: true, farmerNumber: true, phone: true, whatsapp: true, paymentMethod: true, mobileMoneyNumber: true },
      })
    : [];

  const rows = farmers
    .map((f) => ({ farmer: f, ...balances.get(f.id)! }))
    .filter((r) => (params.onlyOwed ? r.balance > 0 : r.balance !== 0))
    .sort((a, b) => b.balance - a.balance);

  return {
    items: rows,
    totals: {
      owedToSuppliers: round(rows.filter((r) => r.balance > 0).reduce((s, r) => s + r.balance, 0)),
      advancesOutstanding: round(rows.filter((r) => r.balance < 0).reduce((s, r) => s - r.balance, 0)),
    },
  };
};

// ===============================
// RECEIPT for the farmer (his language)
// ===============================

const getPaymentReceipt = async (id: string) => {
  const p = await prisma.supplierPayment.findUnique({ where: { id }, include: { farmer: true } });
  if (!p) throw new ApiError(httpStatus.NOT_FOUND, "Payment not found");
  const lang = p.farmer.language;
  const bal = await farmerBalance(p.farmerId);

  const title =
    p.type === SupplierPaymentType.PAYMENT ? tr("paid", lang) : p.type === SupplierPaymentType.ADVANCE ? tr("advance", lang) : tr("deduction", lang);

  const text = [
    `*${MILL_NAME()}*`,
    `${title} · ${p.paymentNumber}`,
    `${tr("farmer", lang)}: ${p.farmer.name} (${p.farmer.farmerNumber})`,
    `${tr("date", lang)}: ${dateText(p.paidAt, lang)}`,
    `*${money(toNum(p.amount), lang)}*`,
    `${tr("method", lang)}: ${tr(p.method, lang)}${p.reference ? ` · ${tr("reference", lang)} ${p.reference}` : ""}`,
    ...(p.note ? [p.note] : []),
    ...(p.status === SupplierPaymentStatus.APPROVED ? [`${tr("balance", lang)}: ${money(bal.balance, lang)}`] : []),
    tr("thanks", lang),
  ].join("\n");

  return {
    text,
    whatsappUrl: whatsappLink(p.farmer.whatsapp || p.farmer.phone, text),
    smsUrl: smsLink(p.farmer.phone, text.replace(/\*/g, "")),
  };
};

export const SupplierPaymentServices = {
  createPayment,
  getPayments,
  approvePayment,
  voidPayment,
  getPayables,
  getPaymentReceipt,
};
