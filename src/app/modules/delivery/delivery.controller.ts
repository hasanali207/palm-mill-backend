import { Request, Response } from "express";
import status from "http-status";
import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import pick from "../../../shared/pick";
import sendResponse from "../../../shared/sendResponse";
import { DeliveryServices } from "./delivery.service";

const paginationKeys = ["limit", "page", "sortBy", "sortOrder"];

const getString = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const getActor = (req: Request) => {
  const user = (req as any).user;
  return { id: user.id as string, role: user.role };
};

const createDelivery = catchAsync(async (req: Request, res: Response) => {
  const result = await DeliveryServices.createDelivery(req.body, getActor(req));

  sendResponse(res, {
    statusCode: status.CREATED,
    success: true,
    message: "Delivery created successfully",
    data: result,
  });
});

const getDeliveries = catchAsync(async (req: Request, res: Response) => {
  const options = pick(req.query, paginationKeys);

  const result = await DeliveryServices.getDeliveries(
    {
      searchTerm: getString(req.query.searchTerm),
      status: getString(req.query.status),
      orderId: getString(req.query.orderId),
      driverId: getString(req.query.driverId),
      from: getString(req.query.from),
      to: getString(req.query.to),
    },
    options,
    getActor(req),
  );

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Deliveries retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

const getDeliverySummary = catchAsync(async (req: Request, res: Response) => {
  const result = await DeliveryServices.getDeliverySummary(getActor(req));

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Delivery summary retrieved successfully",
    data: result,
  });
});

const getDrivers = catchAsync(async (_req: Request, res: Response) => {
  const result = await DeliveryServices.getDrivers();

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Drivers retrieved successfully",
    data: result,
  });
});

const getDeliveryById = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await DeliveryServices.getDeliveryById(id, getActor(req));

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Delivery retrieved successfully",
    data: result,
  });
});

const startDelivery = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await DeliveryServices.startDelivery(id, getActor(req));

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Delivery started successfully",
    data: result,
  });
});

const confirmDelivery = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await DeliveryServices.confirmDelivery(
    id,
    req.body,
    getActor(req),
  );

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Delivery confirmed successfully",
    data: result,
  });
});

const cancelDelivery = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await DeliveryServices.cancelDelivery(
    id,
    req.body.reason,
    getActor(req),
  );

  sendResponse(res, {
    statusCode: status.OK,
    success: true,
    message: "Delivery cancelled successfully",
    data: result,
  });
});

export const DeliveryControllers = {
  createDelivery,
  getDeliveries,
  getDeliverySummary,
  getDrivers,
  getDeliveryById,
  startDelivery,
  confirmDelivery,
  cancelDelivery,
};
