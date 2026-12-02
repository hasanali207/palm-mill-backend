import { Request, Response } from "express";
import httpStatus from "http-status";
import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import pick from "../../../shared/pick";
import sendResponse from "../../../shared/sendResponse";
import { MillBatchServices } from "./millBatch.service";

const actorOf = (req: Request) => ({ id: req.user.id, role: req.user.role });

const getString = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const createBatch = catchAsync(async (req: Request, res: Response) => {
  const result = await MillBatchServices.createBatch(req.body, actorOf(req));

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Processing batch started",
    data: result,
  });
});

const getBatches = catchAsync(async (req: Request, res: Response) => {
  const options = pick(req.query, ["page", "limit", "sortBy", "sortOrder"]);

  const result = await MillBatchServices.getBatches(
    {
      status: getString(req.query.status),
      stageId: getString(req.query.stageId),
      shift: getString(req.query.shift),
      date: getString(req.query.date),
      searchTerm: getString(req.query.searchTerm),
    },
    options,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Batches retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

const getBatchById = catchAsync(async (req: Request, res: Response) => {
  const result = await MillBatchServices.getBatchById(getParam(req.params.id));

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Batch retrieved successfully",
    data: result,
  });
});

const addStage = catchAsync(async (req: Request, res: Response) => {
  const result = await MillBatchServices.addStage(
    getParam(req.params.id),
    req.body,
    actorOf(req),
  );

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Stage recorded",
    data: result,
  });
});

const updateStage = catchAsync(async (req: Request, res: Response) => {
  const result = await MillBatchServices.updateStage(
    getParam(req.params.id),
    getParam(req.params.stageId),
    req.body,
    actorOf(req),
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Stage updated",
    data: result,
  });
});

const completeBatch = catchAsync(async (req: Request, res: Response) => {
  const result = await MillBatchServices.completeBatch(
    getParam(req.params.id),
    req.body,
    actorOf(req),
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: result.status === "AWAITING_APPROVAL" ? "Batch closed — waiting for approval" : "Batch completed",
    data: result,
  });
});

const approveBatch = catchAsync(async (req: Request, res: Response) => {
  const result = await MillBatchServices.approveBatch(getParam(req.params.id), req.body?.note, actorOf(req));

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Batch approved",
    data: result,
  });
});

const reopenBatch = catchAsync(async (req: Request, res: Response) => {
  const result = await MillBatchServices.reopenBatch(getParam(req.params.id), req.body?.reason, actorOf(req));

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Batch re-opened",
    data: result,
  });
});

const cancelBatch = catchAsync(async (req: Request, res: Response) => {
  const result = await MillBatchServices.cancelBatch(
    getParam(req.params.id),
    req.body.reason,
    actorOf(req),
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Batch cancelled, palm nuts returned to storage",
    data: result,
  });
});

export const MillBatchControllers = {
  createBatch,
  getBatches,
  getBatchById,
  addStage,
  updateStage,
  completeBatch,
  approveBatch,
  reopenBatch,
  cancelBatch,
};
