"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ClientRoutes = void 0;
const client_1 = require("@prisma/client");
const express_1 = __importDefault(require("express"));
const auth_1 = __importDefault(require("../../middlewares/auth"));
const client_controller_1 = require("./client.controller");
const router = express_1.default.Router();
// Sales reps only see/edit their own clients (enforced in the service).
const WRITE_ROLES = [
    client_1.UserRole.OWNER,
    client_1.UserRole.ADMIN,
    client_1.UserRole.SALES_REPRESENTATIVE,
];
const READ_ROLES = [
    ...WRITE_ROLES,
    client_1.UserRole.CASHIER,
    client_1.UserRole.ACCOUNTANT,
    client_1.UserRole.PRODUCTION_SUPERVISOR,
];
// Create client
router.post("/", (0, auth_1.default)(...WRITE_ROLES), client_controller_1.ClientControllers.createClient);
// Get all clients with pagination, search and filters
router.get("/", (0, auth_1.default)(...READ_ROLES), client_controller_1.ClientControllers.getAllClients);
// Get client details by ID
router.get("/:id", (0, auth_1.default)(...READ_ROLES), client_controller_1.ClientControllers.getClientById);
// Update client
router.patch("/:id", (0, auth_1.default)(...WRITE_ROLES), client_controller_1.ClientControllers.updateClient);
// Delete client — owner/admin only
router.delete("/:id", (0, auth_1.default)(client_1.UserRole.OWNER, client_1.UserRole.ADMIN), client_controller_1.ClientControllers.deleteClient);
exports.ClientRoutes = router;
