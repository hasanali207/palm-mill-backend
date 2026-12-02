import { UserRole } from "@prisma/client";
import { Router } from "express";
import auth from "../../middlewares/auth";
import { reportController } from "./report.controller";

const router = Router();

// FIX: report routes had no auth -> financial data and exports were public,
// and req.user was undefined inside the service (sales-rep scoping broke).
// Sales reps are still limited to their own orders inside the service.
const REPORT_ROLES = [
  UserRole.OWNER,
  UserRole.ADMIN,
  UserRole.ACCOUNTANT,
  UserRole.CASHIER,
  UserRole.SALES_REPRESENTATIVE,
];

router.get(
  "/orders/export",
  auth(...REPORT_ROLES),
  reportController.exportOrders,
);
router.get(
  "/payments/export",
  auth(...REPORT_ROLES),
  reportController.exportPayments,
);

router.get("/orders", auth(...REPORT_ROLES), reportController.getOrders);
router.get("/payments", auth(...REPORT_ROLES), reportController.getPayments);

export const reportRoutes = router;
