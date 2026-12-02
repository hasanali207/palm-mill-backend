import { UserRole } from "@prisma/client";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import multer from "multer";
import prisma from "../../../shared/prisma";
import ApiError from "../../errors/ApiErrors";
import auth from "../../middlewares/auth";
import { MEDIA } from "./website.constant";
import { WebsiteControllers } from "./website.controller";

/* =====================================================================
   PUBLIC — the website reads everything in one call.
   Mount:  router.use("/public", WebsitePublicRoutes)

   GET /public/website?locale=EN|FR
   ===================================================================== */
const publicRouter = express.Router();

/** Clear error when the Prisma client was generated without the Website models. */
const requireWebsiteModels = (
  _req: Request,
  _res: Response,
  next: NextFunction,
) => {
  const db = prisma as unknown as Record<string, unknown>;
  const missing = ["websiteSetting", "websiteSection", "websiteMedia"].filter(
    (m) => !db[m],
  );
  if (missing.length) {
    return next(
      new ApiError(
        500,
        `Prisma client has no ${missing.join(", ")}. Add the models from website.prisma to your schema, ` +
          `run "npx prisma migrate dev" + "npx prisma generate", then restart the server.`,
      ),
    );
  }
  next();
};

publicRouter.use("/website", requireWebsiteModels);

publicRouter.get("/website", WebsiteControllers.getPublicContent);

export const WebsitePublicRoutes = publicRouter;

/* =====================================================================
   DASHBOARD — owner / admin only.
   Mount:  router.use("/website", WebsiteRoutes)
   ===================================================================== */
const router = express.Router();
router.use(requireWebsiteModels);
const EDITORS = [UserRole.OWNER, UserRole.ADMIN];

// pictures are kept in memory, checked, then written by website.storage.ts
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MEDIA.maxBytes, files: 1 },
});

const singleImage = (req: Request, res: Response, next: NextFunction) =>
  upload.single("file")(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      return next(
        new ApiError(
          400,
          err.code === "LIMIT_FILE_SIZE"
            ? "Picture is too big (max 5 MB)"
            : err.message,
        ),
      );
    }
    next(err as Error | undefined);
  });

// ---- settings ----
router.get("/settings", auth(...EDITORS), WebsiteControllers.getSettings);
router.patch("/settings", auth(...EDITORS), WebsiteControllers.updateSettings);

// ---- sections ----  (keys contain a dot, e.g. home.hero)
router.get(
  "/sections/definitions",
  auth(...EDITORS),
  WebsiteControllers.getDefinitions,
);
router.get("/sections", auth(...EDITORS), WebsiteControllers.listSections);
router.get("/sections/:key", auth(...EDITORS), WebsiteControllers.getSection);
router.put("/sections/:key", auth(...EDITORS), WebsiteControllers.saveSection);
router.patch(
  "/sections/:key/visibility",
  auth(...EDITORS),
  WebsiteControllers.setVisibility,
);
router.post(
  "/sections/:key/reset",
  auth(...EDITORS),
  WebsiteControllers.resetSection,
);

// ---- media ----
router.get("/media", auth(...EDITORS), WebsiteControllers.listMedia);
router.post(
  "/media",
  auth(...EDITORS),
  singleImage,
  WebsiteControllers.uploadMedia,
);
router.patch("/media/:id", auth(...EDITORS), WebsiteControllers.updateMedia);
router.delete("/media/:id", auth(...EDITORS), WebsiteControllers.deleteMedia);

export const WebsiteRoutes = router;
