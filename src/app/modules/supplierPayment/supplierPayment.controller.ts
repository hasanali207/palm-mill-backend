import { Request, Response } from "express";
import httpStatus from "http-status";
import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import pick from "../../../shared/pick";
import sendResponse from "../../../shared/sendResponse";
import { SupplierPaymentServices } from "./supplierPayment.service";

const actorOf = (req: Request) => ({ id: req.user.id, role: req.user.role });

const getString = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const createPayment = catchAsync(async (req: Request, res: Response) => {
  const result = await SupplierPaymentServices.createPayment(req.body, actorOf(req));
  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: result.status === "PENDING" ? "Saved — waiting for approval" : "Payment saved",
    data: result,
  });
});

const getPayments = catchAsync(async (req: Request, res: Response) => {
  const options = pick(req.query, ["page", "limit"]);
  const result = await SupplierPaymentServices.getPayments(
    {
      farmerId: getString(req.query.farmerId),
      type: getString(req.query.type),
      status: getString(req.query.status),
      date: getString(req.query.date),
      from: getString(req.query.from),
      to: getString(req.query.to),
    },
    options,
  );
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Payments retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

const approvePayment = catchAsync(async (req: Request, res: Response) => {
  const result = await SupplierPaymentServices.approvePayment(getParam(req.params.id), actorOf(req));
  sendResponse(res, { statusCode: httpStatus.OK, success: true, message: "Payment approved", data: result });
});

const voidPayment = catchAsync(async (req: Request, res: Response) => {
  const result = await SupplierPaymentServices.voidPayment(getParam(req.params.id), req.body.reason, actorOf(req));
  sendResponse(res, { statusCode: httpStatus.OK, success: true, message: "Payment voided", data: result });
});

const getPayables = catchAsync(async (req: Request, res: Response) => {
  const result = await SupplierPaymentServices.getPayables({
    onlyOwed: req.query.onlyOwed === "true",
    searchTerm: getString(req.query.searchTerm),
  });
  sendResponse(res, { statusCode: httpStatus.OK, success: true, message: "Supplier balances retrieved", data: result });
});

const getPaymentReceipt = catchAsync(async (req: Request, res: Response) => {
  const result = await SupplierPaymentServices.getPaymentReceipt(getParam(req.params.id));
  sendResponse(res, { statusCode: httpStatus.OK, success: true, message: "Receipt ready", data: result });
});

export const SupplierPaymentControllers = {
  createPayment,
  getPayments,
  approvePayment,
  voidPayment,
  getPayables,
  getPaymentReceipt,
};
