import { Request, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { MillSyncServices } from "./millSync.service";

const getBootstrap = catchAsync(async (req: Request, res: Response) => {
  const since = typeof req.query.since === "string" ? req.query.since : undefined;
  const result = await MillSyncServices.getBootstrap(since, req.user?.id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Offline data ready",
    data: result,
  });
});

export const MillSyncControllers = { getBootstrap };
