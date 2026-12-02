import express from "express";
import auth from "../../middlewares/auth";
import { AuthController } from "./auth.controller";

const router = express.Router();

// ===============================
// AUTH
// ===============================

router.post("/login", AuthController.loginUser);

router.post("/refresh-token", AuthController.refreshToken);

router.post("/logout", AuthController.logout);

// ===============================
// PASSWORD
// ===============================
// FIX: auth() was missing -> req.user was undefined and the service crashed
router.patch("/change-password", auth(), AuthController.changePassword);
// ===============================
// DEVICES / SESSIONS
// ===============================

router.get("/my-devices", auth(), AuthController.getMyDevices);

router.delete("/remove-device/:id", auth(), AuthController.removeDevice);

router.post("/logout-all-devices", auth(), AuthController.logoutFromAllDevices);

export const AuthRoutes = router;
