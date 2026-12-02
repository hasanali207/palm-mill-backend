import {
  Locale,
  Prisma,
  QuoteSource,
  QuoteStatus,
  UserRole,
  VerificationChannel,
} from "@prisma/client";
import httpStatus from "http-status";

import { paginationHelper } from "../../../helpers/paginationHelper";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import { IPaginationOptions } from "../../interfaces/pagination";
import { ClientServices } from "../Client/client.services";
import { OrderServices } from "../Order/order.services";
import { availableChannels, OtpSender, type OtpChannel } from "./otp.sender";
import {
  MAX_ITEMS,
  MAX_QUANTITY,
  MAX_TEXT,
  OPEN_STATUSES,
  OTP_MAX_ATTEMPTS,
  OTP_MAX_PER_DESTINATION_PER_HOUR,
  OTP_MAX_PER_IP_PER_HOUR,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  QUOTE_SEARCHABLE_FIELDS,
  QUOTE_SEQUENCE_ID,
  QUOTE_SORTABLE_FIELDS,
  STATUS_TRANSITIONS,
  VERIFICATION_TOKEN_TTL_MS,
} from "./quoteRequest.constant";
import {
  assertSmsCapable,
  cleanText,
  generateOtp,
  generateToken,
  hashOtp,
  hashToken,
  maskDestination,
  normalizeEmail,
  normalizePhone,
  phoneTail,
  safeEqualHex,
} from "./quoteRequest.utils";

type Actor = { id: string; role: UserRole };
type RequestMeta = { ip?: string | null; userAgent?: string | null };

const HOUR = 60 * 60 * 1000;
const isSalesRep = (actor: Actor) =>
  actor.role === UserRole.SALES_REPRESENTATIVE;
const toLocale = (value: unknown): Locale =>
  String(value ?? "").toUpperCase() === "EN" ? Locale.EN : Locale.FR;

const quoteInclude = {
  items: {
    include: {
      blockType: {
        select: { id: true, name: true, size: true, defaultUnitPrice: true },
      },
    },
  },
  assignedTo: { select: { id: true, name: true, email: true } },
  client: { select: { id: true, name: true, clientNumber: true, phone: true } },
  order: { select: { id: true, orderNumber: true, status: true } },
} satisfies Prisma.QuoteRequestInclude;

// =====================================================================
// PUBLIC — price list for the website
// =====================================================================

const getPublicBlockTypes = async () =>
  prisma.blockType.findMany({
    where: { isActive: true },
    orderBy: { defaultUnitPrice: "asc" },
    select: {
      id: true,
      name: true,
      size: true,
      defaultUnitPrice: true,
      curingDays: true,
    },
  });

// =====================================================================
// PUBLIC — which verification methods the website should show
// =====================================================================

const getOtpChannels = () => {
  const c = availableChannels();
  return {
    ...c,
    // WhatsApp first when it's set up, otherwise SMS
    default: c.WHATSAPP ? "WHATSAPP" : c.PHONE ? "PHONE" : "EMAIL",
  };
};

// =====================================================================
// PUBLIC — step 1: send a verification code (WhatsApp, SMS or email)
// =====================================================================

