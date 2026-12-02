import { Request, Response } from "express";
import httpStatus from "http-status";
import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { StorageAreaServices } from "./storageArea.service";

const actorOf = (req: Request) => ({ id: req.user.id, role: req.user.role });

const getStorageAreas = catchAsync(async (req: Request, res: Response) => {
  const result = await StorageAreaServices.getStorageAreas(
    req.query.includeInactive === "true",
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Storage areas retrieved successfully",
    data: result,
  });
});

const getStorageAreaById = catchAsync(async (req: Request, res: Response) => {
  const result = await StorageAreaServices.getStorageAreaById(getParam(req.params.id));

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Storage area retrieved successfully",
    data: result,
  });
});

const createStorageArea = catchAsync(async (req: Request, res: Response) => {
  const result = await StorageAreaServices.createStorageArea(req.body, actorOf(req));

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Storage area created successfully",
    data: result,
  });
});

const updateStorageArea = catchAsync(async (req: Request, res: Response) => {
  const result = await StorageAreaServices.updateStorageArea(
    getParam(req.params.id),
    req.body,
    actorOf(req),
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Storage area updated successfully",
    data: result,
  });
});

export const StorageAreaControllers = {
  getStorageAreas,
  getStorageAreaById,
  createStorageArea,
  updateStorageArea,
};
