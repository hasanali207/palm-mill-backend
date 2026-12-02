import { Request, Response } from "express";
import httpStatus from "http-status";
import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { MachineServices } from "./machine.service";

const actorOf = (req: Request) => ({ id: req.user.id, role: req.user.role });

const getString = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const getMachines = catchAsync(async (req: Request, res: Response) => {
  const result = await MachineServices.getMachines(req.query.includeInactive === "true");

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Machines retrieved successfully",
    data: result,
  });
});

const createMachine = catchAsync(async (req: Request, res: Response) => {
  const result = await MachineServices.createMachine(req.body, actorOf(req));

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Machine added",
    data: result,
  });
});

const updateMachine = catchAsync(async (req: Request, res: Response) => {
  const result = await MachineServices.updateMachine(
    getParam(req.params.id),
    req.body,
    actorOf(req),
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Machine updated",
    data: result,
  });
});

const createEvent = catchAsync(async (req: Request, res: Response) => {
  const result = await MachineServices.createEvent(req.body, actorOf(req));

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Machine status saved",
    data: result,
  });
});

const updateEvent = catchAsync(async (req: Request, res: Response) => {
  const result = await MachineServices.updateEvent(
    getParam(req.params.eventId),
    req.body,
    actorOf(req),
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Machine event updated",
    data: result,
  });
});

const getEvents = catchAsync(async (req: Request, res: Response) => {
  const result = await MachineServices.getEvents({
    date: getString(req.query.date),
    machineId: getString(req.query.machineId),
  });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Machine events retrieved successfully",
    data: result,
  });
});

const getDailySummary = catchAsync(async (req: Request, res: Response) => {
  const result = await MachineServices.getDailySummary(getString(req.query.date));

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Machine uptime / downtime retrieved successfully",
    data: result,
  });
});

export const MachineControllers = {
  getMachines,
  createMachine,
  updateMachine,
  createEvent,
  updateEvent,
  getEvents,
  getDailySummary,
};
