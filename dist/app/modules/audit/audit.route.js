"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.auditLogRoutes = void 0;
const express_1 = __importDefault(require("express"));
// তোমার project-এর auth ও role middleware-এর path অনুযায়ী import করবে
const client_1 = require("@prisma/client");
const auth_1 = __importDefault(require("../../middlewares/auth"));
const audit_controller_1 = require("./audit.controller");
const router = express_1.default.Router();
router.get("/", (0, auth_1.default)(client_1.UserRole.OWNER, client_1.UserRole.ADMIN), audit_controller_1.auditLogController.getAuditLogs);
router.get("/:id", (0, auth_1.default)(client_1.UserRole.OWNER, client_1.UserRole.ADMIN), audit_controller_1.auditLogController.getAuditLogById);
exports.auditLogRoutes = router;
