"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.refreshCookieOptions = void 0;
exports.refreshCookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 1000 * 60 * 60 * 24 * 30,
};
