"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MillReportRoutes = void 0;
const express_1 = __importDefault(require("express"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const auth_1 = __importDefault(require("../../middlewares/auth"));
const millReport_controller_1 = require("./millReport.controller");
const router = express_1.default.Router();
const WRITE_ROLES = millHelpers_1.MILL_ROLES.PRODUCTION;
const READ_ROLES = millHelpers_1.MILL_ROLES.READ;
// GET /mill-reports/daily?date=YYYY-MM-DD   (default today, mill time)
router.get("/daily", (0, auth_1.default)(...READ_ROLES), millReport_controller_1.MillReportControllers.getDailyReport);
// PATCH /mill-reports/daily/note  { date?, summary?, problems? }
router.patch("/daily/note", (0, auth_1.default)(...WRITE_ROLES), millReport_controller_1.MillReportControllers.saveDailyNote);
// GET /mill-reports/daily/whatsapp?date=&phone=
router.get("/daily/whatsapp", (0, auth_1.default)(...READ_ROLES), millReport_controller_1.MillReportControllers.getDailyWhatsapp);
// GET /mill-reports/range?from=&to=   (default last 7 days)
router.get("/range", (0, auth_1.default)(...READ_ROLES), millReport_controller_1.MillReportControllers.getRangeReport);
exports.MillReportRoutes = router;
// app routes-e:  { path: "/mill-reports", route: MillReportRoutes }
