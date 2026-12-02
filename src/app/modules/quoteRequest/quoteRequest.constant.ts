// ---------------- OTP ----------------
export const OTP_LENGTH = 6;
export const OTP_TTL_MS = 10 * 60 * 1000; // code valid 10 min
export const OTP_MAX_ATTEMPTS = 5; // wrong tries per code
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 1 code per minute
export const OTP_MAX_PER_DESTINATION_PER_HOUR = 5;
export const OTP_MAX_PER_IP_PER_HOUR = 20;
export const VERIFICATION_TOKEN_TTL_MS = 30 * 60 * 1000; // form must be sent within 30 min

// ---------------- Form limits ----------------
export const MAX_ITEMS = 10;
export const MAX_QUANTITY = 1_000_000;
export const MAX_TEXT = 2000;

// ---------------- Quote workflow ----------------
export const OPEN_STATUSES: QuoteStatus[] = [
  QuoteStatus.NEW,
  QuoteStatus.CONTACTED,
  QuoteStatus.QUOTED,
];

/** Allowed manual status changes (CONVERTED only happens through /convert). */
export const STATUS_TRANSITIONS: Record<QuoteStatus, QuoteStatus[]> = {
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

export const QUOTE_SEARCHABLE_FIELDS = [
  "requestNumber",
  "fullName",
  "phone",
  "email",
  "city",
] as const;

export const QUOTE_SORTABLE_FIELDS = [
  "createdAt",
  "updatedAt",
  "status",
  "fullName",
];

export const QUOTE_SEQUENCE_ID = "quote-number";
