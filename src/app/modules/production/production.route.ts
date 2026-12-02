import { UserRole } from "@prisma/client";
import express from "express";
import auth from "../../middlewares/auth";
import { ProductionControllers } from "./production.controller";

const router = express.Router();

// Write access
const PRODUCTION_ROLES = [
  UserRole.OWNER,
  UserRole.ADMIN,
  UserRole.PRODUCTION_SUPERVISOR,
];

// Read access
const READ_ROLES = [
  ...PRODUCTION_ROLES,
  UserRole.SALES_REPRESENTATIVE,
  UserRole.DELIVERY_STAFF,
];

// ---------------------------------------------------------------
// Batches  (keep "/batches/summary" above any "/batches/:id" route)
// ---------------------------------------------------------------

router.get(
  "/batches/summary",
  auth(...READ_ROLES),
  ProductionControllers.getBatchSummary,
);

router.get("/batches", auth(...READ_ROLES), ProductionControllers.getBatches);

router.post(
  "/batches",
  auth(...PRODUCTION_ROLES),
  ProductionControllers.createBatch,
);

router.patch(
  "/batches/:id/quality",
  auth(...PRODUCTION_ROLES),
  ProductionControllers.approveQuality,
);

// ---------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------

router.get("/schedule", auth(...READ_ROLES), ProductionControllers.getSchedule);

router.post(
  "/schedule",
  auth(...PRODUCTION_ROLES),
  ProductionControllers.createSchedule,
);

// ---------------------------------------------------------------
// Stock allocation
// ---------------------------------------------------------------

router.get(
  "/allocations",
  auth(...READ_ROLES),
  ProductionControllers.getAllocations,
);

router.post(
  "/allocate",
  auth(...PRODUCTION_ROLES),
  ProductionControllers.allocateStock,
);

router.post(
  "/allocations/:id/release",
  auth(...PRODUCTION_ROLES),
  ProductionControllers.releaseAllocation,
);

export const ProductionRoutes = router;

// app routes-e:  router.use("/productions", ProductionRoutes);
