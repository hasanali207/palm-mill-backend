import { Prisma, User } from "@prisma/client";
import * as bcrypt from "bcrypt";
import crypto from "crypto";
import httpStatus from "http-status";
import { Secret } from "jsonwebtoken";
import { UAParser } from "ua-parser-js";
import config from "../../../config";
import { jwtHelpers } from "../../../helpers/jwtHelpers";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";

// ===============================
// CONSTANTS & TYPES
// ===============================

const MAX_DEVICES = 3;
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // keep in sync with config.jwt.refresh_token_expires_in
const MIN_PASSWORD_LENGTH = 8;
const SALT_ROUNDS = Number(process.env.BCRYPT_SALT_ROUNDS) || 12;

// Used to keep response time similar when the email doesn't exist
// (prevents user enumeration through timing).
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", SALT_ROUNDS);

interface LoginPayload {
  email: string;
  password: string;
}

type SafeUser = Pick<
  User,
  "id" | "name" | "email" | "role" | "preferredLocale"
>;

// ===============================
// HELPERS
// ===============================

const hashToken = (token: string) =>
  crypto.createHash("sha256").update(token).digest("hex");

const toSafeUser = (user: User): SafeUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  preferredLocale: user.preferredLocale,
});

const getDeviceInfo = (req: any) => {
  const rawUserAgent = String(req?.headers?.["user-agent"] || "");

  const parser = new UAParser(rawUserAgent);
  const result = parser.getResult();

  const browser = [
    result.browser.name || "Unknown Browser",
    result.browser.version,
  ]
    .filter(Boolean)
    .join(" ");
  const os = [result.os.name || "Unknown OS", result.os.version]
    .filter(Boolean)
    .join(" ");
  const deviceType = result.device.type || "Desktop";

  return {
    rawUserAgent,
    deviceInfo: `${browser} on ${os} (${deviceType})`,
  };
};

const generateTokens = (user: User) => {
  const payload = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };

  const accessToken = jwtHelpers.generateToken(
    payload,
    config.jwt.jwt_secret as Secret,
    config.jwt.expires_in as string,
  );

  const refreshToken = jwtHelpers.generateToken(
    { ...payload, jti: crypto.randomUUID() },
    config.jwt.refresh_token_secret as Secret,
    config.jwt.refresh_token_expires_in as string,
  );

  return { accessToken, refreshToken };
};

