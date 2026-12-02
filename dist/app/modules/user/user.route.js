"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.userRoutes = void 0;
const client_1 = require("@prisma/client");
const express_1 = __importDefault(require("express"));
const auth_1 = __importDefault(require("../../middlewares/auth"));
const user_controller_1 = require("./user.controller");
const router = express_1.default.Router();
// FIX: user management was open to every logged-in role (a cashier could
// create an OWNER account). Now only owner/admin can manage users; the
// service additionally stops admins from creating/editing owners.
const MANAGE_ROLES = [client_1.UserRole.OWNER, client_1.UserRole.ADMIN];
// ---- own profile (every role) — keep these ABOVE "/:id" ----
// FIX: was restricted to OWNER only, so other staff could not open their profile.
router.get("/profile/me", (0, auth_1.default)(), user_controller_1.userController.getMyProfile);
router.patch("/profile/me", (0, auth_1.default)(), user_controller_1.userController.updateMyProfile);
// FIX: the frontend calls /profile/me/password; "/me/password" is kept as an alias.
router.patch("/profile/me/password", (0, auth_1.default)(), user_controller_1.userController.changeMyPassword);
router.patch("/me/password", (0, auth_1.default)(), user_controller_1.userController.changeMyPassword);
// ---- user management ----
router.get("/", (0, auth_1.default)(...MANAGE_ROLES), user_controller_1.userController.getAllUsers);
router.post("/", (0, auth_1.default)(...MANAGE_ROLES), user_controller_1.userController.create);
router.get("/:id", (0, auth_1.default)(...MANAGE_ROLES), user_controller_1.userController.getById);
router.patch("/:id", (0, auth_1.default)(...MANAGE_ROLES), user_controller_1.userController.update);
router.patch("/:id/status", (0, auth_1.default)(...MANAGE_ROLES), user_controller_1.userController.setActive);
exports.userRoutes = router;
