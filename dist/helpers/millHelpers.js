"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireReason = exports.smsLink = exports.whatsappLink = exports.dateText = exports.tr = exports.userLocale = exports.asLocale = exports.findPriceRule = exports.getMillSettings = exports.nextMillNumber = exports.money = exports.qty = exports.fmt = exports.pct = exports.round = exports.toNum = exports.optionalInt = exports.optionalNumber = exports.positiveNumber = exports.parseDateOr = exports.millDayRange = exports.millDay = exports.clientId = exports.MILL_TZ = exports.isMillAdmin = exports.MILL_ROLES = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const ApiErrors_1 = __importDefault(require("../app/errors/ApiErrors"));
const prisma_1 = __importDefault(require("../shared/prisma"));
// ---------------------------------------------------------------- roles
const R = client_1.UserRole;
const ADMIN = [R.OWNER, R.ADMIN];
exports.MILL_ROLES = {
    /** settings, prices, stages, approvals, corrections */
    ADMIN,
    /** weighbridge tickets, farmers */
    RECEPTION: [...ADMIN, R.PRODUCTION_SUPERVISOR, R.RECEPTION_CLERK],
    /** batches, completion */
    PRODUCTION: [...ADMIN, R.PRODUCTION_SUPERVISOR],
    /** stage logs, machine status, pictures */
    OPERATOR: [...ADMIN, R.PRODUCTION_SUPERVISOR, R.MACHINE_OPERATOR],
    /** grading + quality */
    QUALITY: [...ADMIN, R.PRODUCTION_SUPERVISOR, R.QUALITY_OFFICER, R.RECEPTION_CLERK],
    /** supplier payments */
    MONEY: [...ADMIN, R.CASHIER, R.ACCOUNTANT],
    /** anyone who works at the mill can upload a picture */
    PHOTO: [
        ...ADMIN,
        R.PRODUCTION_SUPERVISOR,
        R.RECEPTION_CLERK,
        R.MACHINE_OPERATOR,
        R.QUALITY_OFFICER,
    ],
    /** read-only screens + reports */
    READ: [
        ...ADMIN,
        R.PRODUCTION_SUPERVISOR,
        R.RECEPTION_CLERK,
        R.MACHINE_OPERATOR,
        R.QUALITY_OFFICER,
        R.CASHIER,
        R.ACCOUNTANT,
        R.VIEWER,
    ],
};
const isMillAdmin = (role) => role === R.OWNER || role === R.ADMIN;
exports.isMillAdmin = isMillAdmin;
// ---------------------------------------------------------------- dates
const OFFSET_MIN = () => Number(process.env.MILL_UTC_OFFSET_MINUTES ?? 60);
const MILL_TZ = () => process.env.MILL_TIMEZONE || "Africa/Douala";
exports.MILL_TZ = MILL_TZ;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** id made on the phone (crypto.randomUUID) — lets offline records sync without duplicates */
const clientId = (value) => {
    if (value === undefined || value === null || value === "")
        return undefined;
    const id = String(value).trim();
    if (!UUID_RE.test(id)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "id must be a UUID");
    }
    return id.toLowerCase();
};
exports.clientId = clientId;
/** "YYYY-MM-DD" in mill local time for a Date */
const millDay = (date = new Date()) => {
    const local = new Date(date.getTime() + OFFSET_MIN() * 60_000);
    return local.toISOString().slice(0, 10);
};
exports.millDay = millDay;
/** UTC start/end of one mill-local day. Accepts "YYYY-MM-DD" (default: today). */
const millDayRange = (day) => {
    const value = typeof day === "string" && day.trim() ? day.trim() : (0, exports.millDay)();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "date must be YYYY-MM-DD");
    }
    const start = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(start.getTime())) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid date");
    }
    start.setTime(start.getTime() - OFFSET_MIN() * 60_000);
    const end = new Date(start.getTime() + 24 * 60 * 60_000 - 1);
    return { day: value, start, end };
};
exports.millDayRange = millDayRange;
const parseDateOr = (value, fallback, label = "date") => {
    if (value === undefined || value === null || value === "")
        return fallback;
    const d = new Date(String(value));
    if (Number.isNaN(d.getTime())) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Invalid ${label}`);
    }
    // a phone with a wrong clock must not write far in the future
    if (d.getTime() > Date.now() + 60 * 60_000) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `${label} is in the future`);
    }
    return d;
};
exports.parseDateOr = parseDateOr;
// ---------------------------------------------------------------- numbers
const positiveNumber = (value, label, allowZero = false) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || (!allowZero && n === 0)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `${label} must be a positive number`);
    }
    return n;
};
exports.positiveNumber = positiveNumber;
const optionalNumber = (value, label) => {
    if (value === undefined || value === null || value === "")
        return null;
    return (0, exports.positiveNumber)(value, label, true);
};
exports.optionalNumber = optionalNumber;
const optionalInt = (value, label) => {
    if (value === undefined || value === null || value === "")
        return null;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `${label} must be a whole number`);
    }
    return n;
};
exports.optionalInt = optionalInt;
const toNum = (d) => d === null || d === undefined ? 0 : Number(d);
exports.toNum = toNum;
const round = (n, digits = 2) => {
    const f = 10 ** digits;
    return Math.round(n * f) / f;
};
exports.round = round;
/** share as %, null when the base is missing — never guessed */
const pct = (part, whole) => part === null || part === undefined || !whole ? null : (0, exports.round)((part / whole) * 100, 2);
exports.pct = pct;
const fmt = (n, digits = 2) => Number(n.toFixed(digits)).toLocaleString("en-US");
exports.fmt = fmt;
/** 1 200,5 (FR) / 1,200.5 (EN) */
const qty = (n, lang = client_1.Locale.EN, digits = 1) => Number(n.toFixed(digits))
    .toLocaleString(lang === client_1.Locale.FR ? "fr-FR" : "en-US", { maximumFractionDigits: digits })
    .replace(/\u202f|\u00a0/g, " ");
exports.qty = qty;
/** 12 500 FCFA */
const money = (n, lang = client_1.Locale.FR) => `${Math.round(n).toLocaleString(lang === client_1.Locale.FR ? "fr-FR" : "en-US").replace(/ | /g, " ")} FCFA`;
exports.money = money;
// ---------------------------------------------------------------- numbering
/** FAR-00000001, INT-00000001, MB-00000001, PAY-00000001 … */
const nextMillNumber = async (tx, key, prefix) => {
    const seq = await tx.millSequence.upsert({
        where: { id: key },
        update: { lastValue: { increment: 1 } },
        create: { id: key, lastValue: 1 },
    });
    return `${prefix}-${String(seq.lastValue).padStart(8, "0")}`;
};
exports.nextMillNumber = nextMillNumber;
const DEFAULT_SETTINGS = {
    currency: "XAF",
    massBalanceTolerancePct: null, // not set = no automatic approval step
    maxGrossKg: 80000,
    deductionNeedsApproval: true,
};
const getMillSettings = async (db = prisma_1.default) => {
    const rows = await db.millSetting.findMany();
    const out = { ...DEFAULT_SETTINGS };
    for (const r of rows)
        out[r.key] = r.value;
    return out;
};
exports.getMillSettings = getMillSettings;
// ---------------------------------------------------------------- prices
/** active price for a grade on a date: grade rule first, else the general rule */
const findPriceRule = async (db, gradeId, at) => {
    const live = {
        isActive: true,
        effectiveFrom: { lte: at },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: at } }],
    };
    if (gradeId) {
        const own = await db.priceRule.findFirst({
            where: { ...live, gradeId },
            orderBy: { effectiveFrom: "desc" },
        });
        if (own)
            return own;
    }
    return db.priceRule.findFirst({
        where: { ...live, gradeId: null },
        orderBy: { effectiveFrom: "desc" },
    });
};
exports.findPriceRule = findPriceRule;
// ---------------------------------------------------------------- language
const asLocale = (value, fallback = client_1.Locale.FR) => {
    const v = String(value || "").toUpperCase();
    return v === "EN" ? client_1.Locale.EN : v === "FR" ? client_1.Locale.FR : fallback;
};
exports.asLocale = asLocale;
const userLocale = async (userId) => {
    const u = await prisma_1.default.user.findUnique({ where: { id: userId }, select: { preferredLocale: true } });
    return u?.preferredLocale || client_1.Locale.EN;
};
exports.userLocale = userLocale;
/** tiny dictionary for texts the server writes (receipts, WhatsApp report) */
const DICT = {
    receipt: { EN: "Receipt", FR: "Reçu" },
    ticket: { EN: "Ticket", FR: "Ticket" },
    farmer: { EN: "Supplier", FR: "Fournisseur" },
    date: { EN: "Date", FR: "Date" },
    vehicle: { EN: "Vehicle", FR: "Véhicule" },
    gross: { EN: "Gross", FR: "Brut" },
    tare: { EN: "Tare", FR: "Tare" },
    net: { EN: "Net", FR: "Net" },
    rejected: { EN: "Rejected", FR: "Rejeté" },
    accepted: { EN: "Accepted", FR: "Accepté" },
    grade: { EN: "Grade", FR: "Qualité" },
    price: { EN: "Price", FR: "Prix" },
    amountDue: { EN: "Amount due", FR: "Montant dû" },
    balance: { EN: "Balance due to you", FR: "Solde en votre faveur" },
    storedIn: { EN: "Stored in", FR: "Stocké dans" },
    thanks: { EN: "Thank you.", FR: "Merci." },
    paid: { EN: "Payment received", FR: "Paiement reçu" },
    advance: { EN: "Advance received", FR: "Avance reçue" },
    deduction: { EN: "Deduction", FR: "Déduction" },
    method: { EN: "Method", FR: "Mode" },
    reference: { EN: "Reference", FR: "Référence" },
    dailyReport: { EN: "Daily report", FR: "Rapport journalier" },
    ffbIn: { EN: "FFB received", FR: "Régimes reçus" },
    fromSuppliers: { EN: "supplier(s)", FR: "fournisseur(s)" },
    cpo: { EN: "Crude oil (CPO)", FR: "Huile brute (CPO)" },
    oer: { EN: "OER", FR: "Taux d'extraction" },
    kernel: { EN: "Palm kernel", FR: "Palmistes" },
    batches: { EN: "Batches worked / closed", FR: "Lots travaillés / clôturés" },
    machines: { EN: "Machines", FR: "Machines" },
    ran: { EN: "ran", FR: "marche" },
    down: { EN: "down", FR: "arrêt" },
    problems: { EN: "Problems", FR: "Problèmes" },
    pictures: { EN: "picture(s) today", FR: "photo(s) aujourd'hui" },
    payable: { EN: "Owed to suppliers", FR: "Dû aux fournisseurs" },
    paidToday: { EN: "Paid today", FR: "Payé aujourd'hui" },
    CASH: { EN: "Cash", FR: "Espèces" },
    MOBILE_MONEY: { EN: "Mobile money", FR: "Mobile money" },
    BANK: { EN: "Bank", FR: "Banque" },
};
const tr = (key, lang) => DICT[key][lang === client_1.Locale.FR ? "FR" : "EN"];
exports.tr = tr;
const dateText = (d, lang) => d.toLocaleString(lang === client_1.Locale.FR ? "fr-FR" : "en-GB", {
    timeZone: (0, exports.MILL_TZ)(),
    dateStyle: "medium",
    timeStyle: "short",
});
exports.dateText = dateText;
// ---------------------------------------------------------------- links
/** wa.me link — the user taps it and WhatsApp opens with the text ready */
const whatsappLink = (phone, text) => {
    const digits = String(phone || "").replace(/\D/g, "");
    const msg = encodeURIComponent(text);
    return digits ? `https://wa.me/${digits}?text=${msg}` : `https://wa.me/?text=${msg}`;
};
exports.whatsappLink = whatsappLink;
/** sms: link for farmers without WhatsApp */
const smsLink = (phone, text) => `sms:${String(phone || "").replace(/[^\d+]/g, "")}?body=${encodeURIComponent(text)}`;
exports.smsLink = smsLink;
// ---------------------------------------------------------------- audit
/** corrections always keep the old value, who, when and why */
const requireReason = (reason, what = "this change") => {
    const r = typeof reason === "string" ? reason.trim().slice(0, 500) : "";
    if (!r)
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `A reason is required for ${what}`);
    return r;
};
exports.requireReason = requireReason;
