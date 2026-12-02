import express, { type NextFunction, type Request, type Response } from "express";
import { MILL_ROLES } from "../../../helpers/millHelpers";
import multer from "multer";
import ApiError from "../../errors/ApiErrors";
import auth from "../../middlewares/auth";
import { MillPhotoControllers } from "./millPhoto.controller";

const router = express.Router();

const WRITE_ROLES = MILL_ROLES.PHOTO;
const READ_ROLES = MILL_ROLES.READ;

// The phone shrinks pictures to ~300 KB before upload; 8 MB is the hard limit.
const MAX_BYTES = 8 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
});

const singleImage = (req: Request, res: Response, next: NextFunction) =>
  upload.single("file")(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      return next(
        new ApiError(
          400,
          err.code === "LIMIT_FILE_SIZE" ? "Picture is too big (max 8 MB)" : err.message,
        ),
      );
    }
    next(err as Error | undefined);
  });

router.post("/", auth(...WRITE_ROLES), singleImage, MillPhotoControllers.uploadPhoto);

router.get("/", auth(...READ_ROLES), MillPhotoControllers.getPhotos);

router.delete("/:id", auth(...WRITE_ROLES), MillPhotoControllers.deletePhoto);

export const MillPhotoRoutes = router;

// app routes-e:  { path: "/mill-photos", route: MillPhotoRoutes }
// app.ts-e (local disk only):  app.use("/uploads", express.static(process.env.UPLOAD_DIR || "uploads"));
