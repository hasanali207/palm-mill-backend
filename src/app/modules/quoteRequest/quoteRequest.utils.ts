import crypto from "crypto";
import httpStatus from "http-status";
import config from "../../../config";
import ApiError from "../../errors/ApiErrors";
import { OTP_LENGTH } from "./quoteRequest.constant";

const OTP_SECRET =
  process.env.OTP_SECRET || String(config.jwt.jwt_secret || "change-me");

// ---------------- phone ----------------

/**
 * Normalises a phone number to E.164.
 * Cameroon numbers may be typed as 6XXXXXXXX, 2376XXXXXXXX, 00237…, +237 6XX XX XX XX.
 * Other countries must be given with + and country code.
 */
export const normalizePhone = (raw: unknown): string => {
  const input = String(raw ?? "").trim();
  if (!input) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Phone number is required");
  }

  let digits = input.replace(/[^\d+]/g, "");
  if (digits.startsWith("00")) digits = `+${digits.slice(2)}`;

  let e164: string;
  if (digits.startsWith("+")) {
    e164 = `+${digits.slice(1).replace(/\D/g, "")}`;
  } else if (/^237\d{9}$/.test(digits)) {
    e164 = `+${digits}`;
  } else if (/^[26]\d{8}$/.test(digits)) {
    e164 = `+237${digits}`; // local Cameroon number
  } else {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Enter a valid phone number, e.g. 6XX XX XX XX or +237 6XX XX XX XX",
    );
  }

  if (e164.startsWith("+237") && !/^\+237[26]\d{8}$/.test(e164)) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Cameroon numbers must have 9 digits after +237",
    );
  }

  if (!/^\+\d{8,15}$/.test(e164)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Enter a valid phone number");
  }

  return e164;
};

/** SMS and WhatsApp codes can only go to mobile numbers (Cameroon mobiles start with 6). */
export const assertSmsCapable = (e164: string) => {
  if (e164.startsWith("+237") && !e164.startsWith("+2376")) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Please use a mobile number (starting with 6) to receive the code",
    );
  }
};

/** Last 9 digits — used to match clients saved with other phone formats. */
export const phoneTail = (e164: string) => e164.replace(/\D/g, "").slice(-9);

// ---------------- email ----------------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const normalizeEmail = (raw: unknown): string => {
  const email = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Enter a valid email address");
  }
  return email;
};

// ---------------- OTP / tokens ----------------

export const generateOtp = () =>
  String(crypto.randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, "0");

export const hashOtp = (destination: string, code: string) =>
  crypto
    .createHmac("sha256", OTP_SECRET)
    .update(`${destination}:${code}`)
    .digest("hex");

export const safeEqualHex = (a: string, b: string) => {
  const ab = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
};

export const generateToken = () => crypto.randomBytes(32).toString("base64url");

export const hashToken = (token: string) =>
  crypto.createHash("sha256").update(token).digest("hex");

// ---------------- display ----------------

export const maskDestination = (
  channel: "WHATSAPP" | "PHONE" | "EMAIL",
  value: string,
) => {
  if (channel === "EMAIL") {
    const [user, domain] = value.split("@");
    return `${user.slice(0, 2)}${"•".repeat(Math.max(1, user.length - 2))}@${domain}`;
  }
  // +237 6•• •• •• 56
  return `${value.slice(0, 4)} ${value.slice(4, 5)}•• •• •• ${value.slice(-2)}`;
};

export const cleanText = (value: unknown, max: number): string | null => {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (!text) return null;
  if (text.length > max) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      `Text is too long (max ${max} characters)`,
    );
  }
  return text;
};
