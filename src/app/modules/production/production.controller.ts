import { Request, Response } from "express";
import status from "http-status";
import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import pick from "../../../shared/pick";
import sendResponse from "../../../shared/sendResponse";
import { ProductionServices } from "./production.service";

const paginationKeys = ["limit", "page", "sortBy", "sortOrder"];

const getString = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const createBatch = catchAsync(async (req: Request, res: Response) => {
  const result = await ProductionServices.createBatch(
    req.body,
    (req as any).user.id,
  );

  sendResponse(res, {
    statusCode: status.CREATED,
    success: true,
    message: "Production batch created successfully",
    data: result,
  });
});

const getBatches = catchAsync(async (req: Request, res: Response) => {
  const options = pick(req.query, paginationKeys);

  const result = await ProductionServices.getBatches(
    {
      searchTerm: getString(req.query.searchTerm),
      qualityStatus: getString(req.query.qualityStatus),
      blockTypeId: getString(req.query.blockTypeId),
      readyOnly: req.query.readyOnly === "true",
    },
    options,
  );

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Production batches retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

const getBatchSummary = catchAsync(async (_req: Request, res: Response) => {
  const result = await ProductionServices.getBatchSummary();

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Batch summary retrieved successfully",
    data: result,
  });
});

const approveQuality = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);

  const result = await ProductionServices.approveQuality(
    id,
    req.body.approved,
    (req as any).user.id,
    req.body.reason,
  );

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: req.body.approved
      ? "Batch quality approved"
      : "Batch quality rejected",
    data: result,
  });
});

const createSchedule = catchAsync(async (req: Request, res: Response) => {
  const result = await ProductionServices.createSchedule(
    req.body,
    (req as any).user.id,
  );

  sendResponse(res, {
    statusCode: status.CREATED,
    success: true,
    message: "Production scheduled successfully",
    data: result,
  });
});

const getSchedule = catchAsync(async (req: Request, res: Response) => {
  const options = pick(req.query, paginationKeys);

  const result = await ProductionServices.getSchedule(
    {
      from: getString(req.query.from),
      to: getString(req.query.to),
      blockTypeId: getString(req.query.blockTypeId),
    },
    options,
  );

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Production schedule retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

const allocateStock = catchAsync(async (req: Request, res: Response) => {
  const result = await ProductionServices.allocateStock(
    req.body,
    (req as any).user.id,
  );

  sendResponse(res, {
    statusCode: status.CREATED,
    success: true,
    message: "Stock allocated successfully",
    data: result,
  });
});

const releaseAllocation = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);

  const result = await ProductionServices.releaseAllocation(
    id,
    req.body.quantity,
    req.body.reason,
    (req as any).user.id,
  );

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Stock released successfully",
    data: result,
  });
});

const getAllocations = catchAsync(async (req: Request, res: Response) => {
  const options = pick(req.query, paginationKeys);

  const result = await ProductionServices.getAllocations(
    {
      orderId: getString(req.query.orderId),
      batchId: getString(req.query.batchId),
    },
    options,
  );

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Stock allocations retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

export const ProductionControllers = {
  createBatch,
  getBatches,
  getBatchSummary,
  approveQuality,
  createSchedule,
  getSchedule,
  allocateStock,
  releaseAllocation,
  getAllocations,
};
