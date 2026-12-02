import { UserRole } from "@prisma/client";
import express from "express";
import auth from "../../middlewares/auth";
import { ClientControllers } from "./client.controller";

const router = express.Router();

// Sales reps only see/edit their own clients (enforced in the service).
const WRITE_ROLES = [
  UserRole.OWNER,
  UserRole.ADMIN,
  UserRole.SALES_REPRESENTATIVE,
];

const READ_ROLES = [
  ...WRITE_ROLES,
  UserRole.CASHIER,
  UserRole.ACCOUNTANT,
  UserRole.PRODUCTION_SUPERVISOR,
];

// Create client
router.post("/", auth(...WRITE_ROLES), ClientControllers.createClient);

// Get all clients with pagination, search and filters
router.get("/", auth(...READ_ROLES), ClientControllers.getAllClients);

// Get client details by ID
router.get("/:id", auth(...READ_ROLES), ClientControllers.getClientById);

// Update client
router.patch("/:id", auth(...WRITE_ROLES), ClientControllers.updateClient);

// Delete client — owner/admin only
router.delete(
  "/:id",
  auth(UserRole.OWNER, UserRole.ADMIN),
  ClientControllers.deleteClient,
);

export const ClientRoutes = router;
