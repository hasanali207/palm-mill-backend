import { Request, Response } from "express";
import httpStatus from "http-status";
import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { OrderServices } from "./order.services";

// ========================================
// CREATE ORDER
// ========================================

const createOrder = catchAsync(async (req: Request, res: Response) => {
  const actor = {
    id: req.user.id,
    role: req.user.role,
  };

  const result = await OrderServices.createOrder(req.body, actor);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Order created successfully",
    data: result,
  });
});

// ========================================
// GET ALL ORDERS
// ========================================

const getAllOrders = catchAsync(async (req: Request, res: Response) => {
  const { searchTerm, status, clientId, page, limit, sortBy, sortOrder } =
    req.query;

  const filters = {
    ...(searchTerm && {
      searchTerm: String(searchTerm),
    }),
    ...(status && {
      status: String(status) as any,
    }),
    ...(clientId && {
      clientId: String(clientId),
    }),
  };

  const options = {
    page: Number(page) || 1,
    limit: Number(limit) || 10,
    sortBy: sortBy ? String(sortBy) : "createdAt",
    sortOrder: sortOrder === "asc" ? "asc" : "desc",
  };

  const actor = {
    id: req.user.id,
    role: req.user.role,
  };

  const result = await OrderServices.getAllOrders(filters, options, actor);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Orders retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

// ========================================
// GET SINGLE ORDER
// ========================================

const getOrderById = catchAsync(async (req: Request, res: Response) => {
  const actor = {
    id: req.user.id,
    role: req.user.role,
  };
  const id = getParam(req.params.id);
  const result = await OrderServices.getOrderById(id, actor);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Order retrieved successfully",
    data: result,
  });
});

// ========================================
// CANCEL ORDER
// ========================================

const cancelOrder = catchAsync(async (req: Request, res: Response) => {
  const actor = {
    id: req.user.id,
    role: req.user.role,
  };
  const id = getParam(req.params.id);
  const result = await OrderServices.cancelOrder(id, req.body.reason, actor);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Order cancelled successfully",
    data: result,
  });
});

// ========================================
// CHANGE ORDER STATUS
// ========================================

const changeStatus = catchAsync(async (req: Request, res: Response) => {
  const actor = {
    id: req.user.id,
    role: req.user.role,
  };

  const id = getParam(req.params.id);
  const result = await OrderServices.changeStatus(
    id,
    req.body.status,
    actor,
    req.body.reason,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Order status updated successfully",
    data: result,
  });
});

// ========================================
// EXPORT CONTROLLER
// ========================================

export const OrderControllers = {
  createOrder,
  getAllOrders,
  getOrderById,
  cancelOrder,
  changeStatus,
};
