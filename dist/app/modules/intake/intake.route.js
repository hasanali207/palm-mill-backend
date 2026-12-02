"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntakeRoutes = void 0;
const express_1 = __importDefault(require("express"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const auth_1 = __importDefault(require("../../middlewares/auth"));
const intake_controller_1 = require("./intake.controller");
const router = express_1.default.Router();
const { RECEPTION, QUALITY, READ } = millHelpers_1.MILL_ROLES;
// reception clerk + quality officer can make / adjust tickets;
// weight & grade corrections are checked again in the service (owner/admin + reason)
const WRITE = [...new Set([...RECEPTION, ...QUALITY])];
router.post("/", (0, auth_1.default)(...WRITE), intake_controller_1.IntakeControllers.createIntake);
router.get("/", (0, auth_1.default)(...READ), intake_controller_1.IntakeControllers.getIntakes);
// keep "/:id/receipt" before "/:id"
router.get("/:id/receipt", (0, auth_1.default)(...READ), intake_controller_1.IntakeControllers.getIntakeReceipt);
router.get("/:id", (0, auth_1.default)(...READ), intake_controller_1.IntakeControllers.getIntakeById);
router.patch("/:id", (0, auth_1.default)(...WRITE), intake_controller_1.IntakeControllers.updateIntake);
exports.IntakeRoutes = router;
// app routes-e:  { path: "/intakes", route: IntakeRoutes }