const sendOtp = async (
  payload: { channel?: string; destination?: string; locale?: string },
  meta: RequestMeta,
) => {
  const channel = String(payload.channel ?? "").toUpperCase() as OtpChannel;

  if (!["WHATSAPP", "PHONE", "EMAIL"].includes(channel)) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "channel must be WHATSAPP, PHONE or EMAIL",
    );
  }

  if (!availableChannels()[channel]) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      channel === "WHATSAPP"
        ? "WhatsApp verification is not available yet. Please use SMS."
        : "This verification method is not available. Please choose another.",
    );
  }

  const isPhoneChannel = channel !== "EMAIL";

  const destination = isPhoneChannel
    ? normalizePhone(payload.destination)
    : normalizeEmail(payload.destination);

  // WhatsApp and SMS both need a mobile number
  if (isPhoneChannel) assertSmsCapable(destination);

  const now = Date.now();
  const hourAgo = new Date(now - HOUR);

  // ---- abuse limits ----
  const [last, perDestination, perIp] = await Promise.all([
    prisma.quoteVerification.findFirst({
      where: { destination },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    prisma.quoteVerification.count({
      where: { destination, createdAt: { gte: hourAgo } },
    }),
    meta.ip
      ? prisma.quoteVerification.count({
          where: { ipAddress: meta.ip, createdAt: { gte: hourAgo } },
        })
      : Promise.resolve(0),
  ]);

  if (last && now - last.createdAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
    const wait = Math.ceil(
      (OTP_RESEND_COOLDOWN_MS - (now - last.createdAt.getTime())) / 1000,
    );
    throw new ApiError(
      httpStatus.TOO_MANY_REQUESTS,
      `Please wait ${wait}s before requesting a new code`,
    );
  }
  if (perDestination >= OTP_MAX_PER_DESTINATION_PER_HOUR) {
    throw new ApiError(
      httpStatus.TOO_MANY_REQUESTS,
      "Too many codes requested for this contact. Try again in an hour.",
    );
  }
  if (perIp >= OTP_MAX_PER_IP_PER_HOUR) {
    throw new ApiError(
      httpStatus.TOO_MANY_REQUESTS,
      "Too many requests. Please try again later.",
    );
  }

  const code = generateOtp();

  const record = await prisma.quoteVerification.create({
    data: {
      channel: channel as VerificationChannel,
      destination,
      codeHash: hashOtp(destination, code),
      expiresAt: new Date(now + OTP_TTL_MS),
      ipAddress: meta.ip ?? null,
    },
  });

  try {
    await OtpSender.sendCode(
      channel,
      destination,
      code,
      toLocale(payload.locale),
    );
  } catch (error) {
    console.error("OTP send failed:", error);
    // don't count a code the customer never received
    await prisma.quoteVerification
      .delete({ where: { id: record.id } })
      .catch(() => {});
    throw new ApiError(
      httpStatus.BAD_GATEWAY,
      channel === "WHATSAPP"
        ? "We could not send the WhatsApp message. Try SMS instead."
        : channel === "PHONE"
          ? "We could not send the SMS. Check the number or try email instead."
          : "We could not send the email. Check the address or try your phone instead.",
    );
  }

  return {
    verificationId: record.id,
    channel,
    sentTo: maskDestination(channel, destination),
    expiresInSeconds: OTP_TTL_MS / 1000,
    resendInSeconds: OTP_RESEND_COOLDOWN_MS / 1000,
    // handy while testing locally — never enabled in production
    ...(process.env.NODE_ENV !== "production" &&
      process.env.OTP_DEV_ECHO === "true" && { devCode: code }),
  };
};

// =====================================================================
// PUBLIC — step 2: check the code, hand out a one-time form token
// =====================================================================

const verifyOtp = async (payload: {
  verificationId?: string;
  code?: string;
}) => {
  const verificationId = String(payload.verificationId ?? "").trim();
  const code = String(payload.code ?? "").replace(/\D/g, "");

  if (!verificationId || !code) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "verificationId and code are required",
    );
  }

  const record = await prisma.quoteVerification.findUnique({
    where: { id: verificationId },
  });

  if (!record) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Invalid verification. Request a new code.",
    );
  }
  if (record.verifiedAt) {
    throw new ApiError(
      httpStatus.CONFLICT,
      "This code was already used. Request a new one.",
    );
  }
  if (record.expiresAt.getTime() < Date.now()) {
    throw new ApiError(
      httpStatus.GONE,
      "The code has expired. Request a new one.",
    );
  }

  // count the attempt atomically (stops parallel brute force)
  const attempt = await prisma.quoteVerification.updateMany({
    where: {
      id: record.id,
      verifiedAt: null,
      attempts: { lt: OTP_MAX_ATTEMPTS },
    },
    data: { attempts: { increment: 1 } },
  });

  if (attempt.count === 0) {
    throw new ApiError(
      httpStatus.TOO_MANY_REQUESTS,
      "Too many wrong attempts. Request a new code.",
    );
  }

  if (!safeEqualHex(record.codeHash, hashOtp(record.destination, code))) {
    const left = OTP_MAX_ATTEMPTS - (record.attempts + 1);
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      left > 0
        ? `Incorrect code. ${left} attempt(s) left.`
        : "Incorrect code. Request a new one.",
    );
  }

  const token = generateToken();
  const marked = await prisma.quoteVerification.updateMany({
    where: { id: record.id, verifiedAt: null },
    data: {
      verifiedAt: new Date(),
      tokenHash: hashToken(token),
      tokenExpiresAt: new Date(Date.now() + VERIFICATION_TOKEN_TTL_MS),
    },
  });

  if (marked.count === 0) {
    throw new ApiError(
      httpStatus.CONFLICT,
      "This code was already used. Request a new one.",
    );
  }

  return {
    verificationToken: token,
    channel: record.channel,
    expiresInSeconds: VERIFICATION_TOKEN_TTL_MS / 1000,
  };
};

