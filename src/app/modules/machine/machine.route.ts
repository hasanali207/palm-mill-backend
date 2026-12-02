import express from "express";
import { MILL_ROLES } from "../../../helpers/millHelpers";
import auth from "../../middlewares/auth";
import { MachineControllers } from "./machine.controller";

const router = express.Router();

const ADMIN_ROLES = MILL_ROLES.ADMIN;
const WRITE_ROLES = MILL_ROLES.OPERATOR; // machine operator taps START / DOWN
const READ_ROLES = MILL_ROLES.READ;

// keep the fixed paths above "/:id"
router.get("/daily", auth(...READ_ROLES), MachineControllers.getDailySummary);

router.get("/events", auth(...READ_ROLES), MachineControllers.getEvents);

router.post("/events", auth(...WRITE_ROLES), MachineControllers.createEvent);

router.patch("/events/:eventId", auth(...WRITE_ROLES), MachineControllers.updateEvent);

router.get("/", auth(...READ_ROLES), MachineControllers.getMachines);

router.post("/", auth(...ADMIN_ROLES), MachineControllers.createMachine);

router.patch("/:id", auth(...ADMIN_ROLES), MachineControllers.updateMachine);

export const MachineRoutes = router;

// app routes-e:  { path: "/machines", route: MachineRoutes }
