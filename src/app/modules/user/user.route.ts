import { UserRole } from "@prisma/client";
import express from "express";
import auth from "../../middlewares/auth";
import { userController } from "./user.controller";

const router = express.Router();

// FIX: user management was open to every logged-in role (a cashier could
// create an OWNER account). Now only owner/admin can manage users; the
// service additionally stops admins from creating/editing owners.
const MANAGE_ROLES = [UserRole.OWNER, UserRole.ADMIN];

// ---- own profile (every role) — keep these ABOVE "/:id" ----
// FIX: was restricted to OWNER only, so other staff could not open their profile.
router.get("/profile/me", auth(), userController.getMyProfile);
router.patch("/profile/me", auth(), userController.updateMyProfile);

// FIX: the frontend calls /profile/me/password; "/me/password" is kept as an alias.
router.patch("/profile/me/password", auth(), userController.changeMyPassword);
router.patch("/me/password", auth(), userController.changeMyPassword);

// ---- user management ----
router.get("/", auth(...MANAGE_ROLES), userController.getAllUsers);
router.post("/", auth(...MANAGE_ROLES), userController.create);

router.get("/:id", auth(...MANAGE_ROLES), userController.getById);
router.patch("/:id", auth(...MANAGE_ROLES), userController.update);
router.patch("/:id/status", auth(...MANAGE_ROLES), userController.setActive);

export const userRoutes = router;
