"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StorageAreaControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const storageArea_service_1 = require("./storageArea.service");
const actorOf = (req) => ({ id: req.user.id, role: req.user.role });
const getStorageAreas = (0, catchAsync_1.default)(async (req, res) => {
    const result = await storageArea_service_1.StorageAreaServices.getStorageAreas(req.query.includeInactive === "true");
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Storage areas retrieved successfully",
        data: result,
    });
});
const getStorageAreaById = (0, catchAsync_1.default)(async (req, res) => {
    const result = await storageArea_service_1.StorageAreaServices.getStorageAreaById((0, getParams_1.getParam)(req.params.id));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Storage area retrieved successfully",
        data: result,
    });
});
const createStorageArea = (0, catchAsync_1.default)(async (req, res) => {
    const result = await storageArea_service_1.StorageAreaServices.createStorageArea(req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Storage area created successfully",
        data: result,
    });
});
const updateStorageArea = (0, catchAsync_1.default)(async (req, res) => {
    const result = await storageArea_service_1.StorageAreaServices.updateStorageArea((0, getParams_1.getParam)(req.params.id), req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Storage area updated successfully",
        data: result,
    });
});
exports.StorageAreaControllers = {
    getStorageAreas,
    getStorageAreaById,
    createStorageArea,
    updateStorageArea,
};
