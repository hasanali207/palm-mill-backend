import {
  PayMethod,
  Prisma,
  SupplierPaymentStatus,
  SupplierPaymentType,
} from "@prisma/client";
import httpStatus from "http-status";
import {
  asLocale,
  clientId,
  MillActor,
  millDayRange,
  nextMillNumber,
  round,
  toNum,
} from "../../../helpers/millHelpers";
import { paginationHelper } from "../../../helpers/paginationHelper";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import { IPaginationOptions } from "../../interfaces/pagination";
import {
  cleanText,
  normalizePhone,
  phoneTail,
} from "../../../helpers/millText";
import {
  balancesFor,
  farmerBalance,
} from "../supplierPayment/supplierPayment.service";

const SEARCHABLE_FIELDS = [
  "name",
  "phone",
  "whatsapp",
  "farmerNumber",
  "village",
] as const;
const SORTABLE_FIELDS = ["createdAt", "updatedAt", "name", "farmerNumber"];

const asMethod = (v: unknown): PayMethod => {
  const m = String(v || "CASH").toUpperCase();
  if (!(m in PayMethod))
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "paymentMethod must be CASH, MOBILE_MONEY or BANK",
    );
  return m as PayMethod;
};

// ===============================
// CREATE  (works offline: phone sends its own uuid as `id`)
// ===============================

const createFarmer = async (data: any, actor: MillActor) => {
  const id = clientId(data.id);

  if (id) {
    const existing = await prisma.farmer.findUnique({ where: { id } });
    if (existing) return existing; // already synced
  }

  const name = cleanText(data.name, 120);
  if (!name) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Farmer name is required");
  }

  const phone = normalizePhone(data.phone);
  const whatsapp = data.whatsapp ? normalizePhone(data.whatsapp) : null;
  const paymentMethod = asMethod(data.paymentMethod);
  const mobileMoneyNumber = data.mobileMoneyNumber
    ? normalizePhone(data.mobileMoneyNumber)
    : null;

  return prisma.$transaction(async (tx) => {
    const sameName = await tx.farmer.findFirst({
      where: {
        phone: { endsWith: phoneTail(phone) },
        name: { equals: name, mode: "insensitive" },
      },
    });
    if (sameName) {
      throw new ApiError(
        httpStatus.CONFLICT,
        `${sameName.name} (${sameName.farmerNumber}) is already registered with this phone`,
      );
    }

    const farmer = await tx.farmer.create({
      data: {
        ...(id ? { id } : {}),
        farmerNumber: await nextMillNumber(tx, "farmer", "FAR"),
        name,
        phone,
        whatsapp,
        village: cleanText(data.village, 120),
        language: asLocale(data.language),
        paymentMethod,
        mobileMoneyProvider: cleanText(data.mobileMoneyProvider, 30),
        mobileMoneyNumber,
        bankAccount: cleanText(data.bankAccount, 120),
        priceAgreement: cleanText(data.priceAgreement, 500),
        notes: cleanText(data.notes, 1000),
        createdById: actor.id,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "CREATE",
        entity: "Farmer",
        entityId: farmer.id,
        newData: { name: farmer.name, phone: farmer.phone },
      },
    });

    return farmer;
  });
};

// ===============================
// GET ALL  (with balance)
// ===============================

const getAllFarmers = async (
  params: { searchTerm?: string; village?: string; isActive?: string },
  options: IPaginationOptions,
) => {
  const { limit, page, skip, sortBy, sortOrder } =
    paginationHelper.calculatePagination(options);

  const { searchTerm, village, isActive } = params;

  const where: Prisma.FarmerWhereInput = {
    ...(searchTerm && {
      OR: SEARCHABLE_FIELDS.map((field) => ({
        [field]: { contains: searchTerm, mode: "insensitive" },
      })) as Prisma.FarmerWhereInput[],
    }),
    ...(village && { village: { equals: village, mode: "insensitive" } }),
    ...(isActive !== undefined && { isActive: isActive === "true" }),
  };

  const orderBy =
    sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
      ? { [sortBy]: sortOrder }
      : { createdAt: "desc" as const };

  const [result, total] = await Promise.all([
    prisma.farmer.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: { _count: { select: { intakes: true } } },
    }),
    prisma.farmer.count({ where }),
  ]);

  const ids = result.map((f) => f.id);
  const [photos, balances] = await Promise.all([
    ids.length
      ? prisma.millPhoto.findMany({
          where: { entityType: "FARMER", entityId: { in: ids } },
          orderBy: { takenAt: "desc" },
          select: { entityId: true, url: true },
        })
      : [],
    ids.length ? balancesFor(ids) : new Map(),
  ]);
  const photoOf = new Map<string, string>();
  for (const p of photos)
    if (p.entityId && !photoOf.has(p.entityId)) photoOf.set(p.entityId, p.url);

  return {
    meta: { page, limit, total },
    data: result.map((f) => ({
      ...f,
      photoUrl: photoOf.get(f.id) || null,
      balance: balances.get(f.id)?.balance || 0,
    })),
  };
};