// =====================================================================
// PUBLIC — step 3: submit the quote request (needs a verification token)
// =====================================================================

type ItemInput = {
  blockTypeId?: string;
  blockSize?: string;
  quantity?: unknown;
};

const resolveItems = async (payload: any) => {
  // the website can send one block type or a list
  const raw: ItemInput[] = Array.isArray(payload.items)
    ? payload.items
    : payload.blockTypeId || payload.blockSize
      ? [
          {
            blockTypeId: payload.blockTypeId,
            blockSize: payload.blockSize,
            quantity: payload.quantity,
          },
        ]
      : [];

  if (raw.length === 0) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Please choose at least one block type",
    );
  }
  if (raw.length > MAX_ITEMS) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      `Maximum ${MAX_ITEMS} block types per request`,
    );
  }

  const blockTypes = await prisma.blockType.findMany({
    where: { isActive: true },
    select: { id: true, size: true },
  });

  const items = raw.map((item) => {
    const match = blockTypes.find(
      (b) =>
        (item.blockTypeId && b.id === item.blockTypeId) ||
        (item.blockSize && b.size === String(item.blockSize).toUpperCase()),
    );
    if (!match) {
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        "Unknown or unavailable block type",
      );
    }

    let quantity: number | null = null;
    if (
      item.quantity !== undefined &&
      item.quantity !== null &&
      item.quantity !== ""
    ) {
      quantity = Number(item.quantity);
      if (
        !Number.isInteger(quantity) ||
        quantity <= 0 ||
        quantity > MAX_QUANTITY
      ) {
        throw new ApiError(
          httpStatus.BAD_REQUEST,
          "Quantity must be a positive whole number",
        );
      }
    }
    return { blockTypeId: match.id, quantity };
  });

  if (new Set(items.map((i) => i.blockTypeId)).size !== items.length) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Each block type can only appear once",
    );
  }

  return items;
};

