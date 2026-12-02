"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MachineControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const machine_service_1 = require("./machine.service");
const actorOf = (req) => ({ id: req.user.id, role: req.user.role });
const getString = (value) => typeof value === "string" && value.trim() ? value.trim() : undefined;
const getMachines = (0, catchAsync_1.default)(async (req, res) => {
    const result = await machine_service_1.MachineServices.getMachines(req.query.includeInactive === "true");
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Machines retrieved successfully",
        data: result,
    });
});
const createMachine = (0, catchAsync_1.default)(async (req, res) => {
    const result = await machine_service_1.MachineServices.createMachine(req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Machine added",
        data: result,
    });
});
const updateMachine = (0, catchAsync_1.default)(async (req, res) => {
    const result = await machine_service_1.MachineServices.updateMachine((0, getParams_1.getParam)(req.params.id), req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Machine updated",
        data: result,
    });
});
const createEvent = (0, catchAsync_1.default)(async (req, res) => {
    const result = await machine_service_1.MachineServices.createEvent(req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Machine status saved",
        data: result,
    });
});
const updateEvent = (0, catchAsync_1.default)(async (req, res) => {
    const result = await machine_service_1.MachineServices.updateEvent((0, getParams_1.getParam)(req.params.eventId), req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Machine event updated",
        data: result,
    });
});
const getEvents = (0, catchAsync_1.default)(async (req, res) => {
    const result = await machine_service_1.MachineServices.getEvents({
        date: getString(req.query.date),
        machineId: getString(req.query.machineId),
    });
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Machine events retrieved successfully",
        data: result,
    });
});
const getDailySummary = (0, catchAsync_1.default)(async (req, res) => {
    const result = await machine_service_1.MachineServices.getDailySummary(getString(req.query.date));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Machine uptime / downtime retrieved successfully",
        data: result,
    });
});
exports.MachineControllers = {
    getMachines,
    createMachine,
    updateMachine,
    createEvent,
    updateEvent,
    getEvents,
    getDailySummary,
};
