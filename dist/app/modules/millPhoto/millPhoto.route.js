"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillPhotoRoutes = void 0;
const express_1 = __importDefault(require("express"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const multer_1 = __importDefault(require("multer"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const auth_1 = __importDefault(require("../../middlewares/auth"));
const millPhoto_controller_1 = require("./millPhoto.controller");
const router = express_1.default.Router();
const WRITE_ROLES = millHelpers_1.MILL_ROLES.PHOTO;
const READ_ROLES = millHelpers_1.MILL_ROLES.READ;
// The phone shrinks pictures to ~300 KB before upload; 8 MB is the hard limit.
const MAX_BYTES = 8 * 1024 * 1024;
const upload = (0, multer_1.default)({
    storage: multer_1.default.memoryStorage(),
    limits: { fileSize: MAX_BYTES, files: 1 },
});
const singleImage = (req, res, next) => upload.single("file")(req, res, (err) => {
    if (err instanceof multer_1.default.MulterError) {
        return next(new ApiErrors_1.default(400, err.code === "LIMIT_FILE_SIZE" ? "Picture is too big (max 8 MB)" : err.message));
    }
    next(err);
});
router.post("/", (0, auth_1.default)(...WRITE_ROLES), singleImage, millPhoto_controller_1.MillPhotoControllers.uploadPhoto);
router.get("/", (0, auth_1.default)(...READ_ROLES), millPhoto_controller_1.MillPhotoControllers.getPhotos);
router.delete("/:id", (0, auth_1.default)(...WRITE_ROLES), millPhoto_controller_1.MillPhotoControllers.deletePhoto);
exports.MillPhotoRoutes = router;
// app routes-e:  { path: "/mill-photos", route: MillPhotoRoutes }
// app.ts-e (local disk only):  app.use("/uploads", express.static(process.env.UPLOAD_DIR || "uploads"));
