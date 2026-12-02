import { UserRole } from "@prisma/client";
import { Router } from "express";

import auth from "../../middlewares/auth";
import { inventoryController } from "./inventory.controller";

const router = Router();

// FIX: read routes were public. Any logged-in user may read stock levels.
// Inventory summary
router.get("/summary", auth(), inventoryController.summary);

// Paginated inventory list
router.get("/", auth(), inventoryController.getAllInventory);

// Adjust available stock
router.post(
  "/adjust",
  auth(UserRole.OWNER, UserRole.ADMIN, UserRole.PRODUCTION_SUPERVISOR),
  inventoryController.adjust,
);

// Record damaged stock
router.post(
  "/damage",
  auth(UserRole.OWNER, UserRole.ADMIN, UserRole.PRODUCTION_SUPERVISOR),
  inventoryController.damage,
);

export const InventoryRoutes = router;
