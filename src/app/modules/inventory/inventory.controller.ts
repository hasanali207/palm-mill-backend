import { Request, Response } from "express";
import status from "http-status";

import catchAsync from "../../../shared/catchAsync";
import pick from "../../../shared/pick";
import sendResponse from "../../../shared/sendResponse";
import { inventoryService } from "./inventory.service";

const summary = catchAsync(async (_req: Request, res: Response) => {
  const result = await inventoryService.summary();

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Inventory Summary Retrieved Successfully",
    data: result,
  });
});

const getAllInventory = catchAsync(async (req: Request, res: Response) => {
  const filters = pick(req.query, ["searchTerm", "blockTypeId", "isActive"]);

  const options = pick(req.query, ["limit", "page", "sortBy", "sortOrder"]);

  const result = await inventoryService.getAllInventory(filters, options);

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Inventory Data Retrieved Successfully",
    meta: result.meta,
    data: result.data,
  });
});

const adjust = catchAsync(async (req: Request, res: Response) => {
  const result = await inventoryService.adjust(req.body, req.user!.id);

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Inventory Adjusted Successfully",
    data: result,
  });
});

const damage = catchAsync(async (req: Request, res: Response) => {
  const result = await inventoryService.damage(req.body, req.user!.id);

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Damaged Stock Recorded Successfully",
    data: result,
  });
});

export const inventoryController = {
  summary,
  getAllInventory,
  adjust,
  damage,
};
