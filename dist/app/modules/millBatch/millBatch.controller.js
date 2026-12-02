"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillBatchControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const pick_1 = __importDefault(require("../../../shared/pick"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const millBatch_service_1 = require("./millBatch.service");
const actorOf = (req) => ({ id: req.user.id, role: req.user.role });
const getString = (value) => typeof value === "string" && value.trim() ? value.trim() : undefined;
const createBatch = (0, catchAsync_1.default)(async (req, res) => {
    const result = await millBatch_service_1.MillBatchServices.createBatch(req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Processing batch started",
        data: result,
    });
});
const getBatches = (0, catchAsync_1.default)(async (req, res) => {
    const options = (0, pick_1.default)(req.query, ["page", "limit", "sortBy", "sortOrder"]);
    const result = await millBatch_service_1.MillBatchServices.getBatches({
        status: getString(req.query.status),
        stageId: getString(req.query.stageId),
        shift: getString(req.query.shift),
        date: getString(req.query.date),
        searchTerm: getString(req.query.searchTerm),
    }, options);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Batches retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
const getBatchById = (0, catchAsync_1.default)(async (req, res) => {
    const result = await millBatch_service_1.MillBatchServices.getBatchById((0, getParams_1.getParam)(req.params.id));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Batch retrieved successfully",
        data: result,
    });
});
const addStage = (0, catchAsync_1.default)(async (req, res) => {
    const result = await millBatch_service_1.MillBatchServices.addStage((0, getParams_1.getParam)(req.params.id), req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Stage recorded",
        data: result,
    });
});
const updateStage = (0, catchAsync_1.default)(async (req, res) => {
    const result = await millBatch_service_1.MillBatchServices.updateStage((0, getParams_1.getParam)(req.params.id), (0, getParams_1.getParam)(req.params.stageId), req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Stage updated",
        data: result,
    });
});
const completeBatch = (0, catchAsync_1.default)(async (req, res) => {
    const result = await millBatch_service_1.MillBatchServices.completeBatch((0, getParams_1.getParam)(req.params.id), req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: result.status === "AWAITING_APPROVAL" ? "Batch closed — waiting for approval" : "Batch completed",
        data: result,
    });
});
const approveBatch = (0, catchAsync_1.default)(async (req, res) => {
    const result = await millBatch_service_1.MillBatchServices.approveBatch((0, getParams_1.getParam)(req.params.id), req.body?.note, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Batch approved",
        data: result,
    });
});
const reopenBatch = (0, catchAsync_1.default)(async (req, res) => {
    const result = await millBatch_service_1.MillBatchServices.reopenBatch((0, getParams_1.getParam)(req.params.id), req.body?.reason, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Batch re-opened",
        data: result,
    });
});
const cancelBatch = (0, catchAsync_1.default)(async (req, res) => {
    const result = await millBatch_service_1.MillBatchServices.cancelBatch((0, getParams_1.getParam)(req.params.id), req.body.reason, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Batch cancelled, palm nuts returned to storage",
        data: result,
    });
});
exports.MillBatchControllers = {
    createBatch,
    getBatches,
    getBatchById,
    addStage,
    updateStage,
    completeBatch,
    approveBatch,
    reopenBatch,
    cancelBatch,
};
