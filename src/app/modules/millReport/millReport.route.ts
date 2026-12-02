import express from "express";
import { MILL_ROLES } from "../../../helpers/millHelpers";
import auth from "../../middlewares/auth";
import { MillReportControllers } from "./millReport.controller";

const router = express.Router();

const WRITE_ROLES = MILL_ROLES.PRODUCTION;
const READ_ROLES = MILL_ROLES.READ;

// GET /mill-reports/daily?date=YYYY-MM-DD   (default today, mill time)
router.get("/daily", auth(...READ_ROLES), MillReportControllers.getDailyReport);

// PATCH /mill-reports/daily/note  { date?, summary?, problems? }
router.patch("/daily/note", auth(...WRITE_ROLES), MillReportControllers.saveDailyNote);

// GET /mill-reports/daily/whatsapp?date=&phone=
router.get("/daily/whatsapp", auth(...READ_ROLES), MillReportControllers.getDailyWhatsapp);

// GET /mill-reports/range?from=&to=   (default last 7 days)
router.get("/range", auth(...READ_ROLES), MillReportControllers.getRangeReport);

export const MillReportRoutes = router;

// app routes-e:  { path: "/mill-reports", route: MillReportRoutes }
