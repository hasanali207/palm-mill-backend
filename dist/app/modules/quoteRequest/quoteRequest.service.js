"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.QuoteRequestServices = void 0;
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const client_services_1 = require("../Client/client.services");
const order_services_1 = require("../Order/order.services");
const otp_sender_1 = require("./otp.sender");
const quoteRequest_constant_1 = require("./quoteRequest.constant");
const quoteRequest_utils_1 = require("./quoteRequest.utils");
const HOUR = 60 * 60 * 1000;
const isSalesRep = (actor) => actor.role === client_1.UserRole.SALES_REPRESENTATIVE;
const toLocale = (value) => String(value ?? "").toUpperCase() === "EN" ? client_1.Locale.EN : client_1.Locale.FR;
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
};
// =====================================================================
// PUBLIC — price list for the website
// =====================================================================
const getPublicBlockTypes = async () => prisma_1.default.blockType.findMany({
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
    const c = (0, otp_sender_1.availableChannels)();
    return {
        ...c,
        // WhatsApp first when it's set up, otherwise SMS
        default: c.WHATSAPP ? "WHATSAPP" : c.PHONE ? "PHONE" : "EMAIL",
    };
};
// =====================================================================
// PUBLIC — step 1: send a verification code (WhatsApp, SMS or email)
// =====================================================================
const sendOtp = async (payload, meta) => {
    const channel = String(payload.channel ?? "").toUpperCase();
    if (!["WHATSAPP", "PHONE", "EMAIL"].includes(channel)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "channel must be WHATSAPP, PHONE or EMAIL");
    }
    if (!(0, otp_sender_1.availableChannels)()[channel]) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, channel === "WHATSAPP"
            ? "WhatsApp verification is not available yet. Please use SMS."
            : "This verification method is not available. Please choose another.");
    }
    const isPhoneChannel = channel !== "EMAIL";
    const destination = isPhoneChannel
        ? (0, quoteRequest_utils_1.normalizePhone)(payload.destination)
        : (0, quoteRequest_utils_1.normalizeEmail)(payload.destination);
    // WhatsApp and SMS both need a mobile number
    if (isPhoneChannel)
        (0, quoteRequest_utils_1.assertSmsCapable)(destination);
    const now = Date.now();
    const hourAgo = new Date(now - HOUR);
    // ---- abuse limits ----
    const [last, perDestination, perIp] = await Promise.all([
        prisma_1.default.quoteVerification.findFirst({
            where: { destination },
            orderBy: { createdAt: "desc" },
            select: { createdAt: true },
        }),
        prisma_1.default.quoteVerification.count({
            where: { destination, createdAt: { gte: hourAgo } },
        }),
        meta.ip
            ? prisma_1.default.quoteVerification.count({
                where: { ipAddress: meta.ip, createdAt: { gte: hourAgo } },
            })
            : Promise.resolve(0),
    ]);
    if (last && now - last.createdAt.getTime() < quoteRequest_constant_1.OTP_RESEND_COOLDOWN_MS) {
        const wait = Math.ceil((quoteRequest_constant_1.OTP_RESEND_COOLDOWN_MS - (now - last.createdAt.getTime())) / 1000);
        throw new ApiErrors_1.default(http_status_1.default.TOO_MANY_REQUESTS, `Please wait ${wait}s before requesting a new code`);
    }
    if (perDestination >= quoteRequest_constant_1.OTP_MAX_PER_DESTINATION_PER_HOUR) {
        throw new ApiErrors_1.default(http_status_1.default.TOO_MANY_REQUESTS, "Too many codes requested for this contact. Try again in an hour.");
    }
    if (perIp >= quoteRequest_constant_1.OTP_MAX_PER_IP_PER_HOUR) {
        throw new ApiErrors_1.default(http_status_1.default.TOO_MANY_REQUESTS, "Too many requests. Please try again later.");
    }
    const code = (0, quoteRequest_utils_1.generateOtp)();
    const record = await prisma_1.default.quoteVerification.create({
        data: {
            channel: channel,
            destination,
            codeHash: (0, quoteRequest_utils_1.hashOtp)(destination, code),
            expiresAt: new Date(now + quoteRequest_constant_1.OTP_TTL_MS),
            ipAddress: meta.ip ?? null,
        },
    });
    try {
        await otp_sender_1.OtpSender.sendCode(channel, destination, code, toLocale(payload.locale));
    }
    catch (error) {
        console.error("OTP send failed:", error);
        // don't count a code the customer never received
        await prisma_1.default.quoteVerification
            .delete({ where: { id: record.id } })
            .catch(() => { });
        throw new ApiErrors_1.default(http_status_1.default.BAD_GATEWAY, channel === "WHATSAPP"
            ? "We could not send the WhatsApp message. Try SMS instead."
            : channel === "PHONE"
                ? "We could not send the SMS. Check the number or try email instead."
                : "We could not send the email. Check the address or try your phone instead.");
    }
    return {
        verificationId: record.id,
        channel,
        sentTo: (0, quoteRequest_utils_1.maskDestination)(channel, destination),
        expiresInSeconds: quoteRequest_constant_1.OTP_TTL_MS / 1000,
        resendInSeconds: quoteRequest_constant_1.OTP_RESEND_COOLDOWN_MS / 1000,
        // handy while testing locally — never enabled in production
        ...(process.env.NODE_ENV !== "production" &&
            process.env.OTP_DEV_ECHO === "true" && { devCode: code }),
    };
};
// =====================================================================
// PUBLIC — step 2: check the code, hand out a one-time form token
// =====================================================================
const verifyOtp = async (payload) => {
    const verificationId = String(payload.verificationId ?? "").trim();
    const code = String(payload.code ?? "").replace(/\D/g, "");
    if (!verificationId || !code) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "verificationId and code are required");
    }
    const record = await prisma_1.default.quoteVerification.findUnique({
        where: { id: verificationId },
    });
    if (!record) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid verification. Request a new code.");
    }
    if (record.verifiedAt) {
        throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "This code was already used. Request a new one.");
    }
    if (record.expiresAt.getTime() < Date.now()) {
        throw new ApiErrors_1.default(http_status_1.default.GONE, "The code has expired. Request a new one.");
    }
    // count the attempt atomically (stops parallel brute force)
    const attempt = await prisma_1.default.quoteVerification.updateMany({
        where: {
            id: record.id,
            verifiedAt: null,
            attempts: { lt: quoteRequest_constant_1.OTP_MAX_ATTEMPTS },
        },
        data: { attempts: { increment: 1 } },
    });
    if (attempt.count === 0) {
        throw new ApiErrors_1.default(http_status_1.default.TOO_MANY_REQUESTS, "Too many wrong attempts. Request a new code.");
    }
    if (!(0, quoteRequest_utils_1.safeEqualHex)(record.codeHash, (0, quoteRequest_utils_1.hashOtp)(record.destination, code))) {
        const left = quoteRequest_constant_1.OTP_MAX_ATTEMPTS - (record.attempts + 1);
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, left > 0
            ? `Incorrect code. ${left} attempt(s) left.`
            : "Incorrect code. Request a new one.");
    }
    const token = (0, quoteRequest_utils_1.generateToken)();
    const marked = await prisma_1.default.quoteVerification.updateMany({
        where: { id: record.id, verifiedAt: null },
        data: {
            verifiedAt: new Date(),
            tokenHash: (0, quoteRequest_utils_1.hashToken)(token),
            tokenExpiresAt: new Date(Date.now() + quoteRequest_constant_1.VERIFICATION_TOKEN_TTL_MS),
        },
    });
    if (marked.count === 0) {
        throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "This code was already used. Request a new one.");
    }
    return {
        verificationToken: token,
        channel: record.channel,
        expiresInSeconds: quoteRequest_constant_1.VERIFICATION_TOKEN_TTL_MS / 1000,
    };
};
const resolveItems = async (payload) => {
    // the website can send one block type or a list
    const raw = Array.isArray(payload.items)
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
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Please choose at least one block type");
    }
    if (raw.length > quoteRequest_constant_1.MAX_ITEMS) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Maximum ${quoteRequest_constant_1.MAX_ITEMS} block types per request`);
    }
    const blockTypes = await prisma_1.default.blockType.findMany({
        where: { isActive: true },
        select: { id: true, size: true },
    });
    const items = raw.map((item) => {
        const match = blockTypes.find((b) => (item.blockTypeId && b.id === item.blockTypeId) ||
            (item.blockSize && b.size === String(item.blockSize).toUpperCase()));
        if (!match) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Unknown or unavailable block type");
        }
        let quantity = null;
        if (item.quantity !== undefined &&
            item.quantity !== null &&
            item.quantity !== "") {
            quantity = Number(item.quantity);
            if (!Number.isInteger(quantity) ||
                quantity <= 0 ||
                quantity > quoteRequest_constant_1.MAX_QUANTITY) {
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Quantity must be a positive whole number");
            }
        }
        return { blockTypeId: match.id, quantity };
    });
    if (new Set(items.map((i) => i.blockTypeId)).size !== items.length) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Each block type can only appear once");
    }
    return items;
};
/** Active sales rep with the fewest open requests (simple load balancing). */
const pickSalesRep = async (tx) => {
    const reps = await tx.user.findMany({
        where: { role: client_1.UserRole.SALES_REPRESENTATIVE, isActive: true },
        select: { id: true, email: true, createdAt: true },
        orderBy: { createdAt: "asc" },
    });
    if (reps.length === 0)
        return null;
    const load = await tx.quoteRequest.groupBy({
        by: ["assignedToId"],
        where: {
            assignedToId: { in: reps.map((r) => r.id) },
            status: { in: quoteRequest_constant_1.OPEN_STATUSES },
        },
        _count: { _all: true },
    });
    const count = (id) => load.find((l) => l.assignedToId === id)?._count._all ?? 0;
    return reps.reduce((best, rep) => count(rep.id) < count(best.id) ? rep : best);
};
const nextRequestNumber = async (tx) => {
    const seq = await tx.quoteSequence.upsert({
        where: { id: quoteRequest_constant_1.QUOTE_SEQUENCE_ID },
        create: { id: quoteRequest_constant_1.QUOTE_SEQUENCE_ID, lastValue: 1 },
        update: { lastValue: { increment: 1 } },
    });
    return `QR-${String(seq.lastValue).padStart(8, "0")}`;
};
const createQuoteRequest = async (payload, meta) => {
    // Honeypot: a hidden "website" field real users never fill.
    if (payload?.website) {
        return { requestNumber: null, status: client_1.QuoteStatus.NEW };
    }
    const fullName = (0, quoteRequest_utils_1.cleanText)(payload.fullName, 120);
    if (!fullName || fullName.length < 2) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Please enter your full name");
    }
    const phone = (0, quoteRequest_utils_1.normalizePhone)(payload.phone);
    const email = payload.email ? (0, quoteRequest_utils_1.normalizeEmail)(payload.email) : null;
    const whatsapp = payload.whatsapp ? (0, quoteRequest_utils_1.normalizePhone)(payload.whatsapp) : null;
    const city = (0, quoteRequest_utils_1.cleanText)(payload.city, 120);
    const deliveryAddress = (0, quoteRequest_utils_1.cleanText)(payload.deliveryAddress, 500);
    const projectDetails = (0, quoteRequest_utils_1.cleanText)(payload.projectDetails, quoteRequest_constant_1.MAX_TEXT);
    const locale = toLocale(payload.locale);
    const items = await resolveItems(payload);
    const idempotencyKey = payload.idempotencyKey
        ? String(payload.idempotencyKey).slice(0, 100)
        : null;
    if (idempotencyKey) {
        const existing = await prisma_1.default.quoteRequest.findUnique({
            where: { idempotencyKey },
            select: { requestNumber: true, status: true, createdAt: true },
        });
        if (existing)
            return existing;
    }
    // ---- verification token ----
    const rawToken = String(payload.verificationToken ?? "").trim();
    if (!rawToken) {
        throw new ApiErrors_1.default(http_status_1.default.UNAUTHORIZED, "Please verify your phone or email before sending the request");
    }
    const verification = await prisma_1.default.quoteVerification.findUnique({
        where: { tokenHash: (0, quoteRequest_utils_1.hashToken)(rawToken) },
    });
    if (!verification ||
        !verification.verifiedAt ||
        verification.consumedAt ||
        !verification.tokenExpiresAt ||
        verification.tokenExpiresAt.getTime() < Date.now()) {
        throw new ApiErrors_1.default(http_status_1.default.UNAUTHORIZED, "Your verification has expired. Please verify again.");
    }
    // the verified contact must be the one written on the form
    // WhatsApp and SMS both prove the phone number
    const verifiedMatches = verification.channel === client_1.VerificationChannel.EMAIL
        ? verification.destination === email
        : verification.destination === phone;
    if (!verifiedMatches) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, verification.channel === client_1.VerificationChannel.EMAIL
            ? "The email does not match the verified email"
            : "The phone number does not match the verified number");
    }
    // filled inside the transaction, used for the notification afterwards
    const assigned = { email: null };
    const created = await prisma_1.default
        .$transaction(async (tx) => {
        // single use: only one request can consume this token
        const consumed = await tx.quoteVerification.updateMany({
            where: { id: verification.id, consumedAt: null },
            data: { consumedAt: new Date() },
        });
        if (consumed.count === 0) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "This verification was already used");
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
                source: client_1.QuoteSource.WEBSITE,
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
        if (idempotencyKey &&
            error instanceof client_1.Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002") {
            const existing = await prisma_1.default.quoteRequest.findUnique({
                where: { idempotencyKey },
            });
            if (existing)
                return { ...existing, items: [] };
        }
        throw error;
    });
    // ---- notifications (never block or fail the request) ----
    const summary = created.items
        .map((i) => `${i.blockType.name} (${i.blockType.size})${i.quantity ? ` × ${i.quantity}` : ""}`)
        .join(", ");
    void otp_sender_1.OtpSender.sendReceipt(verification.channel, verification.destination, created.requestNumber, locale).catch((e) => console.error("Quote receipt failed:", e));
    if (assigned.email) {
        void otp_sender_1.OtpSender.notifyStaff(assigned.email, {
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
const scopeWhere = (actor) => isSalesRep(actor) ? { assignedToId: actor.id } : {};
const getQuoteRequests = async (params, options, actor) => {
    const { page, limit, skip, sortBy, sortOrder } = paginationHelper_1.paginationHelper.calculatePagination(options);
    const and = [scopeWhere(actor)];
    if (params.searchTerm) {
        and.push({
            OR: quoteRequest_constant_1.QUOTE_SEARCHABLE_FIELDS.map((field) => ({
                [field]: { contains: params.searchTerm, mode: "insensitive" },
            })),
        });
    }
    if (params.status) {
        const statuses = String(params.status)
            .split(",")
            .filter((s) => Object.values(client_1.QuoteStatus).includes(s));
        if (statuses.length)
            and.push({ status: { in: statuses } });
    }
    if (params.source &&
        Object.values(client_1.QuoteSource).includes(params.source)) {
        and.push({ source: params.source });
    }
    if (params.assignedToId && !isSalesRep(actor)) {
        and.push({
            assignedToId: params.assignedToId === "unassigned" ? null : params.assignedToId,
        });
    }
    if (params.from || params.to) {
        const range = {};
        if (params.from) {
            const d = new Date(params.from);
            if (Number.isNaN(d.getTime()))
                throw new ApiErrors_1.default(400, "Invalid from date");
            d.setHours(0, 0, 0, 0);
            range.gte = d;
        }
        if (params.to) {
            const d = new Date(params.to);
            if (Number.isNaN(d.getTime()))
                throw new ApiErrors_1.default(400, "Invalid to date");
            d.setHours(23, 59, 59, 999);
            range.lte = d;
        }
        and.push({ createdAt: range });
    }
    const where = { AND: and };
    const orderBy = sortBy && quoteRequest_constant_1.QUOTE_SORTABLE_FIELDS.includes(sortBy)
        ? { [sortBy]: sortOrder === "asc" ? "asc" : "desc" }
        : { createdAt: "desc" };
    const [data, total] = await Promise.all([
        prisma_1.default.quoteRequest.findMany({
            where,
            skip,
            take: limit,
            orderBy,
            include: quoteInclude,
        }),
        prisma_1.default.quoteRequest.count({ where }),
    ]);
    return {
        meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
        data,
    };
};
const getSummary = async (actor) => {
    const grouped = await prisma_1.default.quoteRequest.groupBy({
        by: ["status"],
        where: scopeWhere(actor),
        _count: { _all: true },
    });
    const byStatus = Object.fromEntries(Object.values(client_1.QuoteStatus).map((s) => [
        s,
        grouped.find((g) => g.status === s)?._count._all ?? 0,
    ]));
    return {
        total: Object.values(byStatus).reduce((a, b) => a + b, 0),
        open: quoteRequest_constant_1.OPEN_STATUSES.reduce((sum, s) => sum + byStatus[s], 0),
        byStatus,
    };
};
const getById = async (id, actor) => {
    const quote = await prisma_1.default.quoteRequest.findUnique({
        where: { id },
        include: quoteInclude,
    });
    if (!quote)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Quote request not found");
    if (isSalesRep(actor) && quote.assignedToId !== actor.id) {
        throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, "You cannot access this quote request");
    }
    return quote;
};
// =====================================================================
// STAFF — assign to a sales rep (owner / admin)
// =====================================================================
const assign = async (id, salesRepId, actor) => {
    const quote = await prisma_1.default.quoteRequest.findUnique({ where: { id } });
    if (!quote)
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Quote request not found");
    if (quote.status === client_1.QuoteStatus.CONVERTED) {
        throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Converted requests cannot be reassigned");
    }
    if (salesRepId) {
        const rep = await prisma_1.default.user.findUnique({
            where: { id: salesRepId },
            select: { role: true, isActive: true },
        });
        if (!rep || rep.role !== client_1.UserRole.SALES_REPRESENTATIVE || !rep.isActive) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Choose an active sales representative");
        }
    }
    return prisma_1.default.$transaction(async (tx) => {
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
const updateStatus = async (id, payload, actor) => {
    const next = String(payload.status ?? "").toUpperCase();
    if (!Object.values(client_1.QuoteStatus).includes(next) ||
        next === client_1.QuoteStatus.CONVERTED) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "status must be CONTACTED, QUOTED, REJECTED, SPAM or NEW (use /convert to create an order)");
    }
    const reason = (0, quoteRequest_utils_1.cleanText)(payload.reason, 500);
    if (next === client_1.QuoteStatus.REJECTED && !reason) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "A reason is required to reject a request");
    }
    const quote = await getById(id, actor);
    if (!quoteRequest_constant_1.STATUS_TRANSITIONS[quote.status].includes(next)) {
        throw new ApiErrors_1.default(http_status_1.default.CONFLICT, `Cannot change status from ${quote.status} to ${next}`);
    }
    return prisma_1.default.$transaction(async (tx) => {
        // guard against two people changing it at the same time
        const changed = await tx.quoteRequest.updateMany({
            where: { id, status: quote.status },
            data: {
                status: next,
                rejectionReason: next === client_1.QuoteStatus.REJECTED ? reason : null,
                ...(next === client_1.QuoteStatus.CONTACTED &&
                    !quote.contactedAt && { contactedAt: new Date() }),
            },
        });
        if (changed.count === 0) {
            throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "The request was changed by someone else. Refresh.");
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
const findClientByPhone = async (phone) => {
    const tail = (0, quoteRequest_utils_1.phoneTail)(phone);
    return prisma_1.default.client.findFirst({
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
const convertToOrder = async (id, payload, actor) => {
    const quote = await getById(id, actor);
    if (quote.status === client_1.QuoteStatus.CONVERTED && quote.order) {
        return { quote, order: quote.order, alreadyConverted: true };
    }
    if (quote.status === client_1.QuoteStatus.REJECTED ||
        quote.status === client_1.QuoteStatus.SPAM) {
        throw new ApiErrors_1.default(http_status_1.default.CONFLICT, "Reopen the request (set it to CONTACTED) before converting it");
    }
    // sales rep on the order: the rep doing it, else the assigned rep, else the actor
    const orderSalesRepId = isSalesRep(actor)
        ? actor.id
        : (quote.assignedToId ?? actor.id);
    // ---------- 1. find or create the client ----------
    let client = payload.clientId
        ? await prisma_1.default.client.findUnique({ where: { id: payload.clientId } })
        : quote.clientId
            ? await prisma_1.default.client.findUnique({ where: { id: quote.clientId } })
            : await findClientByPhone(quote.phone);
    if (payload.clientId && !client) {
        throw new ApiErrors_1.default(http_status_1.default.NOT_FOUND, "Selected client not found");
    }
    if (client &&
        isSalesRep(actor) &&
        client.salesRepId &&
        client.salesRepId !== actor.id) {
        throw new ApiErrors_1.default(http_status_1.default.FORBIDDEN, `This phone belongs to client ${client.clientNumber}, managed by another sales rep. Ask an admin to convert it.`);
    }
    if (!client) {
        const city = (0, quoteRequest_utils_1.cleanText)(payload.city, 120) ?? quote.city;
        const deliveryAddress = (0, quoteRequest_utils_1.cleanText)(payload.deliveryAddress, 500) ?? quote.deliveryAddress;
        if (!city || !deliveryAddress) {
            throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "city and deliveryAddress are needed to create the client");
        }
        const assignedRep = isSalesRep(actor) ? null : quote.assignedToId;
        client = await client_services_1.ClientServices.createClient({
            name: (0, quoteRequest_utils_1.cleanText)(payload.clientName, 120) ?? quote.fullName,
            phone: quote.phone,
            whatsapp: quote.whatsapp,
            city,
            neighbourhood: (0, quoteRequest_utils_1.cleanText)(payload.neighbourhood, 120),
            deliveryAddress,
            notes: `Created from quote request ${quote.requestNumber}`,
            ...(assignedRep && { salesRepId: assignedRep }),
        }, actor);
    }
    else if (isSalesRep(actor) && !client.salesRepId) {
        // unowned client — the rep who converts it takes it over
        client = await prisma_1.default.client.update({
            where: { id: client.id },
            data: { salesRepId: actor.id },
        });
    }
    // remember the client so a retry reuses it
    if (quote.clientId !== client.id) {
        await prisma_1.default.quoteRequest.update({
            where: { id },
            data: { clientId: client.id },
        });
    }
    // ---------- 2. build order items ----------
    const items = payload.items && payload.items.length > 0
        ? await Promise.all(payload.items.map(async (item) => {
            if (item.unitPrice !== undefined &&
                item.unitPrice !== null &&
                item.unitPrice !== "") {
                return { ...item, unitPrice: Number(item.unitPrice) };
            }
            const bt = await prisma_1.default.blockType.findUnique({
                where: { id: item.blockTypeId },
                select: { defaultUnitPrice: true },
            });
            if (!bt)
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Unknown block type");
            return { ...item, unitPrice: Number(bt.defaultUnitPrice) };
        }))
        : quote.items.map((item) => {
            if (!item.quantity) {
                throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Set a quantity for ${item.blockType.name} before converting`);
            }
            return {
                blockTypeId: item.blockTypeId,
                quantity: item.quantity,
                unitPrice: Number(item.blockType.defaultUnitPrice),
            };
        });
    // ---------- 3. create the order (idempotent) ----------
    const order = await order_services_1.OrderServices.createOrder({
        idempotencyKey: `quote:${quote.id}`,
        clientId: client.id,
        salesRepId: orderSalesRepId,
        deliveryAddress: (0, quoteRequest_utils_1.cleanText)(payload.deliveryAddress, 500) ??
            quote.deliveryAddress ??
            client.deliveryAddress,
        deliveryInstructions: (0, quoteRequest_utils_1.cleanText)(payload.deliveryInstructions, 500),
        notes: (0, quoteRequest_utils_1.cleanText)(payload.notes, quoteRequest_constant_1.MAX_TEXT) ??
            [`From quote ${quote.requestNumber}`, quote.projectDetails]
                .filter(Boolean)
                .join("\n"),
        items,
        discount: payload.discount ?? 0,
        deliveryFee: payload.deliveryFee ?? 0,
        plannedStartDate: payload.plannedStartDate,
        plannedCompletionDate: payload.plannedCompletionDate,
        promisedDeliveryDate: payload.promisedDeliveryDate,
    }, actor);
    // ---------- 4. mark the quote converted ----------
    await prisma_1.default.$transaction(async (tx) => {
        const linked = await tx.quoteRequest.updateMany({
            where: { id, orderId: null },
            data: {
                orderId: order.id,
                clientId: client.id,
                status: client_1.QuoteStatus.CONVERTED,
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
                        status: client_1.QuoteStatus.CONVERTED,
                        orderId: order.id,
                        orderNumber: order.orderNumber,
                        clientId: client.id,
                    },
                },
            });
        }
    });
    const updated = await prisma_1.default.quoteRequest.findUniqueOrThrow({
        where: { id },
        include: quoteInclude,
    });
    return { quote: updated, order, alreadyConverted: false };
};
// =====================================================================
exports.QuoteRequestServices = {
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
