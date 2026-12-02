"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.userService = void 0;
const client_1 = require("@prisma/client");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const paginationHelper_1 = require("../../../helpers/paginationHelper");
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const safeUserSelect = {
    id: true,
    name: true,
    email: true,
    phone: true,
    role: true,
    preferredLocale: true,
    isActive: true,
    createdAt: true,
    updatedAt: true,
};
const isValidRole = (role) => typeof role === "string" &&
    Object.values(client_1.UserRole).includes(role);
/**
 * Only an OWNER may create, edit, (de)activate or promote to OWNER.
 * Stops an ADMIN from escalating privileges or locking the owner out.
 */
const assertCanManageRole = (actor, ...roles) => {
    if (actor.role !== client_1.UserRole.OWNER && roles.includes(client_1.UserRole.OWNER)) {
        throw new ApiErrors_1.default(403, "Only the owner can manage owner accounts");
    }
};
const revokeSessions = (tx, userId) => tx.refreshToken.updateMany({
    where: { userId, isRevoked: false },
    data: { isRevoked: true },
});
const create = async (p, actor) => {
    const actorId = actor.id;
    if (!p.name?.trim() ||
        !p.email?.trim() ||
        !p.password ||
        String(p.password).length < 8 ||
        !p.role) {
        throw new ApiErrors_1.default(400, "Name, email, role and password (min 8 characters) are required");
    }
    if (!isValidRole(p.role)) {
        throw new ApiErrors_1.default(400, "Invalid role");
    }
    assertCanManageRole(actor, p.role);
    if (p.preferredLocale !== undefined &&
        !Object.values(client_1.Locale).includes(p.preferredLocale)) {
        throw new ApiErrors_1.default(400, "Invalid preferred locale");
    }
    const email = String(p.email).trim().toLowerCase();
    const existingUser = await prisma_1.default.user.findUnique({
        where: { email },
        select: { id: true },
    });
    if (existingUser) {
        throw new ApiErrors_1.default(409, "A user with this email already exists");
    }
    const hashedPassword = await bcryptjs_1.default.hash(String(p.password), 12);
    return prisma_1.default.$transaction(async (tx) => {
        const user = await tx.user.create({
            data: {
                name: String(p.name).trim(),
                email,
                password: hashedPassword,
                phone: p.phone ? String(p.phone).trim() : null,
                role: p.role,
                preferredLocale: p.preferredLocale || "EN",
            },
            select: safeUserSelect,
        });
        await tx.auditLog.create({
            data: {
                userId: actorId,
                action: "CREATE",
                entity: "User",
                entityId: user.id,
                newData: {
                    name: user.name,
                    email: user.email,
                    role: user.role,
                },
            },
        });
        return user;
    });
};
const SEARCHABLE_FIELDS = ["name", "email", "phone"];
const SORTABLE_FIELDS = ["name", "email", "role", "createdAt", "updatedAt"];
const getAllUsers = async (params, options) => {
    const { limit, page, skip, sortBy, sortOrder } = paginationHelper_1.paginationHelper.calculatePagination(options);
    const { searchTerm, role, isActive } = params;
    const where = {
        ...(searchTerm && {
            OR: SEARCHABLE_FIELDS.map((field) => ({
                [field]: {
                    contains: searchTerm,
                    mode: "insensitive",
                },
            })),
        }),
        ...(role && { role: role }),
        ...(isActive === "true" && { isActive: true }),
        ...(isActive === "false" && { isActive: false }),
    };
    const orderBy = sortBy && sortOrder && SORTABLE_FIELDS.includes(sortBy)
        ? { [sortBy]: sortOrder }
        : { createdAt: "desc" };
    const [result, total] = await Promise.all([
        prisma_1.default.user.findMany({
            where,
            skip,
            take: limit,
            orderBy,
            select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                role: true,
                preferredLocale: true,
                isActive: true,
                createdAt: true,
                updatedAt: true,
            },
        }),
        prisma_1.default.user.count({ where }),
    ]);
    return {
        meta: {
            page,
            limit,
            total,
        },
        data: result,
    };
};
const getById = async (id) => {
    const user = await prisma_1.default.user.findUnique({
        where: { id },
        select: safeUserSelect,
    });
    if (!user) {
        throw new ApiErrors_1.default(404, "User not found");
    }
    return user;
};
const update = async (id, p, actor) => {
    const actorId = actor.id;
    const oldUser = await prisma_1.default.user.findUnique({
        where: { id },
        select: safeUserSelect,
    });
    if (!oldUser) {
        throw new ApiErrors_1.default(404, "User not found");
    }
    assertCanManageRole(actor, oldUser.role, p.role);
    const data = {};
    if (p.name !== undefined) {
        if (typeof p.name !== "string" || !p.name.trim()) {
            throw new ApiErrors_1.default(400, "Name cannot be empty");
        }
        data.name = p.name.trim();
    }
    if (p.email !== undefined) {
        if (typeof p.email !== "string" || !p.email.trim()) {
            throw new ApiErrors_1.default(400, "Valid email is required");
        }
        const email = p.email.trim().toLowerCase();
        const existingUser = await prisma_1.default.user.findUnique({
            where: { email },
            select: { id: true },
        });
        if (existingUser && existingUser.id !== id) {
            throw new ApiErrors_1.default(409, "This email is already in use");
        }
        data.email = email;
    }
    if (p.phone !== undefined) {
        data.phone =
            typeof p.phone === "string" && p.phone.trim() ? p.phone.trim() : null;
    }
    if (p.role !== undefined) {
        if (!isValidRole(p.role)) {
            throw new ApiErrors_1.default(400, "Valid role is required");
        }
        if (id === actorId && p.role !== oldUser.role) {
            throw new ApiErrors_1.default(400, "You cannot change your own role");
        }
        data.role = p.role;
    }
    if (p.preferredLocale !== undefined) {
        if (!["EN", "FR"].includes(p.preferredLocale)) {
            throw new ApiErrors_1.default(400, "Locale must be EN or FR");
        }
        data.preferredLocale = p.preferredLocale;
    }
    if (p.password !== undefined && p.password !== "") {
        if (typeof p.password !== "string" || p.password.length < 8) {
            throw new ApiErrors_1.default(400, "Password must contain at least 8 characters");
        }
        data.password = await bcryptjs_1.default.hash(p.password, 12);
    }
    if (Object.keys(data).length === 0) {
        throw new ApiErrors_1.default(400, "No valid fields provided for update");
    }
    return prisma_1.default.$transaction(async (tx) => {
        const updatedUser = await tx.user.update({
            where: { id },
            data,
            select: safeUserSelect,
        });
        // Password or role changed -> force the user to sign in again.
        if (data.password || (data.role && data.role !== oldUser.role)) {
            await revokeSessions(tx, id);
        }
        await tx.auditLog.create({
            data: {
                userId: actorId,
                action: "UPDATE",
                entity: "User",
                entityId: id,
                oldData: {
                    name: oldUser.name,
                    email: oldUser.email,
                    phone: oldUser.phone,
                    role: oldUser.role,
                    preferredLocale: oldUser.preferredLocale,
                    isActive: oldUser.isActive,
                },
                newData: {
                    name: updatedUser.name,
                    email: updatedUser.email,
                    phone: updatedUser.phone,
                    role: updatedUser.role,
                    preferredLocale: updatedUser.preferredLocale,
                    isActive: updatedUser.isActive,
                    passwordChanged: p.password !== undefined && p.password !== "",
                },
            },
        });
        return updatedUser;
    });
};
const setActive = async (id, isActive, actor) => {
    const actorId = actor.id;
    if (typeof isActive !== "boolean") {
        throw new ApiErrors_1.default(400, "isActive boolean required");
    }
    if (id === actorId && !isActive) {
        throw new ApiErrors_1.default(400, "You cannot deactivate your own account");
    }
    const oldUser = await prisma_1.default.user.findUnique({
        where: { id },
        select: safeUserSelect,
    });
    if (!oldUser) {
        throw new ApiErrors_1.default(404, "User not found");
    }
    assertCanManageRole(actor, oldUser.role);
    if (oldUser.isActive === isActive) {
        return oldUser;
    }
    return prisma_1.default.$transaction(async (tx) => {
        const updatedUser = await tx.user.update({
            where: { id },
            data: { isActive },
            select: safeUserSelect,
        });
        // Deactivated users are signed out of every device immediately.
        if (!isActive) {
            await revokeSessions(tx, id);
        }
        await tx.auditLog.create({
            data: {
                userId: actorId,
                action: "UPDATE_STATUS",
                entity: "User",
                entityId: id,
                oldData: { isActive: oldUser.isActive },
                newData: { isActive },
            },
        });
        return updatedUser;
    });
};
const getMyProfile = async (userId) => {
    const user = await prisma_1.default.user.findUnique({
        where: { id: userId },
        select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            role: true,
            preferredLocale: true,
            isActive: true,
            createdAt: true,
            updatedAt: true,
        },
    });
    if (!user) {
        throw new ApiErrors_1.default(404, "User not found");
    }
    return user;
};
const updateMyProfile = async (userId, payload) => {
    const data = {};
    // Validate and update name
    if (payload.name !== undefined) {
        if (typeof payload.name !== "string" || !payload.name.trim()) {
            throw new ApiErrors_1.default(400, "Name cannot be empty");
        }
        data.name = payload.name.trim();
    }
    // Validate and update phone
    if (payload.phone !== undefined) {
        if (payload.phone !== null && typeof payload.phone !== "string") {
            throw new ApiErrors_1.default(400, "Invalid phone number");
        }
        data.phone =
            typeof payload.phone === "string" && payload.phone.trim()
                ? payload.phone.trim()
                : null;
    }
    // Validate and update preferred locale
    if (payload.preferredLocale !== undefined) {
        const locale = payload.preferredLocale;
        if (!Object.values(client_1.Locale).includes(locale)) {
            throw new ApiErrors_1.default(400, "Locale must be a valid locale");
        }
        data.preferredLocale = locale;
    }
    // Ensure at least one valid field is provided
    if (Object.keys(data).length === 0) {
        throw new ApiErrors_1.default(400, "No valid profile fields provided");
    }
    return prisma_1.default.$transaction(async (tx) => {
        // Find existing user
        const oldUser = await tx.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                name: true,
                phone: true,
                preferredLocale: true,
            },
        });
        if (!oldUser) {
            throw new ApiErrors_1.default(404, "User not found");
        }
        // Update user profile
        const updatedUser = await tx.user.update({
            where: { id: userId },
            data,
            select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                role: true,
                preferredLocale: true,
                isActive: true,
                createdAt: true,
                updatedAt: true,
            },
        });
        // Create audit log
        await tx.auditLog.create({
            data: {
                userId,
                action: "UPDATE_PROFILE",
                entity: "User",
                entityId: userId,
                oldData: {
                    name: oldUser.name,
                    phone: oldUser.phone,
                    preferredLocale: oldUser.preferredLocale,
                },
                newData: {
                    name: updatedUser.name,
                    phone: updatedUser.phone,
                    preferredLocale: updatedUser.preferredLocale,
                },
            },
        });
        return updatedUser;
    });
};
const changeMyPassword = async (userId, payload) => {
    const { currentPassword, newPassword } = payload;
    if (!currentPassword || !newPassword) {
        throw new ApiErrors_1.default(400, "Current password and new password are required");
    }
    if (newPassword.length < 8) {
        throw new ApiErrors_1.default(400, "New password must contain at least 8 characters");
    }
    if (currentPassword === newPassword) {
        throw new ApiErrors_1.default(400, "New password must differ from the current password");
    }
    const user = await prisma_1.default.user.findUnique({
        where: { id: userId },
        select: {
            id: true,
            password: true,
            isActive: true,
        },
    });
    if (!user) {
        throw new ApiErrors_1.default(404, "User not found");
    }
    if (!user.isActive) {
        throw new ApiErrors_1.default(403, "Your account is inactive");
    }
    const isPasswordValid = await bcryptjs_1.default.compare(currentPassword, user.password);
    if (!isPasswordValid) {
        throw new ApiErrors_1.default(400, "Current password is incorrect");
    }
    const hashedPassword = await bcryptjs_1.default.hash(newPassword, 12);
    await prisma_1.default.$transaction(async (tx) => {
        await tx.user.update({
            where: { id: userId },
            data: { password: hashedPassword },
        });
        // Sign out other devices after a password change.
        await revokeSessions(tx, userId);
        await tx.auditLog.create({
            data: {
                userId,
                action: "CHANGE_PASSWORD",
                entity: "User",
                entityId: userId,
            },
        });
    });
    return { message: "Password changed successfully" };
};
exports.userService = {
    create,
    getAllUsers,
    getById,
    update,
    setActive,
    getMyProfile,
    updateMyProfile,
    changeMyPassword,
};
