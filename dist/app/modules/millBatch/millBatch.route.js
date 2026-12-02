"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillBatchRoutes = void 0;
const express_1 = __importDefault(require("express"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const auth_1 = __importDefault(require("../../middlewares/auth"));
const millBatch_controller_1 = require("./millBatch.controller");
const router = express_1.default.Router();
const { ADMIN, PRODUCTION, OPERATOR, READ } = millHelpers_1.MILL_ROLES;
router.post("/", (0, auth_1.default)(...PRODUCTION), millBatch_controller_1.MillBatchControllers.createBatch);
router.get("/", (0, auth_1.default)(...READ), millBatch_controller_1.MillBatchControllers.getBatches);
router.get("/:id", (0, auth_1.default)(...READ), millBatch_controller_1.MillBatchControllers.getBatchById);
// stages come from /mill-config/stages (the mill sets them)
router.post("/:id/stages", (0, auth_1.default)(...OPERATOR), millBatch_controller_1.MillBatchControllers.addStage);
router.patch("/:id/stages/:stageId", (0, auth_1.default)(...OPERATOR), millBatch_controller_1.MillBatchControllers.updateStage);
router.post("/:id/complete", (0, auth_1.default)(...PRODUCTION), millBatch_controller_1.MillBatchControllers.completeBatch);
router.post("/:id/approve", (0, auth_1.default)(...ADMIN), millBatch_controller_1.MillBatchControllers.approveBatch);
router.post("/:id/reopen", (0, auth_1.default)(...ADMIN), millBatch_controller_1.MillBatchControllers.reopenBatch);
router.post("/:id/cancel", (0, auth_1.default)(...ADMIN), millBatch_controller_1.MillBatchControllers.cancelBatch);
exports.MillBatchRoutes = router;
// app routes-e:  { path: "/mill-batches", route: MillBatchRoutes }
