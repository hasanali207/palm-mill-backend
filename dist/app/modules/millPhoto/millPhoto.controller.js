"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillPhotoControllers = void 0;
const http_status_1 = __importDefault(require("http-status"));
const getParams_1 = require("../../../helpers/getParams");
const catchAsync_1 = __importDefault(require("../../../shared/catchAsync"));
const pick_1 = __importDefault(require("../../../shared/pick"));
const sendResponse_1 = __importDefault(require("../../../shared/sendResponse"));
const millPhoto_service_1 = require("./millPhoto.service");
const actorOf = (req) => ({ id: req.user.id, role: req.user.role });
const getString = (value) => typeof value === "string" && value.trim() ? value.trim() : undefined;
const uploadPhoto = (0, catchAsync_1.default)(async (req, res) => {
    const result = await millPhoto_service_1.MillPhotoServices.uploadPhoto(req.file, req.body, actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Picture uploaded",
        data: result,
    });
});
const getPhotos = (0, catchAsync_1.default)(async (req, res) => {
    const options = (0, pick_1.default)(req.query, ["page", "limit"]);
    const result = await millPhoto_service_1.MillPhotoServices.getPhotos({
        entityType: getString(req.query.entityType),
        entityId: getString(req.query.entityId),
        stageId: getString(req.query.stageId ?? req.query.stage),
        date: getString(req.query.date),
    }, options);
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Pictures retrieved successfully",
        meta: result.meta,
        data: result.data,
    });
});
const deletePhoto = (0, catchAsync_1.default)(async (req, res) => {
    const result = await millPhoto_service_1.MillPhotoServices.deletePhoto((0, getParams_1.getParam)(req.params.id), actorOf(req));
    (0, sendResponse_1.default)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Picture deleted",
        data: result,
    });
});
exports.MillPhotoControllers = {
    uploadPhoto,
    getPhotos,
    deletePhoto,
};
