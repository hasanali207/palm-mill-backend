import { UserRole } from "@prisma/client";
import express from "express";
import { MILL_ROLES } from "../../../helpers/millHelpers";
import auth from "../../middlewares/auth";
import { SupplierPaymentControllers as C } from "./supplierPayment.controller";

const router = express.Router();

const { ADMIN, MONEY } = MILL_ROLES;
// money is not shown to operators / reception
const MONEY_READ = [...MONEY, UserRole.VIEWER];

// keep fixed paths above "/:id"
router.get("/payables", auth(...MONEY_READ), C.getPayables);

router.post("/", auth(...MONEY), C.createPayment);

router.get("/", auth(...MONEY_READ), C.getPayments);

router.get("/:id/receipt", auth(...MONEY), C.getPaymentReceipt);

router.post("/:id/approve", auth(...ADMIN), C.approvePayment);

router.post("/:id/void", auth(...ADMIN), C.voidPayment);

export const SupplierPaymentRoutes = router;

// app routes-e:  { path: "/supplier-payments", route: SupplierPaymentRoutes }
