import express from "express";
import { MILL_ROLES } from "../../../helpers/millHelpers";
import auth from "../../middlewares/auth";
import { IntakeControllers } from "./intake.controller";

const router = express.Router();

const { RECEPTION, QUALITY, READ } = MILL_ROLES;
// reception clerk + quality officer can make / adjust tickets;
// weight & grade corrections are checked again in the service (owner/admin + reason)
const WRITE = [...new Set([...RECEPTION, ...QUALITY])];

router.post("/", auth(...WRITE), IntakeControllers.createIntake);

router.get("/", auth(...READ), IntakeControllers.getIntakes);

// keep "/:id/receipt" before "/:id"
router.get("/:id/receipt", auth(...READ), IntakeControllers.getIntakeReceipt);

router.get("/:id", auth(...READ), IntakeControllers.getIntakeById);

router.patch("/:id", auth(...WRITE), IntakeControllers.updateIntake);

export const IntakeRoutes = router;

// app routes-e:  { path: "/intakes", route: IntakeRoutes }
