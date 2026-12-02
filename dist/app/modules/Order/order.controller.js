"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const order_services_1 = require("./order.services");
// ========================================
// CREATE ORDER
// ========================================
const createOrder = (0, catchAsync_1.default)(async (req, res) => {
    const actor = {
        id: req.user.id,
        role: req.user.role,
    };
    const result = await order_services_1.OrderServices.createOrder(req.body, actor);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Order created successfully",
        data: result,
    });
});
// ========================================
// GET ALL ORDERS
// ========================================
const getAllOrders = (0, catchAsync_1.default)(async (req, res) => {
    const { searchTerm, status, clientId, page, limit, sortBy, sortOrder } = req.query;
    const filters = {
        ...(searchTerm && {
            searchTerm: String(searchTerm),
        }),
        ...(status && {
            status: String(status),
        }),
        ...(clientId && {
            clientId: String(clientId),
        }),
    };
    const options = {
        page: Number(page) || 1,
        limit: Number(limit) || 10,
        sortBy: sortBy ? String(sortBy) : "createdAt",
        sortOrder: sortOrder === "asc" ? "asc" : "desc",
    };
    const actor = {
        id: req.user.id,
        role: req.user.role,
    };
    const result = await order_services_1.OrderServices.getAllOrders(filters, options, actor);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Orders retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
// ========================================
// GET SINGLE ORDER
// ========================================
const getOrderById = (0, catchAsync_1.default)(async (req, res) => {
    const actor = {
        id: req.user.id,
        role: req.user.role,
    };
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await order_services_1.OrderServices.getOrderById(id, actor);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Order retrieved successfully",
        data: result,
    });
});
// ========================================
// CANCEL ORDER
// ========================================
const cancelOrder = (0, catchAsync_1.default)(async (req, res) => {
    const actor = {
        id: req.user.id,
        role: req.user.role,
    };
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await order_services_1.OrderServices.cancelOrder(id, req.body.reason, actor);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Order cancelled successfully",
        data: result,
    });
});
// ========================================
// CHANGE ORDER STATUS
// ========================================
const changeStatus = (0, catchAsync_1.default)(async (req, res) => {
    const actor = {
        id: req.user.id,
        role: req.user.role,
    };
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await order_services_1.OrderServices.changeStatus(id, req.body.status, actor, req.body.reason);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Order status updated successfully",
        data: result,
    });
});
// ========================================
// EXPORT CONTROLLER
// ========================================
exports.OrderControllers = {
    createOrder,
    getAllOrders,
    getOrderById,
    cancelOrder,
    changeStatus,
};
