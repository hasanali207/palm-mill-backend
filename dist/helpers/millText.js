"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cleanText = exports.phoneTail = exports.normalizePhone = void 0;
const http_status_1 = __importDefault(require("http-status"));
const ApiErrors_1 = __importDefault(require("../app/errors/ApiErrors"));
/* Same phone / text rules as the Gilbrice server (copied from quoteRequest.utils). */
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
/** Last 9 digits — used to match clients saved with other phone formats. */
const phoneTail = (e164) => e164.replace(/\D/g, "").slice(-9);
exports.phoneTail = phoneTail;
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
