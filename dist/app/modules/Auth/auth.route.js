"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthRoutes = void 0;
const express_1 = __importDefault(require("express"));
const auth_1 = __importDefault(require("../../middlewares/auth"));
const auth_controller_1 = require("./auth.controller");
const router = express_1.default.Router();
// ===============================
// AUTH
// ===============================
router.post("/login", auth_controller_1.AuthController.loginUser);
router.post("/refresh-token", auth_controller_1.AuthController.refreshToken);
router.post("/logout", auth_controller_1.AuthController.logout);
// ===============================
// PASSWORD
// ===============================
// FIX: auth() was missing -> req.user was undefined and the service crashed
router.patch("/change-password", (0, auth_1.default)(), auth_controller_1.AuthController.changePassword);
// ===============================
// DEVICES / SESSIONS
// ===============================
router.get("/my-devices", (0, auth_1.default)(), auth_controller_1.AuthController.getMyDevices);
router.delete("/remove-device/:id", (0, auth_1.default)(), auth_controller_1.AuthController.removeDevice);
router.post("/logout-all-devices", (0, auth_1.default)(), auth_controller_1.AuthController.logoutFromAllDevices);
exports.AuthRoutes = router;
