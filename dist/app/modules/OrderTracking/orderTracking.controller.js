"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderTrackingController = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const orderTracking_services_1 = require("./orderTracking.services");
const getOrderTracking = (0, catchAsync_1.default)(async (req, res) => {
    const orderNumber = (0, getParams_1.getParam)(req.params.orderNumber);
    let trackingNumber;
    try {
        trackingNumber = decodeURIComponent(orderNumber).trim();
    }
    catch {
        throw new ApiErrors_1.default(http_status_1.default.BAD_REQUEST, "Invalid tracking number");
    }
    const result = await orderTracking_services_1.OrderTrackingService.getOrderTracking(orderNumber);
    (0, sendResponse_1.default)(res, {
        statusCode: 200,
        success: true,
        message: "Shipment tracking retrieved successfully",
        data: result,
    });
});
exports.OrderTrackingController = {
    getOrderTracking,
};
