"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DeliveryRoutes = void 0;
const client_1 = require("@prisma/client");
const express_1 = __importDefault(require("express"));
const auth_1 = __importDefault(require("../../middlewares/auth"));
const delivery_controller_1 = require("./delivery.controller");
const router = express_1.default.Router();
// Plan / cancel deliveries
const MANAGE_ROLES = [client_1.UserRole.OWNER, client_1.UserRole.ADMIN];
// Start / confirm a trip (delivery staff only for their own deliveries - enforced in service)
const DRIVER_ROLES = [...MANAGE_ROLES, client_1.UserRole.DELIVERY_STAFF];
// Read access (sales reps only see their own orders' deliveries - enforced in service)
const READ_ROLES = [
    ...DRIVER_ROLES,
    client_1.UserRole.SALES_REPRESENTATIVE,
    client_1.UserRole.PRODUCTION_SUPERVISOR,
    client_1.UserRole.CASHIER,
    client_1.UserRole.ACCOUNTANT,
];
// NOTE: "/summary" and "/drivers" must stay above "/:id"
router.get("/summary", (0, auth_1.default)(...READ_ROLES), delivery_controller_1.DeliveryControllers.getDeliverySummary);
router.get("/drivers", (0, auth_1.default)(...MANAGE_ROLES), delivery_controller_1.DeliveryControllers.getDrivers);
router.get("/", (0, auth_1.default)(...READ_ROLES), delivery_controller_1.DeliveryControllers.getDeliveries);
router.get("/:id", (0, auth_1.default)(...READ_ROLES), delivery_controller_1.DeliveryControllers.getDeliveryById);
router.post("/", (0, auth_1.default)(...MANAGE_ROLES), delivery_controller_1.DeliveryControllers.createDelivery);
router.patch("/:id/start", (0, auth_1.default)(...DRIVER_ROLES), delivery_controller_1.DeliveryControllers.startDelivery);
router.patch("/:id/confirm", (0, auth_1.default)(...DRIVER_ROLES), delivery_controller_1.DeliveryControllers.confirmDelivery);
router.patch("/:id/cancel", (0, auth_1.default)(...MANAGE_ROLES), delivery_controller_1.DeliveryControllers.cancelDelivery);
exports.DeliveryRoutes = router;
// app routes-e:  router.use("/deliveries", DeliveryRoutes);
