"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderRoutes = void 0;
const client_1 = require("@prisma/client");
const express_1 = __importDefault(require("express"));
const auth_1 = __importDefault(require("../../middlewares/auth"));
const order_controller_1 = require("./order.controller");
const router = express_1.default.Router();
// Who can do what with orders (sales reps are limited to their own
// orders inside the service).
const CREATE_ROLES = [
    client_1.UserRole.OWNER,
    client_1.UserRole.ADMIN,
    client_1.UserRole.SALES_REPRESENTATIVE,
];
const READ_ROLES = [
    ...CREATE_ROLES,
    client_1.UserRole.PRODUCTION_SUPERVISOR, // schedules production from orders
    client_1.UserRole.CASHIER, // records payments from the order page
    client_1.UserRole.ACCOUNTANT, // refunds / reconciliation
];
// Moving an order through production stages
const STATUS_ROLES = [
    client_1.UserRole.OWNER,
    client_1.UserRole.ADMIN,
    client_1.UserRole.PRODUCTION_SUPERVISOR,
];
// Create order
router.post("/", (0, auth_1.default)(...CREATE_ROLES), order_controller_1.OrderControllers.createOrder);
// Get all orders with pagination and filters
router.get("/", (0, auth_1.default)(...READ_ROLES), order_controller_1.OrderControllers.getAllOrders);
// Get single order by ID
router.get("/:id", (0, auth_1.default)(...READ_ROLES), order_controller_1.OrderControllers.getOrderById);
// Cancel order
router.patch("/:id/cancel", (0, auth_1.default)(...CREATE_ROLES), order_controller_1.OrderControllers.cancelOrder);
// Change order status
router.patch("/:id/status", (0, auth_1.default)(...STATUS_ROLES), order_controller_1.OrderControllers.changeStatus);
exports.OrderRoutes = router;