/** Active sales rep with the fewest open requests (simple load balancing). */
const pickSalesRep = async (tx: Prisma.TransactionClient) => {
  const reps = await tx.user.findMany({
    where: { role: UserRole.SALES_REPRESENTATIVE, isActive: true },
    select: { id: true, email: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  if (reps.length === 0) return null;

  const load = await tx.quoteRequest.groupBy({
    by: ["assignedToId"],
    where: {
      assignedToId: { in: reps.map((r) => r.id) },
      status: { in: OPEN_STATUSES },
    },
    _count: { _all: true },
  });
  const count = (id: string) =>
    load.find((l) => l.assignedToId === id)?._count._all ?? 0;

  return reps.reduce((best, rep) =>
    count(rep.id) < count(best.id) ? rep : best,
  );
};

const nextRequestNumber = async (tx: Prisma.TransactionClient) => {
  const seq = await tx.quoteSequence.upsert({
    where: { id: QUOTE_SEQUENCE_ID },
    create: { id: QUOTE_SEQUENCE_ID, lastValue: 1 },
    update: { lastValue: { increment: 1 } },
  });
  return `QR-${String(seq.lastValue).padStart(8, "0")}`;
};

const createQuoteRequest = async (payload: any, meta: RequestMeta) => {
  // Honeypot: a hidden "website" field real users never fill.
  if (payload?.website) {
    return { requestNumber: null, status: QuoteStatus.NEW };
  }

  const fullName = cleanText(payload.fullName, 120);
  if (!fullName || fullName.length < 2) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Please enter your full name");
  }

  const phone = normalizePhone(payload.phone);
  const email = payload.email ? normalizeEmail(payload.email) : null;
  const whatsapp = payload.whatsapp ? normalizePhone(payload.whatsapp) : null;
  const city = cleanText(payload.city, 120);
  const deliveryAddress = cleanText(payload.deliveryAddress, 500);
  const projectDetails = cleanText(payload.projectDetails, MAX_TEXT);
  const locale = toLocale(payload.locale);
  const items = await resolveItems(payload);

  const idempotencyKey = payload.idempotencyKey
    ? String(payload.idempotencyKey).slice(0, 100)
    : null;

  if (idempotencyKey) {
    const existing = await prisma.quoteRequest.findUnique({
      where: { idempotencyKey },
      select: { requestNumber: true, status: true, createdAt: true },
    });
    if (existing) return existing;
  }

  // ---- verification token ----
  const rawToken = String(payload.verificationToken ?? "").trim();
  if (!rawToken) {
    throw new ApiError(
      httpStatus.UNAUTHORIZED,
      "Please verify your phone or email before sending the request",
    );
  }

  const verification = await prisma.quoteVerification.findUnique({
    where: { tokenHash: hashToken(rawToken) },
  });

  if (
    !verification ||
    !verification.verifiedAt ||
    verification.consumedAt ||
    !verification.tokenExpiresAt ||
    verification.tokenExpiresAt.getTime() < Date.now()
  ) {
    throw new ApiError(
      httpStatus.UNAUTHORIZED,
      "Your verification has expired. Please verify again.",
    );
  }

  // the verified contact must be the one written on the form
  // WhatsApp and SMS both prove the phone number
  const verifiedMatches =
    verification.channel === VerificationChannel.EMAIL
      ? verification.destination === email
      : verification.destination === phone;

  if (!verifiedMatches) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      verification.channel === VerificationChannel.EMAIL
        ? "The email does not match the verified email"
        : "The phone number does not match the verified number",
    );
  }

  // filled inside the transaction, used for the notification afterwards
  const assigned: { email: string | null } = { email: null };

  const created = await prisma
    .$transaction(async (tx) => {
      // single use: only one request can consume this token
      const consumed = await tx.quoteVerification.updateMany({
        where: { id: verification.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      if (consumed.count === 0) {
        throw new ApiError(
          httpStatus.CONFLICT,
          "This verification was already used",
        );
      }

      const rep = await pickSalesRep(tx);
      assigned.email = rep?.email ?? null;

      return tx.quoteRequest.create({
        data: {
          requestNumber: await nextRequestNumber(tx),
          idempotencyKey,
          fullName,
          phone,
          whatsapp,
          email,
          city,
          deliveryAddress,
          projectDetails,
          locale,
          source: QuoteSource.WEBSITE,
          verifiedChannel: verification.channel,
          verifiedAt: verification.verifiedAt,
          assignedToId: rep?.id ?? null,
          ipAddress: meta.ip ?? null,
          userAgent: meta.userAgent?.slice(0, 300) ?? null,
          items: { create: items },
        },
        include: {
          items: {
            include: { blockType: { select: { name: true, size: true } } },
          },
        },
      });
    })
    .catch(async (error) => {
      // same idempotency key sent twice at the same moment
      if (
        idempotencyKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const existing = await prisma.quoteRequest.findUnique({
          where: { idempotencyKey },
        });
        if (existing) return { ...existing, items: [] };
      }
      throw error;
    });

  // ---- notifications (never block or fail the request) ----
  const summary = created.items
    .map(
      (i) =>
        `${i.blockType.name} (${i.blockType.size})${i.quantity ? ` × ${i.quantity}` : ""}`,
    )
    .join(", ");

  void OtpSender.sendReceipt(
    verification.channel as OtpChannel,
    verification.destination,
    created.requestNumber,
    locale,
  ).catch((e) => console.error("Quote receipt failed:", e));

  if (assigned.email) {
    void OtpSender.notifyStaff(assigned.email, {
      requestNumber: created.requestNumber,
      fullName,
      phone,
      summary: summary || "see dashboard",
    }).catch((e) => console.error("Staff notification failed:", e));
  }

  // only what the customer needs to see
  return {
    requestNumber: created.requestNumber,
    status: created.status,
    createdAt: created.createdAt,
  };
};

// =====================================================================
// STAFF — list / summary / details
// =====================================================================

const scopeWhere = (actor: Actor): Prisma.QuoteRequestWhereInput =>
  isSalesRep(actor) ? { assignedToId: actor.id } : {};

const getQuoteRequests = async (
  params: {
    searchTerm?: string;
    status?: string;
    source?: string;
    assignedToId?: string;
    from?: string;
    to?: string;
  },
  options: IPaginationOptions,
  actor: Actor,
) => {
  const { page, limit, skip, sortBy, sortOrder } =
    paginationHelper.calculatePagination(options);

  const and: Prisma.QuoteRequestWhereInput[] = [scopeWhere(actor)];

  if (params.searchTerm) {
    and.push({
      OR: QUOTE_SEARCHABLE_FIELDS.map((field) => ({
        [field]: { contains: params.searchTerm, mode: "insensitive" },
      })),
    });
  }
  if (params.status) {
    const statuses = String(params.status)
      .split(",")
      .filter((s) =>
        (Object.values(QuoteStatus) as string[]).includes(s),
      ) as QuoteStatus[];
    if (statuses.length) and.push({ status: { in: statuses } });
  }
  if (
    params.source &&
    (Object.values(QuoteSource) as string[]).includes(params.source)
  ) {
    and.push({ source: params.source as QuoteSource });
  }
  if (params.assignedToId && !isSalesRep(actor)) {
    and.push({
      assignedToId:
        params.assignedToId === "unassigned" ? null : params.assignedToId,
    });
  }
  if (params.from || params.to) {
    const range: Prisma.DateTimeFilter = {};
    if (params.from) {
      const d = new Date(params.from);
      if (Number.isNaN(d.getTime()))
        throw new ApiError(400, "Invalid from date");
      d.setHours(0, 0, 0, 0);
      range.gte = d;
    }
    if (params.to) {
      const d = new Date(params.to);
      if (Number.isNaN(d.getTime())) throw new ApiError(400, "Invalid to date");
      d.setHours(23, 59, 59, 999);
      range.lte = d;
    }
    and.push({ createdAt: range });
  }

  const where: Prisma.QuoteRequestWhereInput = { AND: and };
  const orderBy =
    sortBy && QUOTE_SORTABLE_FIELDS.includes(sortBy)
      ? { [sortBy]: sortOrder === "asc" ? "asc" : "desc" }
      : { createdAt: "desc" as const };

  const [data, total] = await Promise.all([
    prisma.quoteRequest.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: quoteInclude,
    }),
    prisma.quoteRequest.count({ where }),
  ]);

  return {
    meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
    data,
  };
};

const getSummary = async (actor: Actor) => {
  const grouped = await prisma.quoteRequest.groupBy({
    by: ["status"],
    where: scopeWhere(actor),
    _count: { _all: true },
  });

  const byStatus = Object.fromEntries(
    Object.values(QuoteStatus).map((s) => [
      s,
      grouped.find((g) => g.status === s)?._count._all ?? 0,
    ]),
  ) as Record<QuoteStatus, number>;

  return {
    total: Object.values(byStatus).reduce((a, b) => a + b, 0),
    open: OPEN_STATUSES.reduce((sum, s) => sum + byStatus[s], 0),
    byStatus,
  };
};

const getById = async (id: string, actor: Actor) => {
  const quote = await prisma.quoteRequest.findUnique({
    where: { id },
    include: quoteInclude,
  });
  if (!quote)
    throw new ApiError(httpStatus.NOT_FOUND, "Quote request not found");
  if (isSalesRep(actor) && quote.assignedToId !== actor.id) {
    throw new ApiError(
      httpStatus.FORBIDDEN,
      "You cannot access this quote request",
    );
  }
  return quote;
};

// =====================================================================
// STAFF — assign to a sales rep (owner / admin)
// =====================================================================

const assign = async (id: string, salesRepId: string | null, actor: Actor) => {
  const quote = await prisma.quoteRequest.findUnique({ where: { id } });
  if (!quote)
    throw new ApiError(httpStatus.NOT_FOUND, "Quote request not found");
  if (quote.status === QuoteStatus.CONVERTED) {
    throw new ApiError(
      httpStatus.CONFLICT,
      "Converted requests cannot be reassigned",
    );
  }

  if (salesRepId) {
    const rep = await prisma.user.findUnique({
      where: { id: salesRepId },
      select: { role: true, isActive: true },
    });
    if (!rep || rep.role !== UserRole.SALES_REPRESENTATIVE || !rep.isActive) {
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        "Choose an active sales representative",
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.quoteRequest.update({
      where: { id },
      data: { assignedToId: salesRepId },
      include: quoteInclude,
    });
    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "ASSIGN_QUOTE",
        entity: "QuoteRequest",
        entityId: id,
        oldData: { assignedToId: quote.assignedToId },
        newData: { assignedToId: salesRepId },
      },
    });
    return updated;
  });
};

