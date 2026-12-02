"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.paymentController = void 0;
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const pick_1 = __importDefault(require("../../../shared/pick"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const payment_constant_1 = require("./payment.constant");
const payment_service_1 = require("./payment.service");
const getActorId = (req) => {
    const userId = req.user?.id;
    if (!userId) {
        throw new ApiErrors_1.default(401, "Authenticated user not found");
    }
    return userId;
};
const create = (0, catchAsync_1.default)(async (req, res) => {
    const result = await payment_service_1.paymentService.createPayment(req.body, getActorId(req));
    (0, sendResponse_1.default)(res, {
        statusCode: 201,
        success: true,
        message: "Payment recorded successfully",
        data: result,
    });
});
const list = (0, catchAsync_1.default)(async (req, res) => {
    const filters = (0, pick_1.default)(req.query, payment_constant_1.paymentFilterAbleFields);
    const options = (0, pick_1.default)(req.query, ["limit", "page", "sortBy", "sortOrder"]);
    const result = await payment_service_1.paymentService.listPayments(filters, options);
    (0, sendResponse_1.default)(res, {
        statusCode: 200,
        success: true,
        message: "Payments retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
const refund = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await payment_service_1.paymentService.refundPayment(id, Number(req.body.amount), req.body.reason, getActorId(req), req.body.idempotencyKey);
    (0, sendResponse_1.default)(res, {
        statusCode: 201,
        success: true,
        message: "Refund recorded successfully",
        data: result,
    });
});
exports.paymentController = {
    create,
    list,
    refund,
};
