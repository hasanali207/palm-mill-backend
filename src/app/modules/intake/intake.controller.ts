import { Request, Response } from "express";
import httpStatus from "http-status";
import { getParam } from "../../../helpers/getParams";
import { asLocale } from "../../../helpers/millHelpers";
import catchAsync from "../../../shared/catchAsync";
import pick from "../../../shared/pick";
import sendResponse from "../../../shared/sendResponse";
import { IntakeServices } from "./intake.service";

const actorOf = (req: Request) => ({ id: req.user.id, role: req.user.role });

const getString = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const createIntake = catchAsync(async (req: Request, res: Response) => {
  const result = await IntakeServices.createIntake(req.body, actorOf(req));

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Palm nut intake recorded successfully",
    data: result,
  });
});

const getIntakes = catchAsync(async (req: Request, res: Response) => {
  const options = pick(req.query, ["page", "limit", "sortBy", "sortOrder"]);

  const result = await IntakeServices.getIntakes(
    {
      searchTerm: getString(req.query.searchTerm),
      farmerId: getString(req.query.farmerId),
      storageAreaId: getString(req.query.storageAreaId),
      status: getString(req.query.status),
      decision: getString(req.query.decision),
      date: getString(req.query.date),
      from: getString(req.query.from),
      to: getString(req.query.to),
      waitingOnly: req.query.waitingOnly === "true",
    },
    options,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Intakes retrieved successfully",
    meta: result.meta,
    data: result.data,
  });
});

const getIntakeById = catchAsync(async (req: Request, res: Response) => {
  const result = await IntakeServices.getIntakeById(getParam(req.params.id));

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Intake retrieved successfully",
    data: result,
  });
});

const updateIntake = catchAsync(async (req: Request, res: Response) => {
  const result = await IntakeServices.updateIntake(
    getParam(req.params.id),
    req.body,
    actorOf(req),
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Intake updated successfully",
    data: result,
  });
});

const getIntakeReceipt = catchAsync(async (req: Request, res: Response) => {
  const lang = getString(req.query.lang);
  const result = await IntakeServices.getIntakeReceipt(
    getParam(req.params.id),
    lang ? asLocale(lang) : undefined,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Receipt ready",
    data: result,
  });
});

export const IntakeControllers = {
  createIntake,
  getIntakes,
  getIntakeById,
  updateIntake,
  getIntakeReceipt,
};
