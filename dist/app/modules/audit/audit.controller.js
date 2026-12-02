"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.auditLogController = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const audit_service_1 = require("./audit.service");
// =====================================================
// GET ALL AUDIT LOGS
// =====================================================
const getAuditLogs = (0, catchAsync_1.default)(async (req, res) => {
    const result = await audit_service_1.auditService.list({
        searchTerm: req.query.searchTerm,
        entity: req.query.entity,
        entityId: req.query.entityId,
        userId: req.query.userId,
        action: req.query.action,
        from: req.query.from,
        to: req.query.to,
    }, req.query);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Audit logs retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
// =====================================================
// GET AUDIT LOG BY ID
// =====================================================
const getAuditLogById = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await audit_service_1.auditService.getById(id);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Audit log retrieved successfully",
        data: result,
    });
});
// =====================================================
// EXPORT CONTROLLER
// =====================================================
exports.auditLogController = {
    getAuditLogs,
    getAuditLogById,
};
