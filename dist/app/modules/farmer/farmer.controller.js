"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FarmerControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const pick_1 = __importDefault(require("../../../shared/pick"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const farmer_service_1 = require("./farmer.service");
const actorOf = (req) => ({ id: req.user.id, role: req.user.role });
const createFarmer = (0, catchAsync_1.default)(async (req, res) => {
    const result = await farmer_service_1.FarmerServices.createFarmer(req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Farmer registered successfully",
        data: result,
    });
});
const getAllFarmers = (0, catchAsync_1.default)(async (req, res) => {
    const params = (0, pick_1.default)(req.query, ["searchTerm", "village", "isActive"]);
    const options = (0, pick_1.default)(req.query, ["page", "limit", "sortBy", "sortOrder"]);
    const result = await farmer_service_1.FarmerServices.getAllFarmers(params, options);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Farmers retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
const getFarmerById = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await farmer_service_1.FarmerServices.getFarmerById(id);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Farmer retrieved successfully",
        data: result,
    });
});
const getStatement = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await farmer_service_1.FarmerServices.getStatement(id, {
        from: typeof req.query.from === "string" ? req.query.from : undefined,
        to: typeof req.query.to === "string" ? req.query.to : undefined,
    });
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Supplier statement retrieved successfully",
        data: result,
    });
});
const updateFarmer = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await farmer_service_1.FarmerServices.updateFarmer(id, req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Farmer updated successfully",
        data: result,
    });
});
exports.FarmerControllers = {
    createFarmer,
    getAllFarmers,
    getFarmerById,
    getStatement,
    updateFarmer,
};
