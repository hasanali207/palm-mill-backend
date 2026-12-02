import httpStatus from "http-status";

import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import ApiError from "../../errors/ApiErrors";
import { OrderTrackingService } from "./orderTracking.services";

const getOrderTracking = catchAsync(async (req, res) => {
  const orderNumber = getParam(req.params.orderNumber);

  let trackingNumber: string;

  try {
    trackingNumber = decodeURIComponent(orderNumber).trim();
  } catch {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid tracking number");
  }

  const result = await OrderTrackingService.getOrderTracking(orderNumber);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Shipment tracking retrieved successfully",
    data: result,
  });
});

export const OrderTrackingController = {
  getOrderTracking,
};
