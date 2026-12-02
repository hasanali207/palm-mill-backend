"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthController = void 0;
const http_status_1 = __importDefault(require("http-status"));
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const getParams_1 = require("../../../helpers/getParams");
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const auth_service_1 = require("./auth.service");
// ===============================
// REFRESH-TOKEN COOKIE
// ===============================
// If the frontend and API live on different domains in production,
// set COOKIE_SAME_SITE=none (requires HTTPS). Same-site deployments can keep "lax".
const REFRESH_COOKIE_NAME = "refreshToken";
const REFRESH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60 * 1000; // keep in sync with REFRESH_TOKEN_TTL_MS
const cookieSameSite = (process.env.COOKIE_SAME_SITE || "lax");
const refreshCookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" || cookieSameSite === "none",
    sameSite: cookieSameSite,
    path: "/",
};
const setRefreshCookie = (res, token) => res.cookie(REFRESH_COOKIE_NAME, token, {
    ...refreshCookieOptions,
    maxAge: REFRESH_COOKIE_MAX_AGE,
});
const clearRefreshCookie = (res) => res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions);
// ===============================
// LOGIN
// ===============================
const loginUser = (0, catchAsync_1.default)(async (req, res) => {
    const result = await auth_service_1.AuthServices.loginUser(req.body, req);
    const { refreshToken, ...others } = result;
    // FIX: previously clearCookie() was called here, so the refresh token was
    // thrown away and /refresh-token could never work.
    setRefreshCookie(res, refreshToken);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Logged in Successfully",
        data: others,
    });
});
// ===============================
// REFRESH TOKEN
// ===============================
const refreshAccessToken = (0, catchAsync_1.default)(async (req, res) => {
    const token = req.cookies.refreshToken;
    if (!token) {
        throw new ApiErrors_1.default(http_status_1.default.UNAUTHORIZED, "Refresh token missing");
    }
    // FIX: pass req so the service can capture device info for the new token
    const result = await auth_service_1.AuthServices.refreshToken(token, req);
    const { refreshToken, ...others } = result;
    // FIX: store the rotated refresh token (was clearCookie before)
    setRefreshCookie(res, refreshToken);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Access Token Generated Successfully",
        data: others,
    });
});
// ===============================
// CHANGE PASSWORD
// ===============================
const changePassword = (0, catchAsync_1.default)(async (req, res) => {
    const result = await auth_service_1.AuthServices.changePassword(req.user, req.body);
    (0, sendResponse_1.default)(res, {
        statusCode: 200,
        success: true,
        message: "Password changed successfully",
        data: result,
    });
});
// ===============================
// LOGOUT
// ===============================
const logout = (0, catchAsync_1.default)(async (req, res) => {
    const token = req.cookies.refreshToken;
    const result = await auth_service_1.AuthServices.logout(token);
    clearRefreshCookie(res);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Logout successful",
        data: result,
    });
});
// ===============================
// LOGOUT ALL DEVICES
// ===============================
const logoutFromAllDevices = (0, catchAsync_1.default)(async (req, res) => {
    // FIX: userType is required by the service
    const result = await auth_service_1.AuthServices.logoutFromAllDevices(req.user.id);
    clearRefreshCookie(res);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Logged out from all devices",
        data: result,
    });
});
// ===============================
// GET MY DEVICES
// ===============================
const getMyDevices = (0, catchAsync_1.default)(async (req, res) => {
    // FIX: userType is required by the service
    const result = await auth_service_1.AuthServices.getMyDevices(req.user.id);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Devices fetched successfully",
        data: result,
    });
});
// ===============================
// REMOVE DEVICE
// ===============================
const removeDevice = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    // FIX: userType is required by the service
    const result = await auth_service_1.AuthServices.removeDevice(id, req.user.id);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Device removed successfully",
        data: result,
    });
});
exports.AuthController = {
    loginUser,
    refreshToken: refreshAccessToken,
    changePassword,
    logout,
    logoutFromAllDevices,
    getMyDevices,
    removeDevice,
};