// Keeps at most MAX_DEVICES active sessions: revokes the oldest ones
// so that there is room for exactly one new session.
const enforceDeviceLimit = async (
  tx: Prisma.TransactionClient,
  userId: string,
) => {
  const active = await tx.refreshToken.findMany({
    where: { userId, isRevoked: false, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  const excess = active.length - (MAX_DEVICES - 1);

  if (excess > 0) {
    await tx.refreshToken.updateMany({
      where: { id: { in: active.slice(0, excess).map((s) => s.id) } },
      data: { isRevoked: true },
    });
  }
};

const saveRefreshToken = (
  tx: Prisma.TransactionClient,
  userId: string,
  refreshToken: string,
  req: any,
) => {
  const { rawUserAgent, deviceInfo } = getDeviceInfo(req);

  return tx.refreshToken.create({
    data: {
      userId,
      tokenHash: hashToken(refreshToken),
      ipAddress: req?.ip || null,
      userAgent: rawUserAgent || null,
      deviceInfo,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
    },
  });
};

// ===============================
// LOGIN
// ===============================

const loginUser = async (payload: LoginPayload, req: any) => {
  const email = String(payload.email || "")
    .trim()
    .toLowerCase();
  const password = String(payload.password || "");

  if (!email || !password) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Email and password are required",
    );
  }

  const user = await prisma.user.findUnique({ where: { email } });

  // Always run bcrypt so response time doesn't reveal if the email exists.
  const isCorrectPassword = await bcrypt.compare(
    password,
    user?.password ?? DUMMY_HASH,
  );

  if (!user || !isCorrectPassword) {
    throw new ApiError(httpStatus.UNAUTHORIZED, "Invalid email or password");
  }

  if (!user.isActive) {
    throw new ApiError(httpStatus.FORBIDDEN, "Your account is deactivated");
  }

  const { accessToken, refreshToken } = generateTokens(user);

  await prisma.$transaction(async (tx) => {
    await enforceDeviceLimit(tx, user.id);
    await saveRefreshToken(tx, user.id, refreshToken, req);
  });

  return {
    accessToken,
    refreshToken,
    user: toSafeUser(user),
  };
};

// ===============================
// REFRESH TOKEN (with rotation + reuse detection)
// ===============================

const refreshToken = async (token: string, req: any) => {
  if (!token) {
    throw new ApiError(httpStatus.UNAUTHORIZED, "You are not authorized");
  }

  try {
    jwtHelpers.verifyToken(token, config.jwt.refresh_token_secret as Secret);
  } catch {
    throw new ApiError(httpStatus.UNAUTHORIZED, "You are not authorized");
  }

  const tokenHash = hashToken(token);

  const existingToken = await prisma.refreshToken.findUnique({
    where: { tokenHash },
  });

  if (!existingToken) {
    throw new ApiError(httpStatus.UNAUTHORIZED, "Refresh token not found");
  }

  // A revoked token being used again => possible theft. Kill all sessions.
  if (existingToken.isRevoked) {
    await prisma.refreshToken.updateMany({
      where: { userId: existingToken.userId, isRevoked: false },
      data: { isRevoked: true },
    });
    throw new ApiError(httpStatus.UNAUTHORIZED, "Refresh token revoked");
  }

  if (existingToken.expiresAt < new Date()) {
    throw new ApiError(httpStatus.UNAUTHORIZED, "Refresh token expired");
  }

  const user = await prisma.user.findUnique({
    where: { id: existingToken.userId },
  });

  if (!user || !user.isActive) {
    throw new ApiError(httpStatus.UNAUTHORIZED, "User not found or inactive");
  }

  const { accessToken, refreshToken: newRefreshToken } = generateTokens(user);

  await prisma.$transaction(async (tx) => {
    // updateMany + isRevoked:false guard prevents two parallel requests
    // from rotating the same token twice.
    const revoked = await tx.refreshToken.updateMany({
      where: { id: existingToken.id, isRevoked: false },
      data: { isRevoked: true },
    });

    if (revoked.count === 0) {
      throw new ApiError(httpStatus.UNAUTHORIZED, "Refresh token revoked");
    }

    await saveRefreshToken(tx, user.id, newRefreshToken, req);
  });

  return {
    accessToken,
    refreshToken: newRefreshToken,
    user: toSafeUser(user),
  };
};

// ===============================
// CHANGE PASSWORD
// ===============================

const changePassword = async (
  user: { id: string },
  payload: { currentPassword: string; newPassword: string },
) => {
  const { currentPassword, newPassword } = payload;

  if (!currentPassword || !newPassword) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Current password and new password are required",
    );
  }

  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      `New password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
    );
  }

  if (currentPassword === newPassword) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "New password must be different from current password",
    );
  }

  const existingUser = await prisma.user.findUnique({ where: { id: user.id } });

  if (!existingUser) {
    throw new ApiError(httpStatus.NOT_FOUND, "User not found");
  }

  const isPasswordMatched = await bcrypt.compare(
    currentPassword,
    existingUser.password,
  );

  if (!isPasswordMatched) {
    throw new ApiError(
      httpStatus.UNAUTHORIZED,
      "Current password is incorrect",
    );
  }

  const hashedPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { password: hashedPassword },
    }),
    // Password changed => sign out every device; user must log in again.
    prisma.refreshToken.updateMany({
      where: { userId: user.id, isRevoked: false },
      data: { isRevoked: true },
    }),
  ]);

  return null;
};

// ===============================
// LOGOUT
// ===============================

const logout = async (token: string) => {
  if (token) {
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(token) },
      data: { isRevoked: true },
    });
  }

  return { message: "Logout successful" };
};

// ===============================
// LOGOUT ALL DEVICES
// ===============================

const logoutFromAllDevices = async (userId: string) => {
  await prisma.refreshToken.updateMany({
    where: { userId, isRevoked: false },
    data: { isRevoked: true },
  });

  return { message: "Logged out from all devices" };
};

// ===============================
// GET MY DEVICES
// ===============================

const getMyDevices = async (userId: string) => {
  return prisma.refreshToken.findMany({
    where: {
      userId,
      isRevoked: false,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      ipAddress: true,
      userAgent: true,
      deviceInfo: true,
      createdAt: true,
      expiresAt: true,
    },
  });
};

// ===============================
// REMOVE DEVICE
// ===============================

const removeDevice = async (sessionId: string, userId: string) => {
  const result = await prisma.refreshToken.updateMany({
    where: { id: sessionId, userId, isRevoked: false },
    data: { isRevoked: true },
  });

  if (result.count === 0) {
    throw new ApiError(httpStatus.NOT_FOUND, "Session not found");
  }

  return { message: "Device removed successfully" };
};

// ===============================
// EXPORT
// ===============================

export const AuthServices = {
  loginUser,
  refreshToken,
  changePassword,
  logout,
  logoutFromAllDevices,
  getMyDevices,
  removeDevice,
};
