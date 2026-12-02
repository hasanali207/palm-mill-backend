import { UserRole } from "@prisma/client";
import express from "express";
import auth from "../../middlewares/auth";
import { blockTypeController } from "./blockType.controller";

const router = express.Router();

// FIX: these routes had no auth at all — anyone could create/update/delete
// block types (and therefore prices). Reads: any logged-in user.
// Writes: owner/admin only.
const MANAGE_ROLES = [UserRole.OWNER, UserRole.ADMIN];

// Create block type
router.post("/", auth(...MANAGE_ROLES), blockTypeController.create);

// Get all block types
router.get("/", auth(), blockTypeController.list);

// Get block type by ID
router.get("/:id", auth(), blockTypeController.getById);

// Update block type
router.patch("/:id", auth(...MANAGE_ROLES), blockTypeController.update);

// Delete block type
router.delete("/:id", auth(...MANAGE_ROLES), blockTypeController.remove);

export const BlockTypeRoutes = router;
