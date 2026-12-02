"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.reportController = void 0;
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const report_service_1 = require("./report.service");
const getOrders = (0, catchAsync_1.default)(async (req, res) => {
    const result = await report_service_1.reportService.orders(req.query, {
        page: Number(req.query.page) || 1,
        limit: Math.min(Number(req.query.limit) || 10, 100), // cap page size
    }, req.user);
    res.status(200).json({
        success: true,
        message: "Orders report retrieved successfully",
        data: result,
    });
});
const getPayments = (0, catchAsync_1.default)(async (req, res) => {
    const result = await report_service_1.reportService.payments(req.query, {
        page: Number(req.query.page) || 1,
        limit: Math.min(Number(req.query.limit) || 10, 100), // cap page size
    }, req.user);
    res.status(200).json({
        success: true,
        message: "Payments report retrieved successfully",
        data: result,
    });
});
const exportOrders = (0, catchAsync_1.default)(async (req, res) => {
    const result = await report_service_1.reportService.exportOrders(req.query, req.user);
    res.status(200).json({
        success: true,
        message: "Orders export data retrieved successfully",
        data: result,
    });
});
const exportPayments = (0, catchAsync_1.default)(async (req, res) => {
    const result = await report_service_1.reportService.exportPayments(req.query, req.user);
    res.status(200).json({
        success: true,
        message: "Payments export data retrieved successfully",
        data: result,
    });
});
exports.reportController = {
    getOrders,
    getPayments,
    exportOrders,
    exportPayments,
};
