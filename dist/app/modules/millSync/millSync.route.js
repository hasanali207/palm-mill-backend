"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillSyncRoutes = void 0;
const express_1 = __importDefault(require("express"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const auth_1 = __importDefault(require("../../middlewares/auth"));
const millSync_controller_1 = require("./millSync.controller");
const router = express_1.default.Router();
// every mill worker's phone keeps a copy
const ROLES = millHelpers_1.MILL_ROLES.READ;
// GET /mill-sync/bootstrap?since=ISO
router.get("/bootstrap", (0, auth_1.default)(...ROLES), millSync_controller_1.MillSyncControllers.getBootstrap);
exports.MillSyncRoutes = router;
// app routes-e:  { path: "/mill-sync", route: MillSyncRoutes }
