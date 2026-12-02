"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProductionControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const pick_1 = __importDefault(require("../../../shared/pick"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const production_service_1 = require("./production.service");
const paginationKeys = ["limit", "page", "sortBy", "sortOrder"];
const getString = (value) => typeof value === "string" && value.trim() ? value.trim() : undefined;
const createBatch = (0, catchAsync_1.default)(async (req, res) => {
    const result = await production_service_1.ProductionServices.createBatch(req.body, req.user.id);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Production batch created successfully",
        data: result,
    });
});
const getBatches = (0, catchAsync_1.default)(async (req, res) => {
    const options = (0, pick_1.default)(req.query, paginationKeys);
    const result = await production_service_1.ProductionServices.getBatches({
        searchTerm: getString(req.query.searchTerm),
        qualityStatus: getString(req.query.qualityStatus),
        blockTypeId: getString(req.query.blockTypeId),
        readyOnly: req.query.readyOnly === "true",
    }, options);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Production batches retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
const getBatchSummary = (0, catchAsync_1.default)(async (_req, res) => {
    const result = await production_service_1.ProductionServices.getBatchSummary();
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Batch summary retrieved successfully",
        data: result,
    });
});
const approveQuality = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await production_service_1.ProductionServices.approveQuality(id, req.body.approved, req.user.id, req.body.reason);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: req.body.approved
            ? "Batch quality approved"
            : "Batch quality rejected",
        data: result,
    });
});
const createSchedule = (0, catchAsync_1.default)(async (req, res) => {
    const result = await production_service_1.ProductionServices.createSchedule(req.body, req.user.id);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Production scheduled successfully",
        data: result,
    });
});
const getSchedule = (0, catchAsync_1.default)(async (req, res) => {
    const options = (0, pick_1.default)(req.query, paginationKeys);
    const result = await production_service_1.ProductionServices.getSchedule({
        from: getString(req.query.from),
        to: getString(req.query.to),
        blockTypeId: getString(req.query.blockTypeId),
    }, options);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Production schedule retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
const allocateStock = (0, catchAsync_1.default)(async (req, res) => {
    const result = await production_service_1.ProductionServices.allocateStock(req.body, req.user.id);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Stock allocated successfully",
        data: result,
    });
});
const releaseAllocation = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await production_service_1.ProductionServices.releaseAllocation(id, req.body.quantity, req.body.reason, req.user.id);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Stock released successfully",
        data: result,
    });
});
const getAllocations = (0, catchAsync_1.default)(async (req, res) => {
    const options = (0, pick_1.default)(req.query, paginationKeys);
    const result = await production_service_1.ProductionServices.getAllocations({
        orderId: getString(req.query.orderId),
        batchId: getString(req.query.batchId),
    }, options);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Stock allocations retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
exports.ProductionControllers = {
    createBatch,
    getBatches,
    getBatchSummary,
    approveQuality,
    createSchedule,
    getSchedule,
    allocateStock,
    releaseAllocation,
    getAllocations,
};
