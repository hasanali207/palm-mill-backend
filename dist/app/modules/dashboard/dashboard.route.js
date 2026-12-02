"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.dashboardRoutes = void 0;
const client_1 = require("@prisma/client");
const express_1 = __importDefault(require("express"));
const auth_1 = __importDefault(require("../../middlewares/auth"));
const dashboard_controller_1 = require("./dashboard.controller");
const router = express_1.default.Router();
// Dashboard exposes financial and operational summaries, so restrict it to owner/admin.
router.get("/", (0, auth_1.default)(client_1.UserRole.OWNER, client_1.UserRole.ADMIN), dashboard_controller_1.dashboardController.getDashboardSummary);
exports.dashboardRoutes = router;
