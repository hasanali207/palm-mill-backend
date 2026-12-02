"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.inventoryController = void 0;
const http_status_1 = __importDefault(require("http-status"));
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const pick_1 = __importDefault(require("../../../shared/pick"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const inventory_service_1 = require("./inventory.service");
const summary = (0, catchAsync_1.default)(async (_req, res) => {
    const result = await inventory_service_1.inventoryService.summary();
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Inventory Summary Retrieved Successfully",
        data: result,
    });
});
const getAllInventory = (0, catchAsync_1.default)(async (req, res) => {
    const filters = (0, pick_1.default)(req.query, ["searchTerm", "blockTypeId", "isActive"]);
    const options = (0, pick_1.default)(req.query, ["limit", "page", "sortBy", "sortOrder"]);
    const result = await inventory_service_1.inventoryService.getAllInventory(filters, options);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Inventory Data Retrieved Successfully",
        meta: result.meta,
        data: result.data,
    });
});
const adjust = (0, catchAsync_1.default)(async (req, res) => {
    const result = await inventory_service_1.inventoryService.adjust(req.body, req.user.id);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Inventory Adjusted Successfully",
        data: result,
    });
});
const damage = (0, catchAsync_1.default)(async (req, res) => {
    const result = await inventory_service_1.inventoryService.damage(req.body, req.user.id);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Damaged Stock Recorded Successfully",
        data: result,
    });
});
exports.inventoryController = {
    summary,
    getAllInventory,
    adjust,
    damage,
};
