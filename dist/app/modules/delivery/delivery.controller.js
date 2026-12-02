"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DeliveryControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const pick_1 = __importDefault(require("../../../shared/pick"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const delivery_service_1 = require("./delivery.service");
const paginationKeys = ["limit", "page", "sortBy", "sortOrder"];
const getString = (value) => typeof value === "string" && value.trim() ? value.trim() : undefined;
const getActor = (req) => {
    const user = req.user;
    return { id: user.id, role: user.role };
};
const createDelivery = (0, catchAsync_1.default)(async (req, res) => {
    const result = await delivery_service_1.DeliveryServices.createDelivery(req.body, getActor(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Delivery created successfully",
        data: result,
    });
});
const getDeliveries = (0, catchAsync_1.default)(async (req, res) => {
    const options = (0, pick_1.default)(req.query, paginationKeys);
    const result = await delivery_service_1.DeliveryServices.getDeliveries({
        searchTerm: getString(req.query.searchTerm),
        status: getString(req.query.status),
        orderId: getString(req.query.orderId),
        driverId: getString(req.query.driverId),
        from: getString(req.query.from),
        to: getString(req.query.to),
    }, options, getActor(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Deliveries retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
const getDeliverySummary = (0, catchAsync_1.default)(async (req, res) => {
    const result = await delivery_service_1.DeliveryServices.getDeliverySummary(getActor(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Delivery summary retrieved successfully",
        data: result,
    });
});
const getDrivers = (0, catchAsync_1.default)(async (_req, res) => {
    const result = await delivery_service_1.DeliveryServices.getDrivers();
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Drivers retrieved successfully",
        data: result,
    });
});
const getDeliveryById = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await delivery_service_1.DeliveryServices.getDeliveryById(id, getActor(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Delivery retrieved successfully",
        data: result,
    });
});
const startDelivery = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await delivery_service_1.DeliveryServices.startDelivery(id, getActor(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Delivery started successfully",
        data: result,
    });
});
const confirmDelivery = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await delivery_service_1.DeliveryServices.confirmDelivery(id, req.body, getActor(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Delivery confirmed successfully",
        data: result,
    });
});
const cancelDelivery = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await delivery_service_1.DeliveryServices.cancelDelivery(id, req.body.reason, getActor(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Delivery cancelled successfully",
        data: result,
    });
});
exports.DeliveryControllers = {
    createDelivery,
    getDeliveries,
    getDeliverySummary,
    getDrivers,
    getDeliveryById,
    startDelivery,
    confirmDelivery,
    cancelDelivery,
};
