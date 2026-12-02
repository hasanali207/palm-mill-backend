"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillConfigControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const millConfig_service_1 = require("./millConfig.service");
const actorOf = (req) => ({ id: req.user.id, role: req.user.role });
const ok = (res, message, data, statusCode = http_status_1.default.OK) => (0, sendResponse_1.default)(res, { statusCode, success: true, message, data });
// settings
const getSettings = (0, catchAsync_1.default)(async (_req, res) => {
    ok(res, "Settings retrieved", await millConfig_service_1.MillConfigServices.getSettings());
});
const updateSettings = (0, catchAsync_1.default)(async (req, res) => {
    ok(res, "Settings saved", await millConfig_service_1.MillConfigServices.updateSettings(req.body, actorOf(req)));
});
// grades
const getGrades = (0, catchAsync_1.default)(async (req, res) => {
    ok(res, "Grades retrieved", await millConfig_service_1.MillConfigServices.getGrades(req.query.includeInactive === "true"));
});
const createGrade = (0, catchAsync_1.default)(async (req, res) => {
    ok(res, "Grade created", await millConfig_service_1.MillConfigServices.createGrade(req.body, actorOf(req)), http_status_1.default.CREATED);
});
const updateGrade = (0, catchAsync_1.default)(async (req, res) => {
    ok(res, "Grade updated", await millConfig_service_1.MillConfigServices.updateGrade((0, getParams_1.getParam)(req.params.id), req.body, actorOf(req)));
});
// prices
const getPrices = (0, catchAsync_1.default)(async (req, res) => {
    ok(res, "Prices retrieved", await millConfig_service_1.MillConfigServices.getPrices({
        gradeId: typeof req.query.gradeId === "string" ? req.query.gradeId : undefined,
        includeEnded: req.query.includeEnded === "true",
    }));
});
const createPrice = (0, catchAsync_1.default)(async (req, res) => {
    ok(res, "Price saved", await millConfig_service_1.MillConfigServices.createPrice(req.body, actorOf(req)), http_status_1.default.CREATED);
});
const endPrice = (0, catchAsync_1.default)(async (req, res) => {
    ok(res, "Price ended", await millConfig_service_1.MillConfigServices.endPrice((0, getParams_1.getParam)(req.params.id), req.body.reason, actorOf(req)));
});
// stages
const getStages = (0, catchAsync_1.default)(async (req, res) => {
    ok(res, "Stages retrieved", await millConfig_service_1.MillConfigServices.getStages(req.query.includeInactive === "true"));
});
const createStage = (0, catchAsync_1.default)(async (req, res) => {
    ok(res, "Stage created", await millConfig_service_1.MillConfigServices.createStage(req.body, actorOf(req)), http_status_1.default.CREATED);
});
const updateStage = (0, catchAsync_1.default)(async (req, res) => {
    ok(res, "Stage updated", await millConfig_service_1.MillConfigServices.updateStage((0, getParams_1.getParam)(req.params.id), req.body, actorOf(req)));
});
const reorderStages = (0, catchAsync_1.default)(async (req, res) => {
    ok(res, "Stages reordered", await millConfig_service_1.MillConfigServices.reorderStages(req.body.ids, actorOf(req)));
});
exports.MillConfigControllers = {
    getSettings,
    updateSettings,
    getGrades,
    createGrade,
    updateGrade,
    getPrices,
    createPrice,
    endPrice,
    getStages,
    createStage,
    updateStage,
    reorderStages,
};