// =====================================================================
// STAFF — change status
// =====================================================================

const updateStatus = async (
  id: string,
  payload: { status?: string; reason?: string },
  actor: Actor,
) => {
  const next = String(payload.status ?? "").toUpperCase() as QuoteStatus;
  if (
    !(Object.values(QuoteStatus) as string[]).includes(next) ||
    next === QuoteStatus.CONVERTED
  ) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "status must be CONTACTED, QUOTED, REJECTED, SPAM or NEW (use /convert to create an order)",
    );
  }

  const reason = cleanText(payload.reason, 500);
  if (next === QuoteStatus.REJECTED && !reason) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "A reason is required to reject a request",
    );
  }

  const quote = await getById(id, actor);

  if (!STATUS_TRANSITIONS[quote.status].includes(next)) {
    throw new ApiError(
      httpStatus.CONFLICT,
      `Cannot change status from ${quote.status} to ${next}`,
    );
  }

  return prisma.$transaction(async (tx) => {
    // guard against two people changing it at the same time
    const changed = await tx.quoteRequest.updateMany({
      where: { id, status: quote.status },
      data: {
        status: next,
        rejectionReason: next === QuoteStatus.REJECTED ? reason : null,
        ...(next === QuoteStatus.CONTACTED &&
          !quote.contactedAt && { contactedAt: new Date() }),
      },
    });
    if (changed.count === 0) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "The request was changed by someone else. Refresh.",
      );
    }

    await tx.auditLog.create({
      data: {
        userId: actor.id,
        action: "CHANGE_QUOTE_STATUS",
        entity: "QuoteRequest",
        entityId: id,
        oldData: { status: quote.status },
        newData: { status: next },
        reason,
      },
    });

    return tx.quoteRequest.findUniqueOrThrow({
      where: { id },
      include: quoteInclude,
    });
  });
};

