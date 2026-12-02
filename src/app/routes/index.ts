import express from "express";

import { AuthRoutes } from "../modules/Auth/auth.route";
import { auditLogRoutes } from "../modules/audit/audit.route";
import { userRoutes } from "../modules/user/user.route";

// ---- palm oil mill ----
import { FarmerRoutes } from "../modules/farmer/farmer.route";
import { IntakeRoutes } from "../modules/intake/intake.route";
import { KernelRoutes } from "../modules/kernel/kernel.route";
import { MachineRoutes } from "../modules/machine/machine.route";
import { MillBatchRoutes } from "../modules/millBatch/millBatch.route";
import { MillConfigRoutes } from "../modules/millConfig/millConfig.route";
import { MillPhotoRoutes } from "../modules/millPhoto/millPhoto.route";
import { MillReportRoutes } from "../modules/millReport/millReport.route";
import { MillSyncRoutes } from "../modules/millSync/millSync.route";
import { StorageAreaRoutes } from "../modules/storageArea/storageArea.route";
import { SupplierPaymentRoutes } from "../modules/supplierPayment/supplierPayment.route";

const router = express.Router();

const moduleRoutes = [
  // login, users, audit — same as Gilbrice
  { path: "/auth", route: AuthRoutes },
  { path: "/user", route: userRoutes },
  { path: "/audit-logs", route: auditLogRoutes },

  // palm oil mill
  { path: "/farmers", route: FarmerRoutes },
  { path: "/storage-areas", route: StorageAreaRoutes },
  { path: "/intakes", route: IntakeRoutes },
  { path: "/mill-batches", route: MillBatchRoutes },
  { path: "/kernels", route: KernelRoutes },
  { path: "/machines", route: MachineRoutes },
  { path: "/mill-photos", route: MillPhotoRoutes },
  { path: "/mill-reports", route: MillReportRoutes },
  { path: "/mill-sync", route: MillSyncRoutes },
  { path: "/mill-config", route: MillConfigRoutes },
  { path: "/supplier-payments", route: SupplierPaymentRoutes },
];

moduleRoutes.forEach((route) => router.use(route.path, route.route));

export default router;
