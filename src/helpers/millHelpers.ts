import { Locale, Prisma, UserRole } from "@prisma/client";
import httpStatus from "http-status";
import ApiError from "../app/errors/ApiErrors";
import prisma from "../shared/prisma";

/* ==========================================================================
   Shared helpers for the palm oil mill modules.

   ENV
     MILL_UTC_OFFSET_MINUTES   default 60  (Cameroon, WAT = UTC+1)
     MILL_TIMEZONE             default Africa/Douala
   ========================================================================== */

export type MillActor = { id: string; role: string };

// ---------------------------------------------------------------- roles

const R = UserRole;
const ADMIN = [R.OWNER, R.ADMIN];

export const MILL_ROLES = {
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
} as const;

export const isMillAdmin = (role: string) => role === R.OWNER || role === R.ADMIN;

// ---------------------------------------------------------------- dates

const OFFSET_MIN = () => Number(process.env.MILL_UTC_OFFSET_MINUTES ?? 60);
export const MILL_TZ = () => process.env.MILL_TIMEZONE || "Africa/Douala";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** id made on the phone (crypto.randomUUID) — lets offline records sync without duplicates */
export const clientId = (value: unknown): string | undefined => {
  if (value === undefined || value === null || value === "") return undefined;
  const id = String(value).trim();
  if (!UUID_RE.test(id)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "id must be a UUID");
  }
  return id.toLowerCase();
};

/** "YYYY-MM-DD" in mill local time for a Date */
export const millDay = (date: Date = new Date()): string => {
  const local = new Date(date.getTime() + OFFSET_MIN() * 60_000);
  return local.toISOString().slice(0, 10);
};

/** UTC start/end of one mill-local day. Accepts "YYYY-MM-DD" (default: today). */
export const millDayRange = (day?: unknown) => {
  const value = typeof day === "string" && day.trim() ? day.trim() : millDay();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "date must be YYYY-MM-DD");
  }
  const start = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime())) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid date");
  }
  start.setTime(start.getTime() - OFFSET_MIN() * 60_000);
  const end = new Date(start.getTime() + 24 * 60 * 60_000 - 1);
  return { day: value, start, end };
};

export const parseDateOr = (value: unknown, fallback: Date, label = "date") => {
  if (value === undefined || value === null || value === "") return fallback;
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) {
    throw new ApiError(httpStatus.BAD_REQUEST, `Invalid ${label}`);
  }
  // a phone with a wrong clock must not write far in the future
  if (d.getTime() > Date.now() + 60 * 60_000) {
    throw new ApiError(httpStatus.BAD_REQUEST, `${label} is in the future`);
  }
  return d;
};

// ---------------------------------------------------------------- numbers

export const positiveNumber = (value: unknown, label: string, allowZero = false) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || (!allowZero && n === 0)) {
    throw new ApiError(httpStatus.BAD_REQUEST, `${label} must be a positive number`);
  }
  return n;
};

export const optionalNumber = (value: unknown, label: string) => {
  if (value === undefined || value === null || value === "") return null;
  return positiveNumber(value, label, true);
};

export const optionalInt = (value: unknown, label: string) => {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) {
    throw new ApiError(httpStatus.BAD_REQUEST, `${label} must be a whole number`);
  }
  return n;
};

export const toNum = (d: Prisma.Decimal | number | null | undefined) =>
  d === null || d === undefined ? 0 : Number(d);

export const round = (n: number, digits = 2) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

/** share as %, null when the base is missing — never guessed */
export const pct = (part: number | null | undefined, whole: number | null | undefined) =>
  part === null || part === undefined || !whole ? null : round((part / whole) * 100, 2);

export const fmt = (n: number, digits = 2) =>
  Number(n.toFixed(digits)).toLocaleString("en-US");

/** 1 200,5 (FR) / 1,200.5 (EN) */
export const qty = (n: number, lang: Locale = Locale.EN, digits = 1) =>
  Number(n.toFixed(digits))
    .toLocaleString(lang === Locale.FR ? "fr-FR" : "en-US", { maximumFractionDigits: digits })
    .replace(/\u202f|\u00a0/g, " ");

/** 12 500 FCFA */
export const money = (n: number, lang: Locale = Locale.FR) =>
  `${Math.round(n).toLocaleString(lang === Locale.FR ? "fr-FR" : "en-US").replace(/ | /g, " ")} FCFA`;

// ---------------------------------------------------------------- numbering

/** FAR-00000001, INT-00000001, MB-00000001, PAY-00000001 … */
export const nextMillNumber = async (
  tx: Prisma.TransactionClient,
  key: string,
  prefix: string,
) => {
  const seq = await tx.millSequence.upsert({
    where: { id: key },
    update: { lastValue: { increment: 1 } },
    create: { id: key, lastValue: 1 },
  });
  return `${prefix}-${String(seq.lastValue).padStart(8, "0")}`;
};

// ---------------------------------------------------------------- settings

export type MillSettings = {
  currency: string;
  massBalanceTolerancePct: number | null;
  maxGrossKg: number;
  deductionNeedsApproval: boolean;
};

const DEFAULT_SETTINGS: MillSettings = {
  currency: "XAF",
  massBalanceTolerancePct: null, // not set = no automatic approval step
  maxGrossKg: 80000,
  deductionNeedsApproval: true,
};

export const getMillSettings = async (
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<MillSettings> => {
  const rows = await db.millSetting.findMany();
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) out[r.key] = r.value;
  return out as MillSettings;
};

// ---------------------------------------------------------------- prices

/** active price for a grade on a date: grade rule first, else the general rule */
export const findPriceRule = async (
  db: Prisma.TransactionClient,
  gradeId: string | null,
  at: Date,
) => {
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
    if (own) return own;
  }
  return db.priceRule.findFirst({
    where: { ...live, gradeId: null },
    orderBy: { effectiveFrom: "desc" },
  });
};

// ---------------------------------------------------------------- language

export const asLocale = (value: unknown, fallback: Locale = Locale.FR): Locale => {
  const v = String(value || "").toUpperCase();
  return v === "EN" ? Locale.EN : v === "FR" ? Locale.FR : fallback;
};

export const userLocale = async (userId: string) => {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { preferredLocale: true } });
  return u?.preferredLocale || Locale.EN;
};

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
} as const;

export type MillText = keyof typeof DICT;

export const tr = (key: MillText, lang: Locale) => DICT[key][lang === Locale.FR ? "FR" : "EN"];

export const dateText = (d: Date, lang: Locale) =>
  d.toLocaleString(lang === Locale.FR ? "fr-FR" : "en-GB", {
    timeZone: MILL_TZ(),
    dateStyle: "medium",
    timeStyle: "short",
  });

// ---------------------------------------------------------------- links

/** wa.me link — the user taps it and WhatsApp opens with the text ready */
export const whatsappLink = (phone: string | null | undefined, text: string) => {
  const digits = String(phone || "").replace(/\D/g, "");
  const msg = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${msg}` : `https://wa.me/?text=${msg}`;
};

/** sms: link for farmers without WhatsApp */
export const smsLink = (phone: string | null | undefined, text: string) =>
  `sms:${String(phone || "").replace(/[^\d+]/g, "")}?body=${encodeURIComponent(text)}`;

// ---------------------------------------------------------------- audit

/** corrections always keep the old value, who, when and why */
export const requireReason = (reason: unknown, what = "this change") => {
  const r = typeof reason === "string" ? reason.trim().slice(0, 500) : "";
  if (!r) throw new ApiError(httpStatus.BAD_REQUEST, `A reason is required for ${what}`);
  return r;
};
