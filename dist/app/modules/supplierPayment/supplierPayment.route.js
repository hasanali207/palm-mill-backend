"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SupplierPaymentRoutes = void 0;
const client_1 = require("@prisma/client");
const express_1 = __importDefault(require("express"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const auth_1 = __importDefault(require("../../middlewares/auth"));
const supplierPayment_controller_1 = require("./supplierPayment.controller");
const router = express_1.default.Router();
const { ADMIN, MONEY } = millHelpers_1.MILL_ROLES;
// money is not shown to operators / reception
const MONEY_READ = [...MONEY, client_1.UserRole.VIEWER];
// keep fixed paths above "/:id"
router.get("/payables", (0, auth_1.default)(...MONEY_READ), supplierPayment_controller_1.SupplierPaymentControllers.getPayables);
router.post("/", (0, auth_1.default)(...MONEY), supplierPayment_controller_1.SupplierPaymentControllers.createPayment);
router.get("/", (0, auth_1.default)(...MONEY_READ), supplierPayment_controller_1.SupplierPaymentControllers.getPayments);
router.get("/:id/receipt", (0, auth_1.default)(...MONEY), supplierPayment_controller_1.SupplierPaymentControllers.getPaymentReceipt);
router.post("/:id/approve", (0, auth_1.default)(...ADMIN), supplierPayment_controller_1.SupplierPaymentControllers.approvePayment);
router.post("/:id/void", (0, auth_1.default)(...ADMIN), supplierPayment_controller_1.SupplierPaymentControllers.voidPayment);
exports.SupplierPaymentRoutes = router;
// app routes-e:  { path: "/supplier-payments", route: SupplierPaymentRoutes }
