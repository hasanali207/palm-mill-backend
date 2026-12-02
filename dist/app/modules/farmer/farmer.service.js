"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FarmerServices = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const millText_1 = require("../../../helpers/millText");
const supplierPayment_service_1 = require("../supplierPayment/supplierPayment.service");
const SEARCHABLE_FIELDS = [
    "name",
    "phone",
    "whatsapp",
    "farmerNumber",
    "village",
];
const SORTABLE_FIELDS = ["createdAt", "updatedAt", "name", "farmerNumber"];
const asMethod = (v) => {
    const m = String(v || "CASH").toUpperCase();
    if (!(m in client_1.PayMethod))
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "paymentMethod must be CASH, MOBILE_MONEY or BANK");
    return m;
};
// ===============================
// CREATE  (works offline: phone sends its own uuid as `id`)
// ===============================
const createFarmer = async (data, actor) => {
    const id = (0, millHelpers_1.clientId)(data.id);
    if (id) {
        const existing = await prisma_1.default.farmer.findUnique({ where: { id } });
        if (existing)
            return existing; // already synced
    }
    const name = (0, millText_1.cleanText)(data.name, 120);
    if (!name) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Farmer name is required");
    }
    const phone = (0, millText_1.normalizePhone)(data.phone);
    const whatsapp = data.whatsapp ? (0, millText_1.normalizePhone)(data.whatsapp) : null;
    const paymentMethod = asMethod(data.paymentMethod);
    const mobileMoneyNumber = data.mobileMoneyNumber
        ? (0, millText_1.normalizePhone)(data.mobileMoneyNumber)
        : null;
    return prisma_1.default.$transaction(async (tx) => {
        const sameName = await tx.farmer.findFirst({
            where: {
                phone: { endsWith: (0, millText_1.phoneTail)(phone) },
                name: { equals: name, mode: "insensitive" },
            },
        });
        if (sameName) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, `${sameName.name} (${sameName.farmerNumber}) is already registered with this phone`);
        }
        const farmer = await tx.farmer.create({
            data: {
                ...(id ? { id } : {}),
                farmerNumber: await (0, millHelpers_1.nextMillNumber)(tx, "farmer", "FAR"),
                name,
                phone,
                whatsapp,
                village: (0, millText_1.cleanText)(data.village, 120),
                language: (0, millHelpers_1.asLocale)(data.language),
                paymentMethod,
                mobileMoneyProvider: (0, millText_1.cleanText)(data.mobileMoneyProvider, 30),
                mobileMoneyNumber,
                bankAccount: (0, millText_1.cleanText)(data.bankAccount, 120),
                priceAgreement: (0, millText_1.cleanText)(data.priceAgreement, 500),
                notes: (0, millText_1.cleanText)(data.notes, 1000),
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
const getAllFarmers = async (params, options) => {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper_1.paginationHelper.calculatePagination(options);
    const { searchTerm, village, isActive } = params;
    const where = {
        ...(searchTerm && {
            OR: SEARCHABLE_FIELDS.map((field) => ({
                [field]: { contains: searchTerm, mode: "insensitive" },
            })),
        }),
        ...(village && { village: { equals: village, mode: "insensitive" } }),
        ...(isActive !== undefined && { isActive: isActive === "true" }),
    };
    const orderBy = sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
        ? { [sortBy]: sortOrder }
        : { createdAt: "desc" };
    const [result, total] = await Promise.all([
        prisma_1.default.farmer.findMany({
            where,
            skip,
            take: limit,
            orderBy,
            include: { _count: { select: { intakes: true } } },
        }),
        prisma_1.default.farmer.count({ where }),
    ]);
    const ids = result.map((f) => f.id);
    const [photos, balances] = await Promise.all([
        ids.length
            ? prisma_1.default.millPhoto.findMany({
                where: { entityType: "FARMER", entityId: { in: ids } },
                orderBy: { takenAt: "desc" },
                select: { entityId: true, url: true },
            })
            : [],
        ids.length ? (0, supplierPayment_service_1.balancesFor)(ids) : new Map(),
    ]);
    const photoOf = new Map();
    for (const p of photos)
        if (p.entityId && !photoOf.has(p.entityId))
            photoOf.set(p.entityId, p.url);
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
const getFarmerById = async (id) => {
    const farmer = await prisma_1.default.farmer.findUnique({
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
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Farmer not found");
    }
    const [photos, balance] = await Promise.all([
        prisma_1.default.millPhoto.findMany({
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
        (0, supplierPayment_service_1.farmerBalance)(id),
    ]);
    const totals = farmer.intakes.reduce((t, i) => ({
        deliveries: t.deliveries + 1,
        netKg: t.netKg + (0, millHelpers_1.toNum)(i.netKg),
        acceptedKg: t.acceptedKg + (0, millHelpers_1.toNum)(i.acceptedKg),
        rejectedKg: t.rejectedKg + (0, millHelpers_1.toNum)(i.rejectedKg),
    }), { deliveries: 0, netKg: 0, acceptedKg: 0, rejectedKg: 0 });
    return {
        ...farmer,
        totals: {
            ...totals,
            rejectedPct: totals.netKg
                ? (0, millHelpers_1.round)((totals.rejectedKg / totals.netKg) * 100, 1)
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
const getStatement = async (id, params) => {
    const farmer = await prisma_1.default.farmer.findUnique({ where: { id } });
    if (!farmer)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Farmer not found");
    const start = params.from ? (0, millHelpers_1.millDayRange)(params.from).start : null;
    const end = params.to ? (0, millHelpers_1.millDayRange)(params.to).end : null;
    // opening balance = everything before `from`
    let opening = 0;
    if (start) {
        const [due, paid] = await Promise.all([
            prisma_1.default.palmIntake.aggregate({
                where: { farmerId: id, receivedAt: { lt: start } },
                _sum: { amountDue: true },
            }),
            prisma_1.default.supplierPayment.aggregate({
                where: {
                    farmerId: id,
                    status: client_1.SupplierPaymentStatus.APPROVED,
                    paidAt: { lt: start },
                },
                _sum: { amount: true },
            }),
        ]);
        opening = (0, millHelpers_1.toNum)(due._sum.amountDue) - (0, millHelpers_1.toNum)(paid._sum.amount);
    }
    const range = { ...(start && { gte: start }), ...(end && { lte: end }) };
    const [tickets, payments] = await Promise.all([
        prisma_1.default.palmIntake.findMany({
            where: { farmerId: id, ...(start || end ? { receivedAt: range } : {}) },
            orderBy: { receivedAt: "asc" },
            include: { grade: { select: { code: true } } },
        }),
        prisma_1.default.supplierPayment.findMany({
            where: {
                farmerId: id,
                status: { not: client_1.SupplierPaymentStatus.VOID },
                ...(start || end ? { paidAt: range } : {}),
            },
            orderBy: { paidAt: "asc" },
        }),
    ]);
    const lines = [
        ...tickets.map((t) => ({
            at: t.receivedAt,
            kind: "TICKET",
            ref: t.intakeNumber,
            id: t.id,
            detail: `${(0, millHelpers_1.toNum)(t.acceptedKg)} kg${t.grade ? ` · ${t.grade.code}` : ""}${t.unitPrice ? ` × ${(0, millHelpers_1.toNum)(t.unitPrice)}` : ""}`,
            credit: (0, millHelpers_1.toNum)(t.amountDue),
            debit: 0,
        })),
        ...payments.map((p) => ({
            at: p.paidAt,
            kind: p.type,
            ref: p.paymentNumber,
            id: p.id,
            detail: [p.method, p.reference, p.note].filter(Boolean).join(" · "),
            credit: 0,
            debit: p.status === client_1.SupplierPaymentStatus.APPROVED ? (0, millHelpers_1.toNum)(p.amount) : 0,
            pending: p.status === client_1.SupplierPaymentStatus.PENDING,
        })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime());
    let running = opening;
    for (const l of lines) {
        running = (0, millHelpers_1.round)(running + l.credit - l.debit);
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
        opening: (0, millHelpers_1.round)(opening),
        closing: (0, millHelpers_1.round)(running),
        lines,
    };
};
// ===============================
// UPDATE
// ===============================
const updateFarmer = async (id, payload, actor) => {
    return prisma_1.default.$transaction(async (tx) => {
        const old = await tx.farmer.findUnique({ where: { id } });
        if (!old) {
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Farmer not found");
        }
        const data = {};
        if (payload.name !== undefined) {
            const name = (0, millText_1.cleanText)(payload.name, 120);
            if (!name)
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Name cannot be empty");
            data.name = name;
        }
        if (payload.phone !== undefined)
            data.phone = (0, millText_1.normalizePhone)(payload.phone);
        if (payload.whatsapp !== undefined)
            data.whatsapp = payload.whatsapp
                ? (0, millText_1.normalizePhone)(payload.whatsapp)
                : null;
        if (payload.village !== undefined)
            data.village = (0, millText_1.cleanText)(payload.village, 120);
        if (payload.language !== undefined)
            data.language = (0, millHelpers_1.asLocale)(payload.language);
        if (payload.paymentMethod !== undefined)
            data.paymentMethod = asMethod(payload.paymentMethod);
        if (payload.mobileMoneyProvider !== undefined)
            data.mobileMoneyProvider = (0, millText_1.cleanText)(payload.mobileMoneyProvider, 30);
        if (payload.mobileMoneyNumber !== undefined)
            data.mobileMoneyNumber = payload.mobileMoneyNumber
                ? (0, millText_1.normalizePhone)(payload.mobileMoneyNumber)
                : null;
        if (payload.bankAccount !== undefined)
            data.bankAccount = (0, millText_1.cleanText)(payload.bankAccount, 120);
        if (payload.priceAgreement !== undefined)
            data.priceAgreement = (0, millText_1.cleanText)(payload.priceAgreement, 500);
        if (payload.notes !== undefined)
            data.notes = (0, millText_1.cleanText)(payload.notes, 1000);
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
                newData: data,
            },
        });
        return updated;
    });
};
exports.FarmerServices = {
    createFarmer,
    getAllFarmers,
    getFarmerById,
    getStatement,
    updateFarmer,
};
