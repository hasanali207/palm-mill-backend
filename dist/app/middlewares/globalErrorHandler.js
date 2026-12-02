"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const http_status_1 = __importDefault(require("http-status"));
/* Sends the real status code (400 / 403 / 404 / 409 …) so the app can tell
   "wrong data" from "server down". The offline sync on the phone relies on it. */
const gloBalErroHandler = (err, req, res, _next) => {
    let code = Number(err?.statusCode) || http_status_1.default.INTERNAL_SERVER_ERROR;
    let message = err?.message || "Something Went Wrong";
    if (err instanceof client_1.Prisma.PrismaClientKnownRequestError) {
        if (err.code === "P2002") {
            code = http_status_1.default.CONFLICT;
            message = "This record already exists";
        }
        else if (err.code === "P2025") {
            code = http_status_1.default.NOT_FOUND;
            message = "Record not found";
        }
        else if (err.code === "P2003") {
            code = http_status_1.default.BAD_REQUEST;
            message = "A linked record does not exist";
        }
    }
    else if (err instanceof client_1.Prisma.PrismaClientValidationError) {
        code = http_status_1.default.BAD_REQUEST;
        message = "Invalid data";
    }
    else if (err?.type === "entity.parse.failed") {
        code = http_status_1.default.BAD_REQUEST;
        message = "Invalid JSON body";
    }
    else if (err?.name === "JsonWebTokenError" || err?.name === "TokenExpiredError") {
        code = http_status_1.default.UNAUTHORIZED;
    }
    if (code >= 500)
        console.error(err);
    res.status(code).json({
        success: false,
        message,
        // details only while developing
        ...(process.env.NODE_ENV !== "production" && { error: err }),
    });
};
exports.default = gloBalErroHandler;
