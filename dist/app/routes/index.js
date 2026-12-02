"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const auth_route_1 = require("../modules/Auth/auth.route");
const audit_route_1 = require("../modules/audit/audit.route");
const user_route_1 = require("../modules/user/user.route");
// ---- palm oil mill ----
const farmer_route_1 = require("../modules/farmer/farmer.route");
const intake_route_1 = require("../modules/intake/intake.route");
const kernel_route_1 = require("../modules/kernel/kernel.route");
const machine_route_1 = require("../modules/machine/machine.route");
const millBatch_route_1 = require("../modules/millBatch/millBatch.route");
const millConfig_route_1 = require("../modules/millConfig/millConfig.route");
const millPhoto_route_1 = require("../modules/millPhoto/millPhoto.route");
const millReport_route_1 = require("../modules/millReport/millReport.route");
const millSync_route_1 = require("../modules/millSync/millSync.route");
const storageArea_route_1 = require("../modules/storageArea/storageArea.route");
const supplierPayment_route_1 = require("../modules/supplierPayment/supplierPayment.route");
const router = express_1.default.Router();
const moduleRoutes = [
    // login, users, audit — same as Gilbrice
    { path: "/auth", route: auth_route_1.AuthRoutes },
    { path: "/user", route: user_route_1.userRoutes },
    { path: "/audit-logs", route: audit_route_1.auditLogRoutes },
    // palm oil mill
    { path: "/farmers", route: farmer_route_1.FarmerRoutes },
    { path: "/storage-areas", route: storageArea_route_1.StorageAreaRoutes },
    { path: "/intakes", route: intake_route_1.IntakeRoutes },
    { path: "/mill-batches", route: millBatch_route_1.MillBatchRoutes },
    { path: "/kernels", route: kernel_route_1.KernelRoutes },
    { path: "/machines", route: machine_route_1.MachineRoutes },
    { path: "/mill-photos", route: millPhoto_route_1.MillPhotoRoutes },
    { path: "/mill-reports", route: millReport_route_1.MillReportRoutes },
    { path: "/mill-sync", route: millSync_route_1.MillSyncRoutes },
    { path: "/mill-config", route: millConfig_route_1.MillConfigRoutes },
    { path: "/supplier-payments", route: supplierPayment_route_1.SupplierPaymentRoutes },
];
moduleRoutes.forEach((route) => router.use(route.path, route.route));
exports.default = router;
