"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProductionRoutes = void 0;
const client_1 = require("@prisma/client");
const express_1 = __importDefault(require("express"));
const auth_1 = __importDefault(require("../../middlewares/auth"));
const production_controller_1 = require("./production.controller");
const router = express_1.default.Router();
// Write access
const PRODUCTION_ROLES = [
    client_1.UserRole.OWNER,
    client_1.UserRole.ADMIN,
    client_1.UserRole.PRODUCTION_SUPERVISOR,
];
// Read access
const READ_ROLES = [
    ...PRODUCTION_ROLES,
    client_1.UserRole.SALES_REPRESENTATIVE,
    client_1.UserRole.DELIVERY_STAFF,
];
// ---------------------------------------------------------------
// Batches  (keep "/batches/summary" above any "/batches/:id" route)
// ---------------------------------------------------------------
router.get("/batches/summary", (0, auth_1.default)(...READ_ROLES), production_controller_1.ProductionControllers.getBatchSummary);
router.get("/batches", (0, auth_1.default)(...READ_ROLES), production_controller_1.ProductionControllers.getBatches);
router.post("/batches", (0, auth_1.default)(...PRODUCTION_ROLES), production_controller_1.ProductionControllers.createBatch);
router.patch("/batches/:id/quality", (0, auth_1.default)(...PRODUCTION_ROLES), production_controller_1.ProductionControllers.approveQuality);
// ---------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------
router.get("/schedule", (0, auth_1.default)(...READ_ROLES), production_controller_1.ProductionControllers.getSchedule);
router.post("/schedule", (0, auth_1.default)(...PRODUCTION_ROLES), production_controller_1.ProductionControllers.createSchedule);
// ---------------------------------------------------------------
// Stock allocation
// ---------------------------------------------------------------
router.get("/allocations", (0, auth_1.default)(...READ_ROLES), production_controller_1.ProductionControllers.getAllocations);
router.post("/allocate", (0, auth_1.default)(...PRODUCTION_ROLES), production_controller_1.ProductionControllers.allocateStock);
router.post("/allocations/:id/release", (0, auth_1.default)(...PRODUCTION_ROLES), production_controller_1.ProductionControllers.releaseAllocation);
exports.ProductionRoutes = router;
// app routes-e:  router.use("/productions", ProductionRoutes);
