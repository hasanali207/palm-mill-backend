"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FarmerRoutes = void 0;
const express_1 = __importDefault(require("express"));
const millHelpers_1 = require("../../../helpers/millHelpers");
const auth_1 = __importDefault(require("../../middlewares/auth"));
const farmer_controller_1 = require("./farmer.controller");
const router = express_1.default.Router();
const { RECEPTION, MONEY, READ } = millHelpers_1.MILL_ROLES;
// reception registers suppliers; cashier may fix payment details
const WRITE = [...new Set([...RECEPTION, ...MONEY])];
router.post("/", (0, auth_1.default)(...WRITE), farmer_controller_1.FarmerControllers.createFarmer);
router.get("/", (0, auth_1.default)(...READ), farmer_controller_1.FarmerControllers.getAllFarmers);
// keep "/:id/statement" above "/:id"
router.get("/:id/statement", (0, auth_1.default)(...MONEY, ...millHelpers_1.MILL_ROLES.ADMIN), farmer_controller_1.FarmerControllers.getStatement);
router.get("/:id", (0, auth_1.default)(...READ), farmer_controller_1.FarmerControllers.getFarmerById);
router.patch("/:id", (0, auth_1.default)(...WRITE), farmer_controller_1.FarmerControllers.updateFarmer);
exports.FarmerRoutes = router;
// app routes-e:  { path: "/farmers", route: FarmerRoutes }
