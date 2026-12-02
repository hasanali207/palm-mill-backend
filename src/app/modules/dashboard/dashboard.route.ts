import { UserRole } from "@prisma/client";
import express from "express";
import auth from "../../middlewares/auth";
import { dashboardController } from "./dashboard.controller";

const router = express.Router();

// Dashboard exposes financial and operational summaries, so restrict it to owner/admin.
router.get(
  "/",
  auth(UserRole.OWNER, UserRole.ADMIN),
  dashboardController.getDashboardSummary,
);

export const dashboardRoutes = router;
