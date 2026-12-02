"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillSyncControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const millSync_service_1 = require("./millSync.service");
const getBootstrap = (0, catchAsync_1.default)(async (req, res) => {
    const since = typeof req.query.since === "string" ? req.query.since : undefined;
    const result = await millSync_service_1.MillSyncServices.getBootstrap(since, req.user?.id);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Offline data ready",
        data: result,
    });
});
exports.MillSyncControllers = { getBootstrap };
