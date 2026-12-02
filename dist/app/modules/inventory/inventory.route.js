"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.InventoryRoutes = void 0;
const client_1 = require("@prisma/client");
const express_1 = require("express");
const auth_1 = __importDefault(require("../../middlewares/auth"));
const inventory_controller_1 = require("./inventory.controller");
const router = (0, express_1.Router)();
// FIX: read routes were public. Any logged-in user may read stock levels.
// Inventory summary
router.get("/summary", (0, auth_1.default)(), inventory_controller_1.inventoryController.summary);
// Paginated inventory list
router.get("/", (0, auth_1.default)(), inventory_controller_1.inventoryController.getAllInventory);
// Adjust available stock
router.post("/adjust", (0, auth_1.default)(client_1.UserRole.OWNER, client_1.UserRole.ADMIN, client_1.UserRole.PRODUCTION_SUPERVISOR), inventory_controller_1.inventoryController.adjust);
// Record damaged stock
router.post("/damage", (0, auth_1.default)(client_1.UserRole.OWNER, client_1.UserRole.ADMIN, client_1.UserRole.PRODUCTION_SUPERVISOR), inventory_controller_1.inventoryController.damage);
exports.InventoryRoutes = router;
