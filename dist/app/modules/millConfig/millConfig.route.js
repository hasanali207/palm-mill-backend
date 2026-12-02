"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillConfigRoutes = void 0;
const express_1 = __importDefault(require("express"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const auth_1 = __importDefault(require("../../middlewares/auth"));
const millConfig_controller_1 = require("./millConfig.controller");
const router = express_1.default.Router();
const { ADMIN, READ } = millHelpers_1.MILL_ROLES;
// settings: currency, massBalanceTolerancePct, maxGrossKg, deductionNeedsApproval
router.get("/settings", (0, auth_1.default)(...READ), millConfig_controller_1.MillConfigControllers.getSettings);
router.patch("/settings", (0, auth_1.default)(...ADMIN), millConfig_controller_1.MillConfigControllers.updateSettings);
// fruit grades
router.get("/grades", (0, auth_1.default)(...READ), millConfig_controller_1.MillConfigControllers.getGrades);
router.post("/grades", (0, auth_1.default)(...ADMIN), millConfig_controller_1.MillConfigControllers.createGrade);
router.patch("/grades/:id", (0, auth_1.default)(...ADMIN), millConfig_controller_1.MillConfigControllers.updateGrade);
// prices (FCFA / kg, effective-dated)
router.get("/prices", (0, auth_1.default)(...READ), millConfig_controller_1.MillConfigControllers.getPrices);
router.post("/prices", (0, auth_1.default)(...ADMIN), millConfig_controller_1.MillConfigControllers.createPrice);
router.post("/prices/:id/end", (0, auth_1.default)(...ADMIN), millConfig_controller_1.MillConfigControllers.endPrice);
// process stages (keep "/stages/reorder" above "/stages/:id")
router.get("/stages", (0, auth_1.default)(...READ), millConfig_controller_1.MillConfigControllers.getStages);
router.post("/stages", (0, auth_1.default)(...ADMIN), millConfig_controller_1.MillConfigControllers.createStage);
router.patch("/stages/reorder", (0, auth_1.default)(...ADMIN), millConfig_controller_1.MillConfigControllers.reorderStages);
router.patch("/stages/:id", (0, auth_1.default)(...ADMIN), millConfig_controller_1.MillConfigControllers.updateStage);
exports.MillConfigRoutes = router;
// app routes-e:  { path: "/mill-config", route: MillConfigRoutes }
