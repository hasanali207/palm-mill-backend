import express from "express";
import { MILL_ROLES } from "../../../helpers/millHelpers";
import auth from "../../middlewares/auth";
import { MillBatchControllers as C } from "./millBatch.controller";

const router = express.Router();

const { ADMIN, PRODUCTION, OPERATOR, READ } = MILL_ROLES;

router.post("/", auth(...PRODUCTION), C.createBatch);

router.get("/", auth(...READ), C.getBatches);

router.get("/:id", auth(...READ), C.getBatchById);

// stages come from /mill-config/stages (the mill sets them)
router.post("/:id/stages", auth(...OPERATOR), C.addStage);

router.patch("/:id/stages/:stageId", auth(...OPERATOR), C.updateStage);

router.post("/:id/complete", auth(...PRODUCTION), C.completeBatch);

router.post("/:id/approve", auth(...ADMIN), C.approveBatch);

router.post("/:id/reopen", auth(...ADMIN), C.reopenBatch);

router.post("/:id/cancel", auth(...ADMIN), C.cancelBatch);

export const MillBatchRoutes = router;

// app routes-e:  { path: "/mill-batches", route: MillBatchRoutes }
