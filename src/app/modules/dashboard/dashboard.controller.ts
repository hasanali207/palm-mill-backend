import { Request, Response } from "express";
import httpStatus from "http-status";

import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { dashboardService } from "./dashboard.service";

const getDashboardSummary = catchAsync(async (_req: Request, res: Response) => {
  const result = await dashboardService.getDashboardSummary();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Dashboard summary retrieved successfully",
    data: result,
  });
});

export const dashboardController = {
  getDashboardSummary,
};
