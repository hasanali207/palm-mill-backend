"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MachineRoutes = void 0;
const express_1 = __importDefault(require("express"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const auth_1 = __importDefault(require("../../middlewares/auth"));
const machine_controller_1 = require("./machine.controller");
const router = express_1.default.Router();
const ADMIN_ROLES = millHelpers_1.MILL_ROLES.ADMIN;
const WRITE_ROLES = millHelpers_1.MILL_ROLES.OPERATOR; // machine operator taps START / DOWN
const READ_ROLES = millHelpers_1.MILL_ROLES.READ;
// keep the fixed paths above "/:id"
router.get("/daily", (0, auth_1.default)(...READ_ROLES), machine_controller_1.MachineControllers.getDailySummary);
router.get("/events", (0, auth_1.default)(...READ_ROLES), machine_controller_1.MachineControllers.getEvents);
router.post("/events", (0, auth_1.default)(...WRITE_ROLES), machine_controller_1.MachineControllers.createEvent);
router.patch("/events/:eventId", (0, auth_1.default)(...WRITE_ROLES), machine_controller_1.MachineControllers.updateEvent);
router.get("/", (0, auth_1.default)(...READ_ROLES), machine_controller_1.MachineControllers.getMachines);
router.post("/", (0, auth_1.default)(...ADMIN_ROLES), machine_controller_1.MachineControllers.createMachine);
router.patch("/:id", (0, auth_1.default)(...ADMIN_ROLES), machine_controller_1.MachineControllers.updateMachine);
exports.MachineRoutes = router;
// app routes-e:  { path: "/machines", route: MachineRoutes }
