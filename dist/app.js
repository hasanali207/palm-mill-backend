"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const cors_1 = __importDefault(require("cors"));
const express_1 = __importDefault(require("express"));
const http_status_1 = __importDefault(require("http-status"));
const path_1 = __importDefault(require("path"));
const globalErrorHandler_1 = __importDefault(require("./app/middlewares/globalErrorHandler"));
const rateLimiter_1 = require("./app/middlewares/rateLimiter");
const routes_1 = __importDefault(require("./app/routes"));
const app = (0, express_1.default)();
// behind Render / Railway / Nginx: real client IP for the rate limiter
app.set("trust proxy", 1);
// Allowed frontends: CORS_ORIGINS=https://mill.example.com,https://admin.example.com
const ORIGINS = [
    ...(process.env.CORS_ORIGINS || "")
        .split(",")
        .map((o) => o.trim())
        .filter(Boolean),
    "http://localhost:3000",
    "http://192.168.0.103:3000",
    "http://192.168.0.103:3001",
    "https://usine.gilbricelogisticgrp.com/",
];
app.use((0, cors_1.default)({
    origin: ORIGINS,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE"],
    credentials: true,
}));
app.use(express_1.default.json({ limit: "1mb" }));
app.use(express_1.default.urlencoded({ extended: true }));
app.use((0, cookie_parser_1.default)());
// pictures saved on disk (when Cloudinary is not configured)
app.use("/uploads", express_1.default.static(path_1.default.resolve(process.env.UPLOAD_DIR || "uploads"), {
    maxAge: "30d",
    immutable: true,
}));
app.use(rateLimiter_1.globalLimiter);
app.get("/", (req, res) => {
    res.send({ Message: "Palm Oil Mill API" });
});
app.use("/api/v1", routes_1.default);
app.use((req, res) => {
    res.status(http_status_1.default.NOT_FOUND).json({
        success: false,
        message: "Api Not Found",
        error: {
            path: req.originalUrl,
            message: "Your requested path is not found",
        },
    });
});
app.use(globalErrorHandler_1.default);
exports.default = app;
