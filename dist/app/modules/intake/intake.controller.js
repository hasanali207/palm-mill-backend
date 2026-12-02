"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntakeControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const millHelpers_1 = require("../../../helpers/millHelpers");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const pick_1 = __importDefault(require("../../../shared/pick"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const intake_service_1 = require("./intake.service");
const actorOf = (req) => ({ id: req.user.id, role: req.user.role });
const getString = (value) => typeof value === "string" && value.trim() ? value.trim() : undefined;
const createIntake = (0, catchAsync_1.default)(async (req, res) => {
    const result = await intake_service_1.IntakeServices.createIntake(req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Palm nut intake recorded successfully",
        data: result,
    });
});
const getIntakes = (0, catchAsync_1.default)(async (req, res) => {
    const options = (0, pick_1.default)(req.query, ["page", "limit", "sortBy", "sortOrder"]);
    const result = await intake_service_1.IntakeServices.getIntakes({
        searchTerm: getString(req.query.searchTerm),
        farmerId: getString(req.query.farmerId),
        storageAreaId: getString(req.query.storageAreaId),
        status: getString(req.query.status),
        decision: getString(req.query.decision),
        date: getString(req.query.date),
        from: getString(req.query.from),
        to: getString(req.query.to),
        waitingOnly: req.query.waitingOnly === "true",
    }, options);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Intakes retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
const getIntakeById = (0, catchAsync_1.default)(async (req, res) => {
    const result = await intake_service_1.IntakeServices.getIntakeById((0, getParams_1.getParam)(req.params.id));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Intake retrieved successfully",
        data: result,
    });
});
const updateIntake = (0, catchAsync_1.default)(async (req, res) => {
    const result = await intake_service_1.IntakeServices.updateIntake((0, getParams_1.getParam)(req.params.id), req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Intake updated successfully",
        data: result,
    });
});
const getIntakeReceipt = (0, catchAsync_1.default)(async (req, res) => {
    const lang = getString(req.query.lang);
    const result = await intake_service_1.IntakeServices.getIntakeReceipt((0, getParams_1.getParam)(req.params.id), lang ? (0, millHelpers_1.asLocale)(lang) : undefined);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Receipt ready",
        data: result,
    });
});
exports.IntakeControllers = {
    createIntake,
    getIntakes,
    getIntakeById,
    updateIntake,
    getIntakeReceipt,
};
