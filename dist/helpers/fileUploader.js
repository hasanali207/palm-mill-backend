"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fileUploader = void 0;
const cloudinary_1 = require("cloudinary");
const multer_1 = __importDefault(require("multer"));
const storage = multer_1.default.memoryStorage(); // diskStorage বাদ
const upload = (0, multer_1.default)({ storage });
const uploadToCloudinary = async (file) => {
    cloudinary_1.v2.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
    });
    return new Promise((resolve, reject) => {
        const uploadStream = cloudinary_1.v2.uploader.upload_stream({ folder: "banners" }, (error, result) => {
            if (error)
                return reject(error);
            resolve(result);
        });
        uploadStream.end(file.buffer);
    });
};
exports.fileUploader = {
    upload,
    uploadToCloudinary,
};
