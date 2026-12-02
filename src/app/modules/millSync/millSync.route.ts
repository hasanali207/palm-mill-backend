import express from "express";
import { MILL_ROLES } from "../../../helpers/millHelpers";
import auth from "../../middlewares/auth";
import { MillSyncControllers } from "./millSync.controller";

const router = express.Router();

// every mill worker's phone keeps a copy
const ROLES = MILL_ROLES.READ;

// GET /mill-sync/bootstrap?since=ISO
router.get("/bootstrap", auth(...ROLES), MillSyncControllers.getBootstrap);

export const MillSyncRoutes = router;

// app routes-e:  { path: "/mill-sync", route: MillSyncRoutes }
