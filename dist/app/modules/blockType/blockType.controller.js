"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.blockTypeController = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const blockType_service_1 = require("./blockType.service");
// CREATE
const create = (0, catchAsync_1.default)(async (req, res) => {
    const result = await blockType_service_1.blockTypeService.create(req.body);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Block type created successfully",
        data: result,
    });
});
// LIST
const list = (0, catchAsync_1.default)(async (req, res) => {
    const result = await blockType_service_1.blockTypeService.list({
        searchTerm: req.query.searchTerm ? String(req.query.searchTerm) : undefined,
        isActive: req.query.isActive !== undefined ? String(req.query.isActive) : undefined,
    });
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Block types retrieved successfully",
        data: result,
    });
});
// GET SINGLE
const getById = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await blockType_service_1.blockTypeService.getById(id);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Block type retrieved successfully",
        data: result,
    });
});
// UPDATE
const update = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await blockType_service_1.blockTypeService.update(id, req.body);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Block type updated successfully",
        data: result,
    });
});
// DELETE
const remove = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await blockType_service_1.blockTypeService.remove(id);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Block type deleted successfully",
        data: result,
    });
});
exports.blockTypeController = {
    create,
    list,
    getById,
    update,
    remove,
};
