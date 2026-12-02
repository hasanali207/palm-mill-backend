"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StorageAreaRoutes = void 0;
const express_1 = __importDefault(require("express"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const auth_1 = __importDefault(require("../../middlewares/auth"));
const storageArea_controller_1 = require("./storageArea.controller");
const router = express_1.default.Router();
const ADMIN_ROLES = millHelpers_1.MILL_ROLES.ADMIN;
const READ_ROLES = millHelpers_1.MILL_ROLES.READ;
router.get("/", (0, auth_1.default)(...READ_ROLES), storageArea_controller_1.StorageAreaControllers.getStorageAreas);
router.get("/:id", (0, auth_1.default)(...READ_ROLES), storageArea_controller_1.StorageAreaControllers.getStorageAreaById);
router.post("/", (0, auth_1.default)(...ADMIN_ROLES), storageArea_controller_1.StorageAreaControllers.createStorageArea);
router.patch("/:id", (0, auth_1.default)(...ADMIN_ROLES), storageArea_controller_1.StorageAreaControllers.updateStorageArea);
exports.StorageAreaRoutes = router;
// app routes-e:  { path: "/storage-areas", route: StorageAreaRoutes }
