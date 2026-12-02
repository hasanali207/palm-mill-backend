"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ClientControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const pick_1 = __importDefault(require("../../../shared/pick"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const client_services_1 = require("./client.services");
// ===============================
// CREATE CLIENT
// ===============================
const createClient = (0, catchAsync_1.default)(async (req, res) => {
    const result = await client_services_1.ClientServices.createClient(req.body, {
        id: req.user.id,
        role: req.user.role,
    });
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Client created successfully",
        data: result,
    });
});
// ===============================
// GET ALL CLIENTS
// ===============================
const getAllClients = (0, catchAsync_1.default)(async (req, res) => {
    const params = (0, pick_1.default)(req.query, ["searchTerm", "city", "salesRepId"]);
    const options = (0, pick_1.default)(req.query, ["page", "limit", "sortBy", "sortOrder"]);
    const result = await client_services_1.ClientServices.getAllClients(params, options, {
        id: req.user.id,
        role: req.user.role,
    });
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Clients retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
// ===============================
// GET CLIENT BY ID
// ===============================
const getClientById = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await client_services_1.ClientServices.getClientById(id, {
        id: req.user.id,
        role: req.user.role,
    });
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Client retrieved successfully",
        data: result,
    });
});
// ===============================
// UPDATE CLIENT
// ===============================
const updateClient = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await client_services_1.ClientServices.updateClient(id, req.body, {
        id: req.user.id,
        role: req.user.role,
    });
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Client updated successfully",
        data: result,
    });
});
const deleteClient = (0, catchAsync_1.default)(async (req, res) => {
    const id = (0, getParams_1.getParam)(req.params.id);
    const result = await client_services_1.ClientServices.deleteClient(id, {
        id: req.user.id,
        role: req.user.role,
    });
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Client deleted successfully",
        data: result,
    });
});
exports.ClientControllers = {
    createClient,
    getAllClients,
    getClientById,
    updateClient,
    deleteClient,
};
