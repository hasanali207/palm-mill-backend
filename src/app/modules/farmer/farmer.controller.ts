import { Request, Response } from "express";
import httpStatus from "http-status";
import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import pick from "../../../shared/pick";
import sendResponse from "../../../shared/sendResponse";
import { FarmerServices } from "./farmer.service";

const actorOf = (req: Request) => ({ id: req.user.id, role: req.user.role });

const createFarmer = catchAsync(async (req: Request, res: Response) => {
  const result = await FarmerServices.createFarmer(req.body, actorOf(req));

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Farmer registered successfully",
    data: result,
  });
});

const getAllFarmers = catchAsync(async (req: Request, res: Response) => {
  const params = pick(req.query, ["searchTerm", "village", "isActive"]) as any;
  const options = pick(req.query, ["page", "limit", "sortBy", "sortOrder"]);

  const result = await FarmerServices.getAllFarmers(params, options);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Farmers retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

const getFarmerById = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await FarmerServices.getFarmerById(id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Farmer retrieved successfully",
    data: result,
  });
});

const getStatement = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await FarmerServices.getStatement(id, {
    from: typeof req.query.from === "string" ? req.query.from : undefined,
    to: typeof req.query.to === "string" ? req.query.to : undefined,
  });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Supplier statement retrieved successfully",
    data: result,
  });
});

const updateFarmer = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await FarmerServices.updateFarmer(id, req.body, actorOf(req));

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Farmer updated successfully",
    data: result,
  });
});

export const FarmerControllers = {
  createFarmer,
  getAllFarmers,
  getFarmerById,
  getStatement,
  updateFarmer,
};
