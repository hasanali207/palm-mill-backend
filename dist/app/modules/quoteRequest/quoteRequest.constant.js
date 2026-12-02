"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.QUOTE_SEQUENCE_ID = exports.QUOTE_SORTABLE_FIELDS = exports.QUOTE_SEARCHABLE_FIELDS = exports.STATUS_TRANSITIONS = exports.OPEN_STATUSES = exports.MAX_TEXT = exports.MAX_QUANTITY = exports.MAX_ITEMS = exports.VERIFICATION_TOKEN_TTL_MS = exports.OTP_MAX_PER_IP_PER_HOUR = exports.OTP_MAX_PER_DESTINATION_PER_HOUR = exports.OTP_RESEND_COOLDOWN_MS = exports.OTP_MAX_ATTEMPTS = exports.OTP_TTL_MS = exports.OTP_LENGTH = void 0;
// ---------------- OTP ----------------
exports.OTP_LENGTH = 6;
exports.OTP_TTL_MS = 10 * 60 * 1000; // code valid 10 min
exports.OTP_MAX_ATTEMPTS = 5; // wrong tries per code
exports.OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 1 code per minute
exports.OTP_MAX_PER_DESTINATION_PER_HOUR = 5;
exports.OTP_MAX_PER_IP_PER_HOUR = 20;
exports.VERIFICATION_TOKEN_TTL_MS = 30 * 60 * 1000; // form must be sent within 30 min
// ---------------- Form limits ----------------
exports.MAX_ITEMS = 10;
exports.MAX_QUANTITY = 1_000_000;
exports.MAX_TEXT = 2000;
// ---------------- Quote workflow ----------------
exports.OPEN_STATUSES = [
    QuoteStatus.NEW,
    QuoteStatus.CONTACTED,
    QuoteStatus.QUOTED,
];
/** Allowed manual status changes (CONVERTED only happens through /convert). */
exports.STATUS_TRANSITIONS = {
    NEW: [
        QuoteStatus.CONTACTED,
        QuoteStatus.QUOTED,
        QuoteStatus.REJECTED,
        QuoteStatus.SPAM,
    ],
    CONTACTED: [QuoteStatus.QUOTED, QuoteStatus.REJECTED, QuoteStatus.SPAM],
    QUOTED: [QuoteStatus.CONTACTED, QuoteStatus.REJECTED],
    REJECTED: [QuoteStatus.CONTACTED], // reopen
    SPAM: [QuoteStatus.NEW], // marked by mistake
    CONVERTED: [],
};
exports.QUOTE_SEARCHABLE_FIELDS = [
    "requestNumber",
    "fullName",
    "phone",
    "email",
    "city",
];
exports.QUOTE_SORTABLE_FIELDS = [
    "createdAt",
    "updatedAt",
    "status",
    "fullName",
];
exports.QUOTE_SEQUENCE_ID = "quote-number";
