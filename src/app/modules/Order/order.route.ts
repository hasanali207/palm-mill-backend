import { UserRole } from "@prisma/client";
import express from "express";
import auth from "../../middlewares/auth";
import { OrderControllers } from "./order.controller";

const router = express.Router();

// Who can do what with orders (sales reps are limited to their own
// orders inside the service).
const CREATE_ROLES = [
  UserRole.OWNER,
  UserRole.ADMIN,
  UserRole.SALES_REPRESENTATIVE,
];

const READ_ROLES = [
  ...CREATE_ROLES,
  UserRole.PRODUCTION_SUPERVISOR, // schedules production from orders
  UserRole.CASHIER, // records payments from the order page
  UserRole.ACCOUNTANT, // refunds / reconciliation
];

// Moving an order through production stages
const STATUS_ROLES = [
  UserRole.OWNER,
  UserRole.ADMIN,
  UserRole.PRODUCTION_SUPERVISOR,
];

// Create order
router.post("/", auth(...CREATE_ROLES), OrderControllers.createOrder);

// Get all orders with pagination and filters
router.get("/", auth(...READ_ROLES), OrderControllers.getAllOrders);

// Get single order by ID
router.get("/:id", auth(...READ_ROLES), OrderControllers.getOrderById);

// Cancel order
router.patch("/:id/cancel", auth(...CREATE_ROLES), OrderControllers.cancelOrder);

// Change order status
router.patch("/:id/status", auth(...STATUS_ROLES), OrderControllers.changeStatus);

export const OrderRoutes = router;
