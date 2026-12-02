"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.QuoteRequestControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const pick_1 = __importDefault(require("../../../shared/pick"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const quoteRequest_service_1 = require("./quoteRequest.service");
const actorOf = (req) => ({ id: req.user.id, role: req.user.role });
const metaOf = (req) => ({
    ip: req.ip ?? null,
    userAgent: String(req.headers["user-agent"] ?? "") || null,
});
// =====================================================================
// PUBLIC (website)
// =====================================================================
const getPublicBlockTypes = (0, catchAsync_1.default)(async (_req, res) => {
    const result = await quoteRequest_service_1.QuoteRequestServices.getPublicBlockTypes();
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Block types retrieved successfully",
        data: result,
    });
});
const getOtpChannels = (0, catchAsync_1.default)(async (_req, res) => {
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Verification channels retrieved",
        data: quoteRequest_service_1.QuoteRequestServices.getOtpChannels(),
    });
});
const sendOtp = (0, catchAsync_1.default)(async (req, res) => {
    const result = await quoteRequest_service_1.QuoteRequestServices.sendOtp(req.body, metaOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Verification code sent",
        data: result,
    });
});
const verifyOtp = (0, catchAsync_1.default)(async (req, res) => {
    const result = await quoteRequest_service_1.QuoteRequestServices.verifyOtp(req.body);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Verified successfully",
        data: result,
    });
});
const createQuoteRequest = (0, catchAsync_1.default)(async (req, res) => {
    const result = await quoteRequest_service_1.QuoteRequestServices.createQuoteRequest(req.body, metaOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Your quote request has been received",
        data: result,
    });
});
// =====================================================================
// STAFF (dashboard)
// =====================================================================
const getQuoteRequests = (0, catchAsync_1.default)(async (req, res) => {
    const filters = (0, pick_1.default)(req.query, [
        "searchTerm",
        "status",
        "source",
        "assignedToId",
        "from",
        "to",
    ]);
    const options = (0, pick_1.default)(req.query, ["page", "limit", "sortBy", "sortOrder"]);
    const result = await quoteRequest_service_1.QuoteRequestServices.getQuoteRequests(filters, options, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Quote requests retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
const getSummary = (0, catchAsync_1.default)(async (req, res) => {
    const result = await quoteRequest_service_1.QuoteRequestServices.getSummary(actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Quote request summary retrieved successfully",
        data: result,
    });
});
const getById = (0, catchAsync_1.default)(async (req, res) => {
    const result = await quoteRequest_service_1.QuoteRequestServices.getById((0, getParams_1.getParam)(req.params.id), actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Quote request retrieved successfully",
        data: result,
    });
});
const assign = (0, catchAsync_1.default)(async (req, res) => {
    const salesRepId = typeof req.body.salesRepId === "string" && req.body.salesRepId.trim()
        ? req.body.salesRepId.trim()
        : null;
    const result = await quoteRequest_service_1.QuoteRequestServices.assign((0, getParams_1.getParam)(req.params.id), salesRepId, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: salesRepId ? "Quote request assigned" : "Quote request unassigned",
        data: result,
    });
});
const updateStatus = (0, catchAsync_1.default)(async (req, res) => {
    const result = await quoteRequest_service_1.QuoteRequestServices.updateStatus((0, getParams_1.getParam)(req.params.id), req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Quote request status updated",
        data: result,
    });
});
const convertToOrder = (0, catchAsync_1.default)(async (req, res) => {
    const result = await quoteRequest_service_1.QuoteRequestServices.convertToOrder((0, getParams_1.getParam)(req.params.id), req.body ?? {}, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: result.alreadyConverted ? http_status_1.default.OK : http_status_1.default.CREATED,
        success: true,
        message: result.alreadyConverted
            ? "Quote request was already converted"
            : `Order ${result.order.orderNumber} created from quote request`,
        data: result,
    });
});
exports.QuoteRequestControllers = {
    getPublicBlockTypes,
    getOtpChannels,
    sendOtp,
    verifyOtp,
    createQuoteRequest,
    getQuoteRequests,
    getSummary,
    getById,
    assign,
    updateStatus,
    convertToOrder,
};
