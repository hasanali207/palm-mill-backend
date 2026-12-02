"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.reportRoutes = void 0;
const client_1 = require("@prisma/client");
const express_1 = require("express");
const auth_1 = __importDefault(require("../../middlewares/auth"));
const report_controller_1 = require("./report.controller");
const router = (0, express_1.Router)();
// FIX: report routes had no auth -> financial data and exports were public,
// and req.user was undefined inside the service (sales-rep scoping broke).
// Sales reps are still limited to their own orders inside the service.
const REPORT_ROLES = [
    client_1.UserRole.OWNER,
    client_1.UserRole.ADMIN,
    client_1.UserRole.ACCOUNTANT,
    client_1.UserRole.CASHIER,
    client_1.UserRole.SALES_REPRESENTATIVE,
];
router.get("/orders/export", (0, auth_1.default)(...REPORT_ROLES), report_controller_1.reportController.exportOrders);
router.get("/payments/export", (0, auth_1.default)(...REPORT_ROLES), report_controller_1.reportController.exportPayments);
router.get("/orders", (0, auth_1.default)(...REPORT_ROLES), report_controller_1.reportController.getOrders);
router.get("/payments", (0, auth_1.default)(...REPORT_ROLES), report_controller_1.reportController.getPayments);
exports.reportRoutes = router;
