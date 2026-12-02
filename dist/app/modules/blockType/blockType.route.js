"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BlockTypeRoutes = void 0;
const client_1 = require("@prisma/client");
const express_1 = __importDefault(require("express"));
const auth_1 = __importDefault(require("../../middlewares/auth"));
const blockType_controller_1 = require("./blockType.controller");
const router = express_1.default.Router();
// FIX: these routes had no auth at all — anyone could create/update/delete
// block types (and therefore prices). Reads: any logged-in user.
// Writes: owner/admin only.
const MANAGE_ROLES = [client_1.UserRole.OWNER, client_1.UserRole.ADMIN];
// Create block type
router.post("/", (0, auth_1.default)(...MANAGE_ROLES), blockType_controller_1.blockTypeController.create);
// Get all block types
router.get("/", (0, auth_1.default)(), blockType_controller_1.blockTypeController.list);
// Get block type by ID
router.get("/:id", (0, auth_1.default)(), blockType_controller_1.blockTypeController.getById);
// Update block type
router.patch("/:id", (0, auth_1.default)(...MANAGE_ROLES), blockType_controller_1.blockTypeController.update);
// Delete block type
router.delete("/:id", (0, auth_1.default)(...MANAGE_ROLES), blockType_controller_1.blockTypeController.remove);
exports.BlockTypeRoutes = router;
