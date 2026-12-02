"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebsiteControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const website_service_1 = require("./website.service");
const actorOf = (req) => ({ id: req.user.id, role: req.user.role });
// ------------------------------------------------------------- PUBLIC
const getPublicContent = (0, catchAsync_1.default)(async (req, res) => {
    const result = await website_service_1.WebsiteServices.getPublicContent(req.query.locale);
    // browsers/CDN may keep it for a minute; edits show up within ~1 min
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Website content retrieved",
        data: result,
    });
});
// ------------------------------------------------------------- SETTINGS
const getSettings = (0, catchAsync_1.default)(async (_req, res) => {
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Website settings retrieved",
        data: await website_service_1.WebsiteServices.getSettings(),
    });
});
const updateSettings = (0, catchAsync_1.default)(async (req, res) => {
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Website settings saved",
        data: await website_service_1.WebsiteServices.updateSettings(req.body ?? {}, actorOf(req)),
    });
});
// ------------------------------------------------------------- SECTIONS
const getDefinitions = (0, catchAsync_1.default)(async (_req, res) => {
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Section definitions retrieved",
        data: website_service_1.WebsiteServices.definitionsForEditor(),
    });
});
const listSections = (0, catchAsync_1.default)(async (req, res) => {
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Website sections retrieved",
        data: await website_service_1.WebsiteServices.listSections(req.query.locale),
    });
});
const getSection = (0, catchAsync_1.default)(async (req, res) => {
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Website section retrieved",
        data: await website_service_1.WebsiteServices.getSection((0, getParams_1.getParam)(req.params.key), req.query.locale),
    });
});
const saveSection = (0, catchAsync_1.default)(async (req, res) => {
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Section saved",
        data: await website_service_1.WebsiteServices.saveSection((0, getParams_1.getParam)(req.params.key), req.query.locale, req.body ?? {}, actorOf(req)),
    });
});
const setVisibility = (0, catchAsync_1.default)(async (req, res) => {
    const result = await website_service_1.WebsiteServices.setVisibility((0, getParams_1.getParam)(req.params.key), req.body?.isVisible, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: result.isVisible ? "Section is now visible" : "Section hidden",
        data: result,
    });
});
const resetSection = (0, catchAsync_1.default)(async (req, res) => {
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Section reset to the default text",
        data: await website_service_1.WebsiteServices.resetSection((0, getParams_1.getParam)(req.params.key), req.query.locale, actorOf(req)),
    });
});
// ------------------------------------------------------------- MEDIA
const uploadMedia = (0, catchAsync_1.default)(async (req, res) => {
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Picture uploaded",
        data: await website_service_1.WebsiteServices.uploadMedia(req.file, req.body?.alt, actorOf(req)),
    });
});
const listMedia = (0, catchAsync_1.default)(async (req, res) => {
    const result = await website_service_1.WebsiteServices.listMedia(req.query);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Pictures retrieved",
        meta: result.meta,
        data: result.data,
    });
});
const updateMedia = (0, catchAsync_1.default)(async (req, res) => {
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Picture updated",
        data: await website_service_1.WebsiteServices.updateMedia((0, getParams_1.getParam)(req.params.id), req.body ?? {}),
    });
});
const deleteMedia = (0, catchAsync_1.default)(async (req, res) => {
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Picture deleted",
        data: await website_service_1.WebsiteServices.deleteMedia((0, getParams_1.getParam)(req.params.id), req.query.force === "true", actorOf(req)),
    });
});
exports.WebsiteControllers = {
    getPublicContent,
    getSettings,
    updateSettings,
    getDefinitions,
    listSections,
    getSection,
    saveSection,
    setVisibility,
    resetSection,
    uploadMedia,
    listMedia,
    updateMedia,
    deleteMedia,
};
