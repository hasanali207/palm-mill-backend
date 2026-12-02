import { Prisma } from "@prisma/client";
import { NextFunction, Request, Response } from "express";
import status from "http-status";

/* Sends the real status code (400 / 403 / 404 / 409 …) so the app can tell
   "wrong data" from "server down". The offline sync on the phone relies on it. */
const gloBalErroHandler = (err: any, req: Request, res: Response, _next: NextFunction) => {
  let code: number = Number(err?.statusCode) || status.INTERNAL_SERVER_ERROR;
  let message: string = err?.message || "Something Went Wrong";

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      code = status.CONFLICT;
      message = "This record already exists";
    } else if (err.code === "P2025") {
      code = status.NOT_FOUND;
      message = "Record not found";
    } else if (err.code === "P2003") {
      code = status.BAD_REQUEST;
      message = "A linked record does not exist";
    }
  } else if (err instanceof Prisma.PrismaClientValidationError) {
    code = status.BAD_REQUEST;
    message = "Invalid data";
  } else if (err?.type === "entity.parse.failed") {
    code = status.BAD_REQUEST;
    message = "Invalid JSON body";
  } else if (err?.name === "JsonWebTokenError" || err?.name === "TokenExpiredError") {
    code = status.UNAUTHORIZED;
  }

  if (code >= 500) console.error(err);

  res.status(code).json({
    success: false,
    message,
    // details only while developing
    ...(process.env.NODE_ENV !== "production" && { error: err }),
  });
};

export default gloBalErroHandler;
