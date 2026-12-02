import express from "express";
import { MILL_ROLES } from "../../../helpers/millHelpers";
import auth from "../../middlewares/auth";
import { FarmerControllers } from "./farmer.controller";

const router = express.Router();

const { RECEPTION, MONEY, READ } = MILL_ROLES;
// reception registers suppliers; cashier may fix payment details
const WRITE = [...new Set([...RECEPTION, ...MONEY])];

router.post("/", auth(...WRITE), FarmerControllers.createFarmer);

router.get("/", auth(...READ), FarmerControllers.getAllFarmers);

// keep "/:id/statement" above "/:id"
router.get("/:id/statement", auth(...MONEY, ...MILL_ROLES.ADMIN), FarmerControllers.getStatement);

router.get("/:id", auth(...READ), FarmerControllers.getFarmerById);

router.patch("/:id", auth(...WRITE), FarmerControllers.updateFarmer);

export const FarmerRoutes = router;

// app routes-e:  { path: "/farmers", route: FarmerRoutes }
