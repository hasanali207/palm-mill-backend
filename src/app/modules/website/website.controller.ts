import { Request, Response } from "express";
import httpStatus from "http-status";

import { getParam } from "../../../helpers/getParams";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { WebsiteServices } from "./website.service";

const actorOf = (req: Request) => ({ id: req.user.id, role: req.user.role });

// ------------------------------------------------------------- PUBLIC

const getPublicContent = catchAsync(async (req: Request, res: Response) => {
  const result = await WebsiteServices.getPublicContent(req.query.locale);

  // browsers/CDN may keep it for a minute; edits show up within ~1 min
  res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Website content retrieved",
    data: result,
  });
});

// ------------------------------------------------------------- SETTINGS

const getSettings = catchAsync(async (_req: Request, res: Response) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Website settings retrieved",
    data: await WebsiteServices.getSettings(),
  });
});

const updateSettings = catchAsync(async (req: Request, res: Response) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Website settings saved",
    data: await WebsiteServices.updateSettings(req.body ?? {}, actorOf(req)),
  });
});

// ------------------------------------------------------------- SECTIONS

const getDefinitions = catchAsync(async (_req: Request, res: Response) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Section definitions retrieved",
    data: WebsiteServices.definitionsForEditor(),
  });
});

const listSections = catchAsync(async (req: Request, res: Response) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Website sections retrieved",
    data: await WebsiteServices.listSections(req.query.locale),
  });
});

const getSection = catchAsync(async (req: Request, res: Response) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Website section retrieved",
    data: await WebsiteServices.getSection(getParam(req.params.key), req.query.locale),
  });
});

const saveSection = catchAsync(async (req: Request, res: Response) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Section saved",
    data: await WebsiteServices.saveSection(
      getParam(req.params.key),
      req.query.locale,
      req.body ?? {},
      actorOf(req),
    ),
  });
});

const setVisibility = catchAsync(async (req: Request, res: Response) => {
  const result = await WebsiteServices.setVisibility(
    getParam(req.params.key),
    req.body?.isVisible,
    actorOf(req),
  );
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: result.isVisible ? "Section is now visible" : "Section hidden",
    data: result,
  });
});

const resetSection = catchAsync(async (req: Request, res: Response) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Section reset to the default text",
    data: await WebsiteServices.resetSection(getParam(req.params.key), req.query.locale, actorOf(req)),
  });
});

// ------------------------------------------------------------- MEDIA

const uploadMedia = catchAsync(async (req: Request, res: Response) => {
  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Picture uploaded",
    data: await WebsiteServices.uploadMedia(req.file, req.body?.alt, actorOf(req)),
  });
});

const listMedia = catchAsync(async (req: Request, res: Response) => {
  const result = await WebsiteServices.listMedia(req.query);
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Pictures retrieved",
    meta: result.meta,
    data: result.data,
  });
});

const updateMedia = catchAsync(async (req: Request, res: Response) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Picture updated",
    data: await WebsiteServices.updateMedia(getParam(req.params.id), req.body ?? {}),
  });
});

const deleteMedia = catchAsync(async (req: Request, res: Response) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Picture deleted",
    data: await WebsiteServices.deleteMedia(
      getParam(req.params.id),
      req.query.force === "true",
      actorOf(req),
    ),
  });
});

export const WebsiteControllers = {
  getPublicContent,
  getSettings,
  updateSettings,
  getDefinitions,
  listSections,
  getSection,
  saveSection,
  setVisibility,
  resetSection,
  uploadMedia,
  listMedia,
  updateMedia,
  deleteMedia,
};
