"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cleanText = exports.maskDestination = exports.hashToken = exports.generateToken = exports.safeEqualHex = exports.hashOtp = exports.generateOtp = exports.normalizeEmail = exports.phoneTail = exports.assertSmsCapable = exports.normalizePhone = void 0;
const crypto_1 = __importDefault(require("crypto"));
const http_status_1 = __importDefault(require("http-status"));
const config_1 = __importDefault(require("../../../config"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const quoteRequest_constant_1 = require("./quoteRequest.constant");
const OTP_SECRET = process.env.OTP_SECRET || String(config_1.default.jwt.jwt_secret || "change-me");
// ---------------- phone ----------------
/**
 * Normalises a phone number to E.164.
 * Cameroon numbers may be typed as 6XXXXXXXX, 2376XXXXXXXX, 00237…, +237 6XX XX XX XX.
 * Other countries must be given with + and country code.
 */
const normalizePhone = (raw) => {
    const input = String(raw ?? "").trim();
    if (!input) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Phone number is required");
    }
    let digits = input.replace(/[^\d+]/g, "");
    if (digits.startsWith("00"))
        digits = `+${digits.slice(2)}`;
    let e164;
    if (digits.startsWith("+")) {
        e164 = `+${digits.slice(1).replace(/\D/g, "")}`;
    }
    else if (/^237\d{9}$/.test(digits)) {
        e164 = `+${digits}`;
    }
    else if (/^[26]\d{8}$/.test(digits)) {
        e164 = `+237${digits}`; // local Cameroon number
    }
    else {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Enter a valid phone number, e.g. 6XX XX XX XX or +237 6XX XX XX XX");
    }
    if (e164.startsWith("+237") && !/^\+237[26]\d{8}$/.test(e164)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Cameroon numbers must have 9 digits after +237");
    }
    if (!/^\+\d{8,15}$/.test(e164)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Enter a valid phone number");
    }
    return e164;
};
exports.normalizePhone = normalizePhone;
/** SMS and WhatsApp codes can only go to mobile numbers (Cameroon mobiles start with 6). */
const assertSmsCapable = (e164) => {
    if (e164.startsWith("+237") && !e164.startsWith("+2376")) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Please use a mobile number (starting with 6) to receive the code");
    }
};
exports.assertSmsCapable = assertSmsCapable;
/** Last 9 digits — used to match clients saved with other phone formats. */
const phoneTail = (e164) => e164.replace(/\D/g, "").slice(-9);
exports.phoneTail = phoneTail;
// ---------------- email ----------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const normalizeEmail = (raw) => {
    const email = String(raw ?? "")
        .trim()
        .toLowerCase();
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Enter a valid email address");
    }
    return email;
};
exports.normalizeEmail = normalizeEmail;
// ---------------- OTP / tokens ----------------
const generateOtp = () => String(crypto_1.default.randomInt(0, 10 ** quoteRequest_constant_1.OTP_LENGTH)).padStart(quoteRequest_constant_1.OTP_LENGTH, "0");
exports.generateOtp = generateOtp;
const hashOtp = (destination, code) => crypto_1.default
    .createHmac("sha256", OTP_SECRET)
    .update(`${destination}:${code}`)
    .digest("hex");
exports.hashOtp = hashOtp;
const safeEqualHex = (a, b) => {
    const ab = Buffer.from(a, "hex");
    const bb = Buffer.from(b, "hex");
    return ab.length === bb.length && crypto_1.default.timingSafeEqual(ab, bb);
};
exports.safeEqualHex = safeEqualHex;
const generateToken = () => crypto_1.default.randomBytes(32).toString("base64url");
exports.generateToken = generateToken;
const hashToken = (token) => crypto_1.default.createHash("sha256").update(token).digest("hex");
exports.hashToken = hashToken;
// ---------------- display ----------------
const maskDestination = (channel, value) => {
    if (channel === "EMAIL") {
        const [user, domain] = value.split("@");
        return `${user.slice(0, 2)}${"•".repeat(Math.max(1, user.length - 2))}@${domain}`;
    }
    // +237 6•• •• •• 56
    return `${value.slice(0, 4)} ${value.slice(4, 5)}•• •• •• ${value.slice(-2)}`;
};
exports.maskDestination = maskDestination;
const cleanText = (value, max) => {
    if (value === undefined || value === null)
        return null;
    const text = String(value).trim();
    if (!text)
        return null;
    if (text.length > max) {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, `Text is too long (max ${max} characters)`);
    }
    return text;
};
exports.cleanText = cleanText;
