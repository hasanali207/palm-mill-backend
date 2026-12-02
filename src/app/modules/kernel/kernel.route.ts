import express from "express";
import { MILL_ROLES } from "../../../helpers/millHelpers";
import auth from "../../middlewares/auth";
import { KernelControllers } from "./kernel.controller";

const router = express.Router();

const WRITE_ROLES = MILL_ROLES.OPERATOR;
const READ_ROLES = MILL_ROLES.READ;

router.post("/", auth(...WRITE_ROLES), KernelControllers.createKernelRecord);

router.get("/", auth(...READ_ROLES), KernelControllers.getKernelRecords);

router.patch("/:id", auth(...WRITE_ROLES), KernelControllers.updateKernelRecord);

export const KernelRoutes = router;

// app routes-e:  { path: "/kernels", route: KernelRoutes }
