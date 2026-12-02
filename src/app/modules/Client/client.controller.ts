import { Request, Response } from "express";
import httpStatus from "http-status";
import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import pick from "../../../shared/pick";
import sendResponse from "../../../shared/sendResponse";
import { ClientServices } from "./client.services";

// ===============================
// CREATE CLIENT
// ===============================

const createClient = catchAsync(async (req: Request, res: Response) => {
  const result = await ClientServices.createClient(req.body, {
    id: req.user.id,
    role: req.user.role,
  });

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Client created successfully",
    data: result,
  });
});

// ===============================
// GET ALL CLIENTS
// ===============================

const getAllClients = catchAsync(async (req: Request, res: Response) => {
  const params = pick(req.query, ["searchTerm", "city", "salesRepId"]);
  const options = pick(req.query, ["page", "limit", "sortBy", "sortOrder"]);

  const result = await ClientServices.getAllClients(params, options, {
    id: req.user.id,
    role: req.user.role,
  });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Clients retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

// ===============================
// GET CLIENT BY ID
// ===============================

const getClientById = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await ClientServices.getClientById(id, {
    id: req.user.id,
    role: req.user.role,
  });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Client retrieved successfully",
    data: result,
  });
});

// ===============================
// UPDATE CLIENT
// ===============================

const updateClient = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await ClientServices.updateClient(id, req.body, {
    id: req.user.id,
    role: req.user.role,
  });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Client updated successfully",
    data: result,
  });
});

const deleteClient = catchAsync(async (req: Request, res: Response) => {
  const id = getParam(req.params.id);
  const result = await ClientServices.deleteClient(id, {
    id: req.user.id,
    role: req.user.role,
  });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Client deleted successfully",
    data: result,
  });
});

export const ClientControllers = {
  createClient,
  getAllClients,
  getClientById,
  updateClient,
  deleteClient,
};