// ===============================
// GET BY ID  (profile + deliveries + payments + balance + pictures)
// ===============================

const getFarmerById = async (id: string) => {
  const farmer = await prisma.farmer.findUnique({
    where: { id },
    include: {
      createdBy: { select: { id: true, name: true } },
      intakes: {
        orderBy: { receivedAt: "desc" },
        take: 100,
        include: {
          storageArea: { select: { id: true, code: true, name: true } },
          grade: {
            select: { id: true, code: true, nameEn: true, nameFr: true },
          },
        },
      },
      payments: {
        orderBy: { paidAt: "desc" },
        take: 100,
        include: { recordedBy: { select: { id: true, name: true } } },
      },
    },
  });

  if (!farmer) {
    throw new ApiError(httpStatus.NOT_FOUND, "Farmer not found");
  }

  const [photos, balance] = await Promise.all([
    prisma.millPhoto.findMany({
      where: {
        OR: [
          { entityType: "FARMER", entityId: id },
          {
            entityType: "INTAKE",
            entityId: { in: farmer.intakes.map((i) => i.id) },
          },
        ],
      },
      orderBy: { takenAt: "desc" },
    }),
    farmerBalance(id),
  ]);

  const totals = farmer.intakes.reduce(
    (t, i) => ({
      deliveries: t.deliveries + 1,
      netKg: t.netKg + toNum(i.netKg),
      acceptedKg: t.acceptedKg + toNum(i.acceptedKg),
      rejectedKg: t.rejectedKg + toNum(i.rejectedKg),
    }),
    { deliveries: 0, netKg: 0, acceptedKg: 0, rejectedKg: 0 },
  );

  return {
    ...farmer,
    totals: {
      ...totals,
      rejectedPct: totals.netKg
        ? round((totals.rejectedKg / totals.netKg) * 100, 1)
        : null,
      totalKg: totals.acceptedKg, // v1 name, kept for old screens
    },
    balance,
    photos,
  };
};

// ===============================
// STATEMENT — tickets and payments in date order with running balance
// ===============================

