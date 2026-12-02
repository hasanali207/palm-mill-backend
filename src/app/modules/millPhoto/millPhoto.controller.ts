import { Request, Response } from "express";
import httpStatus from "http-status";
import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import pick from "../../../shared/pick";
import sendResponse from "../../../shared/sendResponse";
import { MillPhotoServices } from "./millPhoto.service";

const actorOf = (req: Request) => ({ id: req.user.id, role: req.user.role });

const getString = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const uploadPhoto = catchAsync(async (req: Request, res: Response) => {
  const result = await MillPhotoServices.uploadPhoto(req.file, req.body, actorOf(req));

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Picture uploaded",
    data: result,
  });
});

const getPhotos = catchAsync(async (req: Request, res: Response) => {
  const options = pick(req.query, ["page", "limit"]);

  const result = await MillPhotoServices.getPhotos(
    {
      entityType: getString(req.query.entityType),
      entityId: getString(req.query.entityId),
      stageId: getString(req.query.stageId ?? req.query.stage),
      date: getString(req.query.date),
    },
    options,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Pictures retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

const deletePhoto = catchAsync(async (req: Request, res: Response) => {
  const result = await MillPhotoServices.deletePhoto(getParam(req.params.id), actorOf(req));

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Picture deleted",
    data: result,
  });
});

export const MillPhotoControllers = {
  uploadPhoto,
  getPhotos,
  deletePhoto,
};
