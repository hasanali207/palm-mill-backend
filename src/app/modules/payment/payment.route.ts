import { UserRole } from "@prisma/client";
import { Router } from "express";
import auth from "../../middlewares/auth";
import { paymentController } from "./payment.controller";
const router = Router();
router.post(
  "/",
  auth(UserRole.OWNER, UserRole.ADMIN, UserRole.CASHIER, UserRole.ACCOUNTANT),
  paymentController.create,
);
router.get(
  "/",
  auth(UserRole.OWNER, UserRole.ADMIN, UserRole.CASHIER, UserRole.ACCOUNTANT),
  paymentController.list,
);
router.post(
  "/:id/refund",
  auth(UserRole.OWNER, UserRole.ADMIN, UserRole.ACCOUNTANT),
  paymentController.refund,
);
export const paymentRoutes = router;
