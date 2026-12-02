import { Request, Response } from "express";
import httpStatus from "http-status";
import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { MillConfigServices } from "./millConfig.service";

const actorOf = (req: Request) => ({ id: req.user.id, role: req.user.role });

const ok = (res: Response, message: string, data: unknown, statusCode: number = httpStatus.OK) =>
  sendResponse(res, { statusCode, success: true, message, data });

// settings
const getSettings = catchAsync(async (_req: Request, res: Response) => {
  ok(res, "Settings retrieved", await MillConfigServices.getSettings());
});
const updateSettings = catchAsync(async (req: Request, res: Response) => {
  ok(res, "Settings saved", await MillConfigServices.updateSettings(req.body, actorOf(req)));
});

// grades
const getGrades = catchAsync(async (req: Request, res: Response) => {
  ok(res, "Grades retrieved", await MillConfigServices.getGrades(req.query.includeInactive === "true"));
});
const createGrade = catchAsync(async (req: Request, res: Response) => {
  ok(res, "Grade created", await MillConfigServices.createGrade(req.body, actorOf(req)), httpStatus.CREATED);
});
const updateGrade = catchAsync(async (req: Request, res: Response) => {
  ok(res, "Grade updated", await MillConfigServices.updateGrade(getParam(req.params.id), req.body, actorOf(req)));
});

// prices
const getPrices = catchAsync(async (req: Request, res: Response) => {
  ok(
    res,
    "Prices retrieved",
    await MillConfigServices.getPrices({
      gradeId: typeof req.query.gradeId === "string" ? req.query.gradeId : undefined,
      includeEnded: req.query.includeEnded === "true",
    }),
  );
});
const createPrice = catchAsync(async (req: Request, res: Response) => {
  ok(res, "Price saved", await MillConfigServices.createPrice(req.body, actorOf(req)), httpStatus.CREATED);
});
const endPrice = catchAsync(async (req: Request, res: Response) => {
  ok(res, "Price ended", await MillConfigServices.endPrice(getParam(req.params.id), req.body.reason, actorOf(req)));
});

// stages
const getStages = catchAsync(async (req: Request, res: Response) => {
  ok(res, "Stages retrieved", await MillConfigServices.getStages(req.query.includeInactive === "true"));
});
const createStage = catchAsync(async (req: Request, res: Response) => {
  ok(res, "Stage created", await MillConfigServices.createStage(req.body, actorOf(req)), httpStatus.CREATED);
});
const updateStage = catchAsync(async (req: Request, res: Response) => {
  ok(res, "Stage updated", await MillConfigServices.updateStage(getParam(req.params.id), req.body, actorOf(req)));
});
const reorderStages = catchAsync(async (req: Request, res: Response) => {
  ok(res, "Stages reordered", await MillConfigServices.reorderStages(req.body.ids, actorOf(req)));
});

export const MillConfigControllers = {
  getSettings,
  updateSettings,
  getGrades,
  createGrade,
  updateGrade,
  getPrices,
  createPrice,
  endPrice,
  getStages,
  createStage,
  updateStage,
  reorderStages,
};
