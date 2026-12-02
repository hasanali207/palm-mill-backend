import { Request, Response } from "express";
import status from "http-status";

import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";

import { getParam } from "../../../helpers/getParams";
import ApiError from "../../errors/ApiErrors";
import { AuthServices } from "./auth.service";

// ===============================
// REFRESH-TOKEN COOKIE
// ===============================
// If the frontend and API live on different domains in production,
// set COOKIE_SAME_SITE=none (requires HTTPS). Same-site deployments can keep "lax".
const REFRESH_COOKIE_NAME = "refreshToken";
const REFRESH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60 * 1000; // keep in sync with REFRESH_TOKEN_TTL_MS

const cookieSameSite = (process.env.COOKIE_SAME_SITE || "lax") as
  "lax" | "strict" | "none";

const refreshCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production" || cookieSameSite === "none",
  sameSite: cookieSameSite,
  path: "/",
};

const setRefreshCookie = (res: Response, token: string) =>
  res.cookie(REFRESH_COOKIE_NAME, token, {
    ...refreshCookieOptions,
    maxAge: REFRESH_COOKIE_MAX_AGE,
  });

const clearRefreshCookie = (res: Response) =>
  res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions);

// ===============================
// LOGIN
// ===============================

const loginUser = catchAsync(async (req: Request, res: Response) => {
  const result = await AuthServices.loginUser(req.body, req);

  const { refreshToken, ...others } = result;

  // FIX: previously clearCookie() was called here, so the refresh token was
  // thrown away and /refresh-token could never work.
  setRefreshCookie(res, refreshToken);

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Logged in Successfully",
    data: others,
  });
});

// ===============================
// REFRESH TOKEN
// ===============================

const refreshAccessToken = catchAsync(async (req: Request, res: Response) => {
  const token = req.cookies.refreshToken;

  if (!token) {
    throw new ApiError(status.UNAUTHORIZED, "Refresh token missing");
  }

  // FIX: pass req so the service can capture device info for the new token
  const result = await AuthServices.refreshToken(token, req);

  const { refreshToken, ...others } = result;

  // FIX: store the rotated refresh token (was clearCookie before)
  setRefreshCookie(res, refreshToken);

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Access Token Generated Successfully",
    data: others,
  });
});

// ===============================
// CHANGE PASSWORD
// ===============================
const changePassword = catchAsync(async (req, res) => {
  const result = await AuthServices.changePassword(req.user, req.body);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Password changed successfully",
    data: result,
  });
});
// ===============================
// LOGOUT
// ===============================

const logout = catchAsync(async (req: Request, res: Response) => {
  const token = req.cookies.refreshToken;

  const result = await AuthServices.logout(token);
  clearRefreshCookie(res);
  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Logout successful",
    data: result,
  });
});

// ===============================
// LOGOUT ALL DEVICES
// ===============================

const logoutFromAllDevices = catchAsync(
  async (
    req: Request & {
      user?: any;
    },
    res: Response,
  ) => {
    // FIX: userType is required by the service
    const result = await AuthServices.logoutFromAllDevices(req.user.id);

    clearRefreshCookie(res);

    sendResponse(res, {
      statusCode: status.OK,
      success: true,

      message: "Logged out from all devices",
      data: result,
    });
  },
);

// ===============================
// GET MY DEVICES
// ===============================

const getMyDevices = catchAsync(
  async (
    req: Request & {
      user?: any;
    },
    res: Response,
  ) => {
    // FIX: userType is required by the service
    const result = await AuthServices.getMyDevices(req.user.id);

    sendResponse(res, {
      statusCode: status.OK,
      success: true,

      message: "Devices fetched successfully",

      data: result,
    });
  },
);

// ===============================
// REMOVE DEVICE
// ===============================

const removeDevice = catchAsync(
  async (
    req: Request & {
      user?: any;
    },
    res: Response,
  ) => {
    const id = getParam(req.params.id);
    // FIX: userType is required by the service
    const result = await AuthServices.removeDevice(id, req.user.id);

    sendResponse(res, {
      statusCode: status.OK,
      success: true,
      message: "Device removed successfully",
      data: result,
    });
  },
);

export const AuthController = {
  loginUser,

  refreshToken: refreshAccessToken,

  changePassword,

  logout,
  logoutFromAllDevices,

  getMyDevices,
  removeDevice,
};
