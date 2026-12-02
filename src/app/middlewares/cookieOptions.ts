import { CookieOptions } from "express";

export const refreshCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",

  path: "/",

  maxAge: 1000 * 60 * 60 * 24 * 30,
};
