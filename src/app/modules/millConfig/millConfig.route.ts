import express from "express";
import { MILL_ROLES } from "../../../helpers/millHelpers";
import auth from "../../middlewares/auth";
import { MillConfigControllers as C } from "./millConfig.controller";

const router = express.Router();

const { ADMIN, READ } = MILL_ROLES;

// settings: currency, massBalanceTolerancePct, maxGrossKg, deductionNeedsApproval
router.get("/settings", auth(...READ), C.getSettings);
router.patch("/settings", auth(...ADMIN), C.updateSettings);

// fruit grades
router.get("/grades", auth(...READ), C.getGrades);
router.post("/grades", auth(...ADMIN), C.createGrade);
router.patch("/grades/:id", auth(...ADMIN), C.updateGrade);

// prices (FCFA / kg, effective-dated)
router.get("/prices", auth(...READ), C.getPrices);
router.post("/prices", auth(...ADMIN), C.createPrice);
router.post("/prices/:id/end", auth(...ADMIN), C.endPrice);

// process stages (keep "/stages/reorder" above "/stages/:id")
router.get("/stages", auth(...READ), C.getStages);
router.post("/stages", auth(...ADMIN), C.createStage);
router.patch("/stages/reorder", auth(...ADMIN), C.reorderStages);
router.patch("/stages/:id", auth(...ADMIN), C.updateStage);

export const MillConfigRoutes = router;

// app routes-e:  { path: "/mill-config", route: MillConfigRoutes }
