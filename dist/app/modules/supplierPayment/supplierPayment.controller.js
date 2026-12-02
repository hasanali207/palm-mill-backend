"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SupplierPaymentControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const pick_1 = __importDefault(require("../../../shared/pick"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const supplierPayment_service_1 = require("./supplierPayment.service");
const actorOf = (req) => ({ id: req.user.id, role: req.user.role });
const getString = (value) => typeof value === "string" && value.trim() ? value.trim() : undefined;
const createPayment = (0, catchAsync_1.default)(async (req, res) => {
    const result = await supplierPayment_service_1.SupplierPaymentServices.createPayment(req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: result.status === "PENDING" ? "Saved — waiting for approval" : "Payment saved",
        data: result,
    });
});
const getPayments = (0, catchAsync_1.default)(async (req, res) => {
    const options = (0, pick_1.default)(req.query, ["page", "limit"]);
    const result = await supplierPayment_service_1.SupplierPaymentServices.getPayments({
        farmerId: getString(req.query.farmerId),
        type: getString(req.query.type),
        status: getString(req.query.status),
        date: getString(req.query.date),
        from: getString(req.query.from),
        to: getString(req.query.to),
    }, options);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Payments retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
const approvePayment = (0, catchAsync_1.default)(async (req, res) => {
    const result = await supplierPayment_service_1.SupplierPaymentServices.approvePayment((0, getParams_1.getParam)(req.params.id), actorOf(req));
    (0, sendResponse_1.default)(res, { statusCode: http_status_1.default.OK, success: true, message: "Payment approved", data: result });
});
const voidPayment = (0, catchAsync_1.default)(async (req, res) => {
    const result = await supplierPayment_service_1.SupplierPaymentServices.voidPayment((0, getParams_1.getParam)(req.params.id), req.body.reason, actorOf(req));
    (0, sendResponse_1.default)(res, { statusCode: http_status_1.default.OK, success: true, message: "Payment voided", data: result });
});
const getPayables = (0, catchAsync_1.default)(async (req, res) => {
    const result = await supplierPayment_service_1.SupplierPaymentServices.getPayables({
        onlyOwed: req.query.onlyOwed === "true",
        searchTerm: getString(req.query.searchTerm),
    });
    (0, sendResponse_1.default)(res, { statusCode: http_status_1.default.OK, success: true, message: "Supplier balances retrieved", data: result });
});
const getPaymentReceipt = (0, catchAsync_1.default)(async (req, res) => {
    const result = await supplierPayment_service_1.SupplierPaymentServices.getPaymentReceipt((0, getParams_1.getParam)(req.params.id));
    (0, sendResponse_1.default)(res, { statusCode: http_status_1.default.OK, success: true, message: "Receipt ready", data: result });
});
exports.SupplierPaymentControllers = {
    createPayment,
    getPayments,
    approvePayment,
    voidPayment,
    getPayables,
    getPaymentReceipt,
};
