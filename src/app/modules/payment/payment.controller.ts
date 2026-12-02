import { Request, Response } from "express";

import { getParam } from "../../../helpers/getParams";

import catchAsync from "../../../shared/catchAsync";
import pick from "../../../shared/pick";
import sendResponse from "../../../shared/sendResponse";
import ApiError from "../../errors/ApiErrors";
import { paymentFilterAbleFields } from "./payment.constant";
import { paymentService } from "./payment.service";

const getActorId = (req: Request): string => {
  const userId = req.user?.id;

  if (!userId) {
    throw new ApiError(401, "Authenticated user not found");
  }

  return userId;
};

const create = catchAsync(async (req: Request, res: Response) => {
  const result = await paymentService.createPayment(req.body, getActorId(req));

  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: "Payment recorded successfully",
    data: result,
  });
});

const list = catchAsync(async (req: Request, res: Response) => {
  const filters = pick(req.query, paymentFilterAbleFields);

  const options = pick(req.query, ["limit", "page", "sortBy", "sortOrder"]);

  const result = await paymentService.listPayments(filters, options);

  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Payments retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

const refund = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await paymentService.refundPayment(
    id,
    Number(req.body.amount),
    req.body.reason,
    getActorId(req),
    req.body.idempotencyKey,
  );

  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: "Refund recorded successfully",
    data: result,
  });
});

export const paymentController = {
  create,
  list,
  refund,
};
