import httpStatus from "http-status";
import ApiError from "../app/errors/ApiErrors";

/* Same phone / text rules as the Gilbrice server (copied from quoteRequest.utils). */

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

/** Last 9 digits — used to match clients saved with other phone formats. */
export const phoneTail = (e164: string) => e164.replace(/\D/g, "").slice(-9);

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