const getStatement = async (
  id: string,
  params: { from?: string; to?: string },
) => {
  const farmer = await prisma.farmer.findUnique({ where: { id } });
  if (!farmer) throw new ApiError(httpStatus.NOT_FOUND, "Farmer not found");

  const start = params.from ? millDayRange(params.from).start : null;
  const end = params.to ? millDayRange(params.to).end : null;

  // opening balance = everything before `from`
  let opening = 0;
  if (start) {
    const [due, paid] = await Promise.all([
      prisma.palmIntake.aggregate({
        where: { farmerId: id, receivedAt: { lt: start } },
        _sum: { amountDue: true },
      }),
      prisma.supplierPayment.aggregate({
        where: {
          farmerId: id,
          status: SupplierPaymentStatus.APPROVED,
          paidAt: { lt: start },
        },
        _sum: { amount: true },
      }),
    ]);
    opening = toNum(due._sum.amountDue) - toNum(paid._sum.amount);
  }

  const range = { ...(start && { gte: start }), ...(end && { lte: end }) };

  const [tickets, payments] = await Promise.all([
    prisma.palmIntake.findMany({
      where: { farmerId: id, ...(start || end ? { receivedAt: range } : {}) },
      orderBy: { receivedAt: "asc" },
      include: { grade: { select: { code: true } } },
    }),
    prisma.supplierPayment.findMany({
      where: {
        farmerId: id,
        status: { not: SupplierPaymentStatus.VOID },
        ...(start || end ? { paidAt: range } : {}),
      },
      orderBy: { paidAt: "asc" },
    }),
  ]);

  type Line = {
    at: Date;
    kind: "TICKET" | SupplierPaymentType;
    ref: string;
    id: string;
    detail: string;
    credit: number; // the mill owes more
    debit: number; // the mill owes less
    pending?: boolean;
    balance?: number;
  };

  const lines: Line[] = [
    ...tickets.map((t) => ({
      at: t.receivedAt,
      kind: "TICKET" as const,
      ref: t.intakeNumber,
      id: t.id,
      detail: `${toNum(t.acceptedKg)} kg${t.grade ? ` · ${t.grade.code}` : ""}${t.unitPrice ? ` × ${toNum(t.unitPrice)}` : ""}`,
      credit: toNum(t.amountDue),
      debit: 0,
    })),
    ...payments.map((p) => ({
      at: p.paidAt,
      kind: p.type,
      ref: p.paymentNumber,
      id: p.id,
      detail: [p.method, p.reference, p.note].filter(Boolean).join(" · "),
      credit: 0,
      debit: p.status === SupplierPaymentStatus.APPROVED ? toNum(p.amount) : 0,
      pending: p.status === SupplierPaymentStatus.PENDING,
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());

  let running = opening;
  for (const l of lines) {
    running = round(running + l.credit - l.debit);
    l.balance = running;
  }

  return {
    farmer: {
      id: farmer.id,
      name: farmer.name,
      farmerNumber: farmer.farmerNumber,
      phone: farmer.phone,
      language: farmer.language,
    },
    from: params.from || null,
    to: params.to || null,
    opening: round(opening),
    closing: round(running),
    lines,
  };
};

// ===============================
// UPDATE
// ===============================

const updateFarmer = async (id: string, payload: any, actor: MillActor) => {
  return prisma.$transaction(async (tx) => {
    const old = await tx.farmer.findUnique({ where: { id } });
    if (!old) {
      throw new ApiError(httpStatus.NOT_FOUND, "Farmer not found");
    }

    const data: Prisma.FarmerUncheckedUpdateInput = {};

    if (payload.name !== undefined) {
      const name = cleanText(payload.name, 120);
      if (!name)
        throw new ApiError(httpStatus.BAD_REQUEST, "Name cannot be empty");
      data.name = name;
    }
    if (payload.phone !== undefined) data.phone = normalizePhone(payload.phone);
    if (payload.whatsapp !== undefined)
      data.whatsapp = payload.whatsapp
        ? normalizePhone(payload.whatsapp)
        : null;
    if (payload.village !== undefined)
      data.village = cleanText(payload.village, 120);
    if (payload.language !== undefined)
      data.language = asLocale(payload.language);
    if (payload.paymentMethod !== undefined)
      data.paymentMethod = asMethod(payload.paymentMethod);
    if (payload.mobileMoneyProvider !== undefined)
      data.mobileMoneyProvider = cleanText(payload.mobileMoneyProvider, 30);
    if (payload.mobileMoneyNumber !== undefined)
      data.mobileMoneyNumber = payload.mobileMoneyNumber
        ? normalizePhone(payload.mobileMoneyNumber)
        : null;
    if (payload.bankAccount !== undefined)
      data.bankAccount = cleanText(payload.bankAccount, 120);
    if (payload.priceAgreement !== undefined)
      data.priceAgreement = cleanText(payload.priceAgreement, 500);
    if (payload.notes !== undefined)
      data.notes = cleanText(payload.notes, 1000);
    if (payload.isActive !== undefined)
      data.isActive = Boolean(payload.isActive);

    const updated = await tx.farmer.update({ where: { id }, data });

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "UPDATE",
        entity: "Farmer",
        entityId: id,
        oldData: {
          name: old.name,
          phone: old.phone,
          whatsapp: old.whatsapp,
          village: old.village,
          paymentMethod: old.paymentMethod,
          mobileMoneyNumber: old.mobileMoneyNumber,
          bankAccount: old.bankAccount,
          isActive: old.isActive,
        },
        newData: data as Prisma.InputJsonValue,
      },
    });

    return updated;
  });
};

export const FarmerServices = {
  createFarmer,
  getAllFarmers,
  getFarmerById,
  getStatement,
  updateFarmer,
};
