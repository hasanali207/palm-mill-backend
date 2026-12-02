import { Request, Response } from "express";

import catchAsync from "../../../shared/catchAsync";
import { reportService } from "./report.service";

const getOrders = catchAsync(async (req: Request, res: Response) => {
  const result = await reportService.orders(
    req.query,
    {
      page: Number(req.query.page) || 1,
      limit: Math.min(Number(req.query.limit) || 10, 100), // cap page size
    },
    req.user as any,
  );

  res.status(200).json({
    success: true,
    message: "Orders report retrieved successfully",
    data: result,
  });
});

const getPayments = catchAsync(async (req: Request, res: Response) => {
  const result = await reportService.payments(
    req.query,
    {
      page: Number(req.query.page) || 1,
      limit: Math.min(Number(req.query.limit) || 10, 100), // cap page size
    },
    req.user as any,
  );

  res.status(200).json({
    success: true,
    message: "Payments report retrieved successfully",
    data: result,
  });
});

const exportOrders = catchAsync(async (req: Request, res: Response) => {
  const result = await reportService.exportOrders(req.query, req.user as any);

  res.status(200).json({
    success: true,
    message: "Orders export data retrieved successfully",
    data: result,
  });
});

const exportPayments = catchAsync(async (req: Request, res: Response) => {
  const result = await reportService.exportPayments(req.query, req.user as any);

  res.status(200).json({
    success: true,
    message: "Payments export data retrieved successfully",
    data: result,
  });
});

export const reportController = {
  getOrders,
  getPayments,
  exportOrders,
  exportPayments,
};
