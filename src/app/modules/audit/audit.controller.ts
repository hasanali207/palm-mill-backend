import { Request, Response } from "express";
import httpStatus from "http-status";
import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { auditService } from "./audit.service";

// =====================================================
// GET ALL AUDIT LOGS
// =====================================================

const getAuditLogs = catchAsync(async (req: Request, res: Response) => {
  const result = await auditService.list(
    {
      searchTerm: req.query.searchTerm as string,
      entity: req.query.entity as string,
      entityId: req.query.entityId as string,
      userId: req.query.userId as string,
      action: req.query.action as string,
      from: req.query.from as string,
      to: req.query.to as string,
    },
    req.query,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Audit logs retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

// =====================================================
// GET AUDIT LOG BY ID
// =====================================================

const getAuditLogById = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await auditService.getById(id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Audit log retrieved successfully",
    data: result,
  });
});

// =====================================================
// EXPORT CONTROLLER
// =====================================================

export const auditLogController = {
  getAuditLogs,
  getAuditLogById,
};
