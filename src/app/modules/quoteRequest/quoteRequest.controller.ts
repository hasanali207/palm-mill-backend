import { Request, Response } from "express";
import httpStatus from "http-status";

import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import pick from "../../../shared/pick";
import sendResponse from "../../../shared/sendResponse";
import { QuoteRequestServices } from "./quoteRequest.service";

const actorOf = (req: Request) => ({ id: req.user.id, role: req.user.role });

const metaOf = (req: Request) => ({
  ip: req.ip ?? null,
  userAgent: String(req.headers["user-agent"] ?? "") || null,
});

// =====================================================================
// PUBLIC (website)
// =====================================================================

const getPublicBlockTypes = catchAsync(async (_req: Request, res: Response) => {
  const result = await QuoteRequestServices.getPublicBlockTypes();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Block types retrieved successfully",
    data: result,
  });
});

const getOtpChannels = catchAsync(async (_req: Request, res: Response) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Verification channels retrieved",
    data: QuoteRequestServices.getOtpChannels(),
  });
});

const sendOtp = catchAsync(async (req: Request, res: Response) => {
  const result = await QuoteRequestServices.sendOtp(req.body, metaOf(req));

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Verification code sent",
    data: result,
  });
});

const verifyOtp = catchAsync(async (req: Request, res: Response) => {
  const result = await QuoteRequestServices.verifyOtp(req.body);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Verified successfully",
    data: result,
  });
});

const createQuoteRequest = catchAsync(async (req: Request, res: Response) => {
  const result = await QuoteRequestServices.createQuoteRequest(
    req.body,
    metaOf(req),
  );

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Your quote request has been received",
    data: result,
  });
});

// =====================================================================
// STAFF (dashboard)
// =====================================================================

const getQuoteRequests = catchAsync(async (req: Request, res: Response) => {
  const filters = pick(req.query, [
    "searchTerm",
    "status",
    "source",
    "assignedToId",
    "from",
    "to",
  ]);
  const options = pick(req.query, ["page", "limit", "sortBy", "sortOrder"]);

  const result = await QuoteRequestServices.getQuoteRequests(
    filters,
    options,
    actorOf(req),
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Quote requests retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

const getSummary = catchAsync(async (req: Request, res: Response) => {
  const result = await QuoteRequestServices.getSummary(actorOf(req));

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Quote request summary retrieved successfully",
    data: result,
  });
});

const getById = catchAsync(async (req: Request, res: Response) => {
  const result = await QuoteRequestServices.getById(
    getParam(req.params.id),
    actorOf(req),
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Quote request retrieved successfully",
    data: result,
  });
});

const assign = catchAsync(async (req: Request, res: Response) => {
  const salesRepId =
    typeof req.body.salesRepId === "string" && req.body.salesRepId.trim()
      ? req.body.salesRepId.trim()
      : null;

  const result = await QuoteRequestServices.assign(
    getParam(req.params.id),
    salesRepId,
    actorOf(req),
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: salesRepId ? "Quote request assigned" : "Quote request unassigned",
    data: result,
  });
});

const updateStatus = catchAsync(async (req: Request, res: Response) => {
  const result = await QuoteRequestServices.updateStatus(
    getParam(req.params.id),
    req.body,
    actorOf(req),
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Quote request status updated",
    data: result,
  });
});

const convertToOrder = catchAsync(async (req: Request, res: Response) => {
  const result = await QuoteRequestServices.convertToOrder(
    getParam(req.params.id),
    req.body ?? {},
    actorOf(req),
  );

  sendResponse(res, {
    statusCode: result.alreadyConverted ? httpStatus.OK : httpStatus.CREATED,
    success: true,
    message: result.alreadyConverted
      ? "Quote request was already converted"
      : `Order ${result.order.orderNumber} created from quote request`,
    data: result,
  });
});

export const QuoteRequestControllers = {
  getPublicBlockTypes,
  getOtpChannels,
  sendOtp,
  verifyOtp,
  createQuoteRequest,
  getQuoteRequests,
  getSummary,
  getById,
  assign,
  updateStatus,
  convertToOrder,
};
