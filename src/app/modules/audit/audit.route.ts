import express from "express";

// তোমার project-এর auth ও role middleware-এর path অনুযায়ী import করবে
import { UserRole } from "@prisma/client";
import auth from "../../middlewares/auth";
import { auditLogController } from "./audit.controller";

const router = express.Router();

router.get(
  "/",
  auth(UserRole.OWNER, UserRole.ADMIN),
  auditLogController.getAuditLogs,
);

router.get(
  "/:id",
  auth(UserRole.OWNER, UserRole.ADMIN),
  auditLogController.getAuditLogById,
);

export const auditLogRoutes = router;
