import { UserRole } from "@prisma/client";
import express from "express";
import auth from "../../middlewares/auth";
import { DeliveryControllers } from "./delivery.controller";

const router = express.Router();

// Plan / cancel deliveries
const MANAGE_ROLES = [UserRole.OWNER, UserRole.ADMIN];

// Start / confirm a trip (delivery staff only for their own deliveries - enforced in service)
const DRIVER_ROLES = [...MANAGE_ROLES, UserRole.DELIVERY_STAFF];

// Read access (sales reps only see their own orders' deliveries - enforced in service)
const READ_ROLES = [
  ...DRIVER_ROLES,
  UserRole.SALES_REPRESENTATIVE,
  UserRole.PRODUCTION_SUPERVISOR,
  UserRole.CASHIER,
  UserRole.ACCOUNTANT,
];

// NOTE: "/summary" and "/drivers" must stay above "/:id"
router.get(
  "/summary",
  auth(...READ_ROLES),
  DeliveryControllers.getDeliverySummary,
);

router.get("/drivers", auth(...MANAGE_ROLES), DeliveryControllers.getDrivers);

router.get("/", auth(...READ_ROLES), DeliveryControllers.getDeliveries);

router.get("/:id", auth(...READ_ROLES), DeliveryControllers.getDeliveryById);

router.post("/", auth(...MANAGE_ROLES), DeliveryControllers.createDelivery);

router.patch(
  "/:id/start",
  auth(...DRIVER_ROLES),
  DeliveryControllers.startDelivery,
);

router.patch(
  "/:id/confirm",
  auth(...DRIVER_ROLES),
  DeliveryControllers.confirmDelivery,
);

router.patch(
  "/:id/cancel",
  auth(...MANAGE_ROLES),
  DeliveryControllers.cancelDelivery,
);

export const DeliveryRoutes = router;

// app routes-e:  router.use("/deliveries", DeliveryRoutes);
