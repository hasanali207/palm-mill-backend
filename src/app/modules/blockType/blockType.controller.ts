import { Request, Response } from "express";
import httpStatus from "http-status";
import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { blockTypeService } from "./blockType.service";

// CREATE
const create = catchAsync(async (req: Request, res: Response) => {
  const result = await blockTypeService.create(req.body);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Block type created successfully",
    data: result,
  });
});

// LIST
const list = catchAsync(async (req: Request, res: Response) => {
  const result = await blockTypeService.list({
    searchTerm: req.query.searchTerm ? String(req.query.searchTerm) : undefined,

    isActive:
      req.query.isActive !== undefined ? String(req.query.isActive) : undefined,
  });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Block types retrieved successfully",
    data: result,
  });
});

// GET SINGLE
const getById = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await blockTypeService.getById(id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Block type retrieved successfully",
    data: result,
  });
});

// UPDATE
const update = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await blockTypeService.update(id, req.body);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Block type updated successfully",
    data: result,
  });
});

// DELETE
const remove = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await blockTypeService.remove(id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Block type deleted successfully",
    data: result,
  });
});

export const blockTypeController = {
  create,
  list,
  getById,
  update,
  remove,
};
