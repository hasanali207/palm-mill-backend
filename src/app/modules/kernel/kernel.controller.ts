import { Request, Response } from "express";
import httpStatus from "http-status";
import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import pick from "../../../shared/pick";
import sendResponse from "../../../shared/sendResponse";
import { KernelServices } from "./kernel.service";

const actorOf = (req: Request) => ({ id: req.user.id, role: req.user.role });

const getString = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const createKernelRecord = catchAsync(async (req: Request, res: Response) => {
  const result = await KernelServices.createKernelRecord(req.body, actorOf(req));

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Palm kernel record saved",
    data: result,
  });
});

const getKernelRecords = catchAsync(async (req: Request, res: Response) => {
  const options = pick(req.query, ["page", "limit", "sortBy", "sortOrder"]);

  const result = await KernelServices.getKernelRecords(
    {
      date: getString(req.query.date),
      from: getString(req.query.from),
      to: getString(req.query.to),
      batchId: getString(req.query.batchId),
    },
    options,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Palm kernel records retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

const updateKernelRecord = catchAsync(async (req: Request, res: Response) => {
  const result = await KernelServices.updateKernelRecord(
    getParam(req.params.id),
    req.body,
    actorOf(req),
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Palm kernel record updated",
    data: result,
  });
});

export const KernelControllers = {
  createKernelRecord,
  getKernelRecords,
  updateKernelRecord,
};
