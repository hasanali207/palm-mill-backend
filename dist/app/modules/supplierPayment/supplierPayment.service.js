"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SupplierPaymentServices = exports.farmerBalance = exports.balancesFor = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const millText_1 = require("../../../helpers/millText");
const MILL_NAME = () => process.env.MILL_NAME || "Palm Oil Mill";
const asType = (v) => {
    const t = String(v || "").toUpperCase();
    if (!(t in client_1.SupplierPaymentType))
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "type must be PAYMENT, ADVANCE or DEDUCTION");
    return t;
};
const asMethod = (v) => {
    const m = String(v || "CASH").toUpperCase();
    if (!(m in client_1.PayMethod))
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "method must be CASH, MOBILE_MONEY or BANK");
    return m;
};
// ===============================
// BALANCES
// owed to farmer = Σ amountDue (tickets) − Σ approved payments/advances/deductions
// positive = the mill owes the farmer; negative = farmer has an advance to work off
// ===============================
const balancesFor = async (farmerIds) => {
    const whereFarmer = farmerIds ? { farmerId: { in: farmerIds } } : {};
    const [due, paid] = await Promise.all([
        prisma_1.default.palmIntake.groupBy({
            by: ["farmerId"],
            where: whereFarmer,
            _sum: { amountDue: true, acceptedKg: true },
        }),
        prisma_1.default.supplierPayment.groupBy({
            by: ["farmerId", "type"],
            where: { ...whereFarmer, status: client_1.SupplierPaymentStatus.APPROVED },
            _sum: { amount: true },
        }),
    ]);
    const out = new Map();
    const row = (id) => {
        if (!out.has(id))
            out.set(id, { earned: 0, paid: 0, advances: 0, deductions: 0, balance: 0, acceptedKg: 0 });
        return out.get(id);
    };
    for (const d of due) {
        const r = row(d.farmerId);
        r.earned = (0, millHelpers_1.toNum)(d._sum.amountDue);
        r.acceptedKg = (0, millHelpers_1.toNum)(d._sum.acceptedKg);
    }
    for (const p of paid) {
        const r = row(p.farmerId);
        const a = (0, millHelpers_1.toNum)(p._sum.amount);
        if (p.type === client_1.SupplierPaymentType.PAYMENT)
            r.paid += a;
        else if (p.type === client_1.SupplierPaymentType.ADVANCE)
            r.advances += a;
        else
            r.deductions += a;
    }
    for (const r of out.values())
        r.balance = (0, millHelpers_1.round)(r.earned - r.paid - r.advances - r.deductions);
    return out;
};
exports.balancesFor = balancesFor;
const farmerBalance = async (farmerId) => (await (0, exports.balancesFor)([farmerId])).get(farmerId) || {
    earned: 0,
    paid: 0,
    advances: 0,
    deductions: 0,
    balance: 0,
    acceptedKg: 0,
};
exports.farmerBalance = farmerBalance;
// ===============================
// CREATE
// body: { id?, farmerId, type, method?, amount, reference?, note?, paidAt?, intakeId? }
// ===============================
const createPayment = async (data, actor) => {
    const id = (0, millHelpers_1.clientId)(data.id);
    if (id) {
        const existing = await prisma_1.default.supplierPayment.findUnique({ where: { id } });
        if (existing)
            return existing;
    }
    if (!data.farmerId)
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "farmerId is required");
    const type = asType(data.type);
    const amount = (0, millHelpers_1.positiveNumber)(data.amount, "amount");
    const method = asMethod(data.method);
    const paidAt = (0, millHelpers_1.parseDateOr)(data.paidAt, new Date(), "paidAt");
    const note = (0, millText_1.cleanText)(data.note, 500);
    if (type === client_1.SupplierPaymentType.DEDUCTION && !note) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Write what the deduction is for (note)");
    }
    if (method !== client_1.PayMethod.CASH && type !== client_1.SupplierPaymentType.DEDUCTION && !(0, millText_1.cleanText)(data.reference, 100)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Mobile money / bank needs the transaction reference");
    }
    const settings = await (0, millHelpers_1.getMillSettings)();
    const needsApproval = type === client_1.SupplierPaymentType.DEDUCTION && settings.deductionNeedsApproval && !(0, millHelpers_1.isMillAdmin)(actor.role);
    return prisma_1.default.$transaction(async (tx) => {
        const farmer = await tx.farmer.findUnique({ where: { id: String(data.farmerId) } });
        if (!farmer)
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Supplier not found");
        if (data.intakeId) {
            const t = await tx.palmIntake.findUnique({ where: { id: String(data.intakeId) } });
            if (!t || t.farmerId !== farmer.id)
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Ticket is not from this supplier");
        }
        const p = await tx.supplierPayment.create({
            data: {
                ...(id ? { id } : {}),
                paymentNumber: await (0, millHelpers_1.nextMillNumber)(tx, "payment", "PAY"),
                farmerId: farmer.id,
                type,
                method,
                amount,
                reference: (0, millText_1.cleanText)(data.reference, 100),
                note,
                paidAt,
                intakeId: data.intakeId ? String(data.intakeId) : null,
                status: needsApproval ? client_1.SupplierPaymentStatus.PENDING : client_1.SupplierPaymentStatus.APPROVED,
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
const getPayments = async (params, options) => {
    const { limit, page, skip } = paginationHelper_1.paginationHelper.calculatePagination(options);
    let paidAt;
    if (params.date) {
        const r = (0, millHelpers_1.millDayRange)(params.date);
        paidAt = { gte: r.start, lte: r.end };
    }
    else if (params.from || params.to) {
        paidAt = {
            ...(params.from && { gte: (0, millHelpers_1.millDayRange)(params.from).start }),
            ...(params.to && { lte: (0, millHelpers_1.millDayRange)(params.to).end }),
        };
    }
    const where = {
        ...(params.farmerId && { farmerId: params.farmerId }),
        ...(params.type && { type: asType(params.type) }),
        ...(params.status && params.status in client_1.SupplierPaymentStatus && { status: params.status }),
        ...(paidAt && { paidAt }),
    };
    const [items, total, sums] = await Promise.all([
        prisma_1.default.supplierPayment.findMany({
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
        prisma_1.default.supplierPayment.count({ where }),
        prisma_1.default.supplierPayment.groupBy({
            by: ["type"],
            where: { ...where, status: client_1.SupplierPaymentStatus.APPROVED },
            _sum: { amount: true },
        }),
    ]);
    const sumOf = (t) => (0, millHelpers_1.toNum)(sums.find((s) => s.type === t)?._sum.amount);
    return {
        meta: { page, limit, total },
        data: {
            items,
            totals: {
                payments: sumOf(client_1.SupplierPaymentType.PAYMENT),
                advances: sumOf(client_1.SupplierPaymentType.ADVANCE),
                deductions: sumOf(client_1.SupplierPaymentType.DEDUCTION),
            },
        },
    };
};
// ===============================
// APPROVE / VOID  (owner, admin)
// ===============================
const approvePayment = async (id, actor) => prisma_1.default.$transaction(async (tx) => {
    const p = await tx.supplierPayment.findUnique({ where: { id } });
    if (!p)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Payment not found");
    if (p.status === client_1.SupplierPaymentStatus.APPROVED)
        return p;
    if (p.status === client_1.SupplierPaymentStatus.VOID)
        throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Payment is void");
    const upd = await tx.supplierPayment.update({
        where: { id },
        data: { status: client_1.SupplierPaymentStatus.APPROVED, approvedById: actor.id, approvedAt: new Date() },
    });
    await tx.auditLog.create({
        data: { userId: actor.id, action: "APPROVE", entity: "SupplierPayment", entityId: id, oldData: { status: p.status }, newData: { status: upd.status } },
    });
    return upd;
});
/** nothing is deleted: a wrong payment becomes VOID with a reason */
const voidPayment = async (id, reason, actor) => {
    const why = (0, millHelpers_1.requireReason)(reason, "voiding a payment");
    return prisma_1.default.$transaction(async (tx) => {
        const p = await tx.supplierPayment.findUnique({ where: { id } });
        if (!p)
            throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Payment not found");
        if (p.status === client_1.SupplierPaymentStatus.VOID)
            return p;
        const upd = await tx.supplierPayment.update({ where: { id }, data: { status: client_1.SupplierPaymentStatus.VOID, voidReason: why } });
        await tx.auditLog.create({
            data: {
                userId: actor.id,
                action: "VOID",
                entity: "SupplierPayment",
                entityId: id,
                oldData: { status: p.status, amount: (0, millHelpers_1.toNum)(p.amount) },
                newData: { status: client_1.SupplierPaymentStatus.VOID },
                reason: why,
            },
        });
        return upd;
    });
};
// ===============================
// PAYABLES — every supplier the mill still owes (or who has an advance)
// ===============================
const getPayables = async (params) => {
    const balances = await (0, exports.balancesFor)();
    const ids = [...balances.keys()];
    const farmers = ids.length
        ? await prisma_1.default.farmer.findMany({
            where: {
                id: { in: ids },
                ...(params.searchTerm && { name: { contains: params.searchTerm, mode: "insensitive" } }),
            },
            select: { id: true, name: true, farmerNumber: true, phone: true, whatsapp: true, paymentMethod: true, mobileMoneyNumber: true },
        })
        : [];
    const rows = farmers
        .map((f) => ({ farmer: f, ...balances.get(f.id) }))
        .filter((r) => (params.onlyOwed ? r.balance > 0 : r.balance !== 0))
        .sort((a, b) => b.balance - a.balance);
    return {
        items: rows,
        totals: {
            owedToSuppliers: (0, millHelpers_1.round)(rows.filter((r) => r.balance > 0).reduce((s, r) => s + r.balance, 0)),
            advancesOutstanding: (0, millHelpers_1.round)(rows.filter((r) => r.balance < 0).reduce((s, r) => s - r.balance, 0)),
        },
    };
};
// ===============================
// RECEIPT for the farmer (his language)
// ===============================
const getPaymentReceipt = async (id) => {
    const p = await prisma_1.default.supplierPayment.findUnique({ where: { id }, include: { farmer: true } });
    if (!p)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Payment not found");
    const lang = p.farmer.language;
    const bal = await (0, exports.farmerBalance)(p.farmerId);
    const title = p.type === client_1.SupplierPaymentType.PAYMENT ? (0, millHelpers_1.tr)("paid", lang) : p.type === client_1.SupplierPaymentType.ADVANCE ? (0, millHelpers_1.tr)("advance", lang) : (0, millHelpers_1.tr)("deduction", lang);
    const text = [
        `*${MILL_NAME()}*`,
        `${title} · ${p.paymentNumber}`,
        `${(0, millHelpers_1.tr)("farmer", lang)}: ${p.farmer.name} (${p.farmer.farmerNumber})`,
        `${(0, millHelpers_1.tr)("date", lang)}: ${(0, millHelpers_1.dateText)(p.paidAt, lang)}`,
        `*${(0, millHelpers_1.money)((0, millHelpers_1.toNum)(p.amount), lang)}*`,
        `${(0, millHelpers_1.tr)("method", lang)}: ${(0, millHelpers_1.tr)(p.method, lang)}${p.reference ? ` · ${(0, millHelpers_1.tr)("reference", lang)} ${p.reference}` : ""}`,
        ...(p.note ? [p.note] : []),
        ...(p.status === client_1.SupplierPaymentStatus.APPROVED ? [`${(0, millHelpers_1.tr)("balance", lang)}: ${(0, millHelpers_1.money)(bal.balance, lang)}`] : []),
        (0, millHelpers_1.tr)("thanks", lang),
    ].join("\n");
    return {
        text,
        whatsappUrl: (0, millHelpers_1.whatsappLink)(p.farmer.whatsapp || p.farmer.phone, text),
        smsUrl: (0, millHelpers_1.smsLink)(p.farmer.phone, text.replace(/\*/g, "")),
    };
};
exports.SupplierPaymentServices = {
    createPayment,
    getPayments,
    approvePayment,
    voidPayment,
    getPayables,
    getPaymentReceipt,
};
