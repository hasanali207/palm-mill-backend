import express from "express";
import { OrderTrackingController } from "./orderTracking.controller";

const router = express.Router();

router.get("/:orderNumber", OrderTrackingController.getOrderTracking);

export const OrderTrackingRoutes = router;
