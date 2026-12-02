"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillReportControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const millReport_service_1 = require("./millReport.service");
const actorOf = (req) => ({ id: req.user.id, role: req.user.role });
const getString = (value) => typeof value === "string" && value.trim() ? value.trim() : undefined;
const getDailyReport = (0, catchAsync_1.default)(async (req, res) => {
    const result = await millReport_service_1.MillReportServices.getDailyReport(getString(req.query.date));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Daily production report retrieved successfully",
        data: result,
    });
});
const saveDailyNote = (0, catchAsync_1.default)(async (req, res) => {
    const result = await millReport_service_1.MillReportServices.saveDailyNote(req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Daily note saved",
        data: result,
    });
});
const getDailyWhatsapp = (0, catchAsync_1.default)(async (req, res) => {
    const q = getString(req.query.lang);
    const lang = q ? (0, millHelpers_1.asLocale)(q) : await (0, millHelpers_1.userLocale)(req.user.id);
    const result = await millReport_service_1.MillReportServices.getDailyWhatsapp(getString(req.query.date), getString(req.query.phone), lang);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "WhatsApp report ready",
        data: result,
    });
});
const getRangeReport = (0, catchAsync_1.default)(async (req, res) => {
    const result = await millReport_service_1.MillReportServices.getRangeReport(getString(req.query.from), getString(req.query.to));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Production report retrieved successfully",
        data: result,
    });
});
exports.MillReportControllers = {
    getDailyReport,
    saveDailyNote,
    getDailyWhatsapp,
    getRangeReport,
};
