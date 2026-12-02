"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.KernelControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const pick_1 = __importDefault(require("../../../shared/pick"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const kernel_service_1 = require("./kernel.service");
const actorOf = (req) => ({ id: req.user.id, role: req.user.role });
const getString = (value) => typeof value === "string" && value.trim() ? value.trim() : undefined;
const createKernelRecord = (0, catchAsync_1.default)(async (req, res) => {
    const result = await kernel_service_1.KernelServices.createKernelRecord(req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Palm kernel record saved",
        data: result,
    });
});
const getKernelRecords = (0, catchAsync_1.default)(async (req, res) => {
    const options = (0, pick_1.default)(req.query, ["page", "limit", "sortBy", "sortOrder"]);
    const result = await kernel_service_1.KernelServices.getKernelRecords({
        date: getString(req.query.date),
        from: getString(req.query.from),
        to: getString(req.query.to),
        batchId: getString(req.query.batchId),
    }, options);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Palm kernel records retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
const updateKernelRecord = (0, catchAsync_1.default)(async (req, res) => {
    const result = await kernel_service_1.KernelServices.updateKernelRecord((0, getParams_1.getParam)(req.params.id), req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Palm kernel record updated",
        data: result,
    });
});
exports.KernelControllers = {
    createKernelRecord,
    getKernelRecords,
    updateKernelRecord,
};