// =====================================================================
// STAFF — convert to Client + Order
//
// Safe to retry: the order is created with idempotencyKey "quote:<id>",
// so pressing the button twice never creates two orders.
// =====================================================================

type ConvertPayload = {
  clientId?: string; // link to an existing client explicitly
  clientName?: string;
  city?: string;
  neighbourhood?: string;
  deliveryAddress?: string;
  deliveryInstructions?: string;
  notes?: string;
  items?: {
    blockTypeId: string;
    quantity: number;
    unitPrice?: number | string;
  }[];
  discount?: number;
  deliveryFee?: number;
  plannedStartDate?: string;
  plannedCompletionDate?: string;
  promisedDeliveryDate?: string;
};

const findClientByPhone = async (phone: string) => {
  const tail = phoneTail(phone);
  return prisma.client.findFirst({
    where: {
      OR: [
        { phone },
        { phone: { endsWith: tail } },
        { whatsapp: { endsWith: tail } },
      ],
    },
    orderBy: { createdAt: "asc" },
  });
};

const convertToOrder = async (
  id: string,
  payload: ConvertPayload,
  actor: Actor,
) => {
  const quote = await getById(id, actor);

  if (quote.status === QuoteStatus.CONVERTED && quote.order) {
    return { quote, order: quote.order, alreadyConverted: true };
  }
  if (
    quote.status === QuoteStatus.REJECTED ||
    quote.status === QuoteStatus.SPAM
  ) {
    throw new ApiError(
      httpStatus.CONFLICT,
      "Reopen the request (set it to CONTACTED) before converting it",
    );
  }

  // sales rep on the order: the rep doing it, else the assigned rep, else the actor
  const orderSalesRepId = isSalesRep(actor)
    ? actor.id
    : (quote.assignedToId ?? actor.id);

  // ---------- 1. find or create the client ----------
  let client = payload.clientId
    ? await prisma.client.findUnique({ where: { id: payload.clientId } })
    : quote.clientId
      ? await prisma.client.findUnique({ where: { id: quote.clientId } })
      : await findClientByPhone(quote.phone);

  if (payload.clientId && !client) {
    throw new ApiError(httpStatus.NOT_FOUND, "Selected client not found");
  }

  if (
    client &&
    isSalesRep(actor) &&
    client.salesRepId &&
    client.salesRepId !== actor.id
  ) {
    throw new ApiError(
      httpStatus.FORBIDDEN,
      `This phone belongs to client ${client.clientNumber}, managed by another sales rep. Ask an admin to convert it.`,
    );
  }

  if (!client) {
    const city = cleanText(payload.city, 120) ?? quote.city;
    const deliveryAddress =
      cleanText(payload.deliveryAddress, 500) ?? quote.deliveryAddress;
    if (!city || !deliveryAddress) {
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        "city and deliveryAddress are needed to create the client",
      );
    }

    const assignedRep = isSalesRep(actor) ? null : quote.assignedToId;

    client = await ClientServices.createClient(
      {
        name: cleanText(payload.clientName, 120) ?? quote.fullName,
        phone: quote.phone,
        whatsapp: quote.whatsapp,
        city,
        neighbourhood: cleanText(payload.neighbourhood, 120),
        deliveryAddress,
        notes: `Created from quote request ${quote.requestNumber}`,
        ...(assignedRep && { salesRepId: assignedRep }),
      },
      actor,
    );
  } else if (isSalesRep(actor) && !client.salesRepId) {
    // unowned client — the rep who converts it takes it over
    client = await prisma.client.update({
      where: { id: client.id },
      data: { salesRepId: actor.id },
    });
  }

  // remember the client so a retry reuses it
  if (quote.clientId !== client.id) {
    await prisma.quoteRequest.update({
      where: { id },
      data: { clientId: client.id },
    });
  }

  // ---------- 2. build order items ----------
  const items =
    payload.items && payload.items.length > 0
      ? await Promise.all(
          payload.items.map(async (item) => {
            if (
              item.unitPrice !== undefined &&
              item.unitPrice !== null &&
              item.unitPrice !== ""
            ) {
              return { ...item, unitPrice: Number(item.unitPrice) };
            }
            const bt = await prisma.blockType.findUnique({
              where: { id: item.blockTypeId },
              select: { defaultUnitPrice: true },
            });
            if (!bt)
              throw new ApiError(httpStatus.BAD_REQUEST, "Unknown block type");
            return { ...item, unitPrice: Number(bt.defaultUnitPrice) };
          }),
        )
      : quote.items.map((item) => {
          if (!item.quantity) {
            throw new ApiError(
              httpStatus.BAD_REQUEST,
              `Set a quantity for ${item.blockType.name} before converting`,
            );
          }
          return {
            blockTypeId: item.blockTypeId,
            quantity: item.quantity,
            unitPrice: Number(item.blockType.defaultUnitPrice),
          };
        });

  // ---------- 3. create the order (idempotent) ----------
  const order = await OrderServices.createOrder(
    {
      idempotencyKey: `quote:${quote.id}`,
      clientId: client.id,
      salesRepId: orderSalesRepId,
      deliveryAddress:
        cleanText(payload.deliveryAddress, 500) ??
        quote.deliveryAddress ??
        client.deliveryAddress,
      deliveryInstructions: cleanText(payload.deliveryInstructions, 500),
      notes:
        cleanText(payload.notes, MAX_TEXT) ??
        [`From quote ${quote.requestNumber}`, quote.projectDetails]
          .filter(Boolean)
          .join("\n"),
      items,
      discount: payload.discount ?? 0,
      deliveryFee: payload.deliveryFee ?? 0,
      plannedStartDate: payload.plannedStartDate,
      plannedCompletionDate: payload.plannedCompletionDate,
      promisedDeliveryDate: payload.promisedDeliveryDate,
    },
    actor,
  );

  // ---------- 4. mark the quote converted ----------
  await prisma.$transaction(async (tx) => {
    const linked = await tx.quoteRequest.updateMany({
      where: { id, orderId: null },
      data: {
        orderId: order.id,
        clientId: client!.id,
        status: QuoteStatus.CONVERTED,
        convertedAt: new Date(),
      },
    });

    if (linked.count === 1) {
      await tx.auditLog.create({
        data: {
          userId: actor.id,
          action: "CONVERT_QUOTE",
          entity: "QuoteRequest",
          entityId: id,
          oldData: { status: quote.status },
          newData: {
            status: QuoteStatus.CONVERTED,
            orderId: order.id,
            orderNumber: order.orderNumber,
            clientId: client!.id,
          },
        },
      });
    }
  });

  const updated = await prisma.quoteRequest.findUniqueOrThrow({
    where: { id },
    include: quoteInclude,
  });

  return { quote: updated, order, alreadyConverted: false };
};

// =====================================================================

export const QuoteRequestServices = {
  getPublicBlockTypes,
  getOtpChannels,
  sendOtp,
  verifyOtp,
  createQuoteRequest,
  getQuoteRequests,
  getSummary,
  getById,
  assign,
  updateStatus,
  convertToOrder,
};
