import { Request, Response } from "express";
import httpStatus from "http-status";
import { asLocale, userLocale } from "../../../helpers/millHelpers";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { MillReportServices } from "./millReport.service";

const actorOf = (req: Request) => ({ id: req.user.id, role: req.user.role });

const getString = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const getDailyReport = catchAsync(async (req: Request, res: Response) => {
  const result = await MillReportServices.getDailyReport(getString(req.query.date));

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Daily production report retrieved successfully",
    data: result,
  });
});

const saveDailyNote = catchAsync(async (req: Request, res: Response) => {
  const result = await MillReportServices.saveDailyNote(req.body, actorOf(req));

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Daily note saved",
    data: result,
  });
});

const getDailyWhatsapp = catchAsync(async (req: Request, res: Response) => {
  const q = getString(req.query.lang);
  const lang = q ? asLocale(q) : await userLocale(req.user.id);
  const result = await MillReportServices.getDailyWhatsapp(
    getString(req.query.date),
    getString(req.query.phone),
    lang,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "WhatsApp report ready",
    data: result,
  });
});

const getRangeReport = catchAsync(async (req: Request, res: Response) => {
  const result = await MillReportServices.getRangeReport(
    getString(req.query.from),
    getString(req.query.to),
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Production report retrieved successfully",
    data: result,
  });
});

export const MillReportControllers = {
  getDailyReport,
  saveDailyNote,
  getDailyWhatsapp,
  getRangeReport,
};
