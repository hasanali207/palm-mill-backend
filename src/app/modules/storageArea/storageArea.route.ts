import express from "express";
import { MILL_ROLES } from "../../../helpers/millHelpers";
import auth from "../../middlewares/auth";
import { StorageAreaControllers } from "./storageArea.controller";

const router = express.Router();

const ADMIN_ROLES = MILL_ROLES.ADMIN;
const READ_ROLES = MILL_ROLES.READ;

router.get("/", auth(...READ_ROLES), StorageAreaControllers.getStorageAreas);

router.get("/:id", auth(...READ_ROLES), StorageAreaControllers.getStorageAreaById);

router.post("/", auth(...ADMIN_ROLES), StorageAreaControllers.createStorageArea);

router.patch("/:id", auth(...ADMIN_ROLES), StorageAreaControllers.updateStorageArea);

export const StorageAreaRoutes = router;

// app routes-e:  { path: "/storage-areas", route: StorageAreaRoutes }
