"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebsiteRoutes = exports.WebsitePublicRoutes = void 0;
const client_1 = require("@prisma/client");
const express_1 = __importDefault(require("express"));
const multer_1 = __importDefault(require("multer"));
const prisma_1 = __importDefault(require("../../../shared/prisma"));
const ApiErrors_1 = __importDefault(require("../../errors/ApiErrors"));
const auth_1 = __importDefault(require("../../middlewares/auth"));
const website_constant_1 = require("./website.constant");
const website_controller_1 = require("./website.controller");
/* =====================================================================
   PUBLIC — the website reads everything in one call.
   Mount:  router.use("/public", WebsitePublicRoutes)

   GET /public/website?locale=EN|FR
   ===================================================================== */
const publicRouter = express_1.default.Router();
/** Clear error when the Prisma client was generated without the Website models. */
const requireWebsiteModels = (_req, _res, next) => {
    const db = prisma_1.default;
    const missing = ["websiteSetting", "websiteSection", "websiteMedia"].filter((m) => !db[m]);
    if (missing.length) {
        return next(new ApiErrors_1.default(500, `Prisma client has no ${missing.join(", ")}. Add the models from website.prisma to your schema, ` +
            `run "npx prisma migrate dev" + "npx prisma generate", then restart the server.`));
    }
    next();
};
publicRouter.use("/website", requireWebsiteModels);
publicRouter.get("/website", website_controller_1.WebsiteControllers.getPublicContent);
exports.WebsitePublicRoutes = publicRouter;
/* =====================================================================
   DASHBOARD — owner / admin only.
   Mount:  router.use("/website", WebsiteRoutes)
   ===================================================================== */
const router = express_1.default.Router();
router.use(requireWebsiteModels);
const EDITORS = [client_1.UserRole.OWNER, client_1.UserRole.ADMIN];
// pictures are kept in memory, checked, then written by website.storage.ts
const upload = (0, multer_1.default)({
    storage: multer_1.default.memoryStorage(),
    limits: { fileSize: website_constant_1.MEDIA.maxBytes, files: 1 },
});
const singleImage = (req, res, next) => upload.single("file")(req, res, (err) => {
    if (err instanceof multer_1.default.MulterError) {
        return next(new ApiErrors_1.default(400, err.code === "LIMIT_FILE_SIZE"
            ? "Picture is too big (max 5 MB)"
            : err.message));
    }
    next(err);
});
// ---- settings ----
router.get("/settings", (0, auth_1.default)(...EDITORS), website_controller_1.WebsiteControllers.getSettings);
router.patch("/settings", (0, auth_1.default)(...EDITORS), website_controller_1.WebsiteControllers.updateSettings);
// ---- sections ----  (keys contain a dot, e.g. home.hero)
router.get("/sections/definitions", (0, auth_1.default)(...EDITORS), website_controller_1.WebsiteControllers.getDefinitions);
router.get("/sections", (0, auth_1.default)(...EDITORS), website_controller_1.WebsiteControllers.listSections);
router.get("/sections/:key", (0, auth_1.default)(...EDITORS), website_controller_1.WebsiteControllers.getSection);
router.put("/sections/:key", (0, auth_1.default)(...EDITORS), website_controller_1.WebsiteControllers.saveSection);
router.patch("/sections/:key/visibility", (0, auth_1.default)(...EDITORS), website_controller_1.WebsiteControllers.setVisibility);
router.post("/sections/:key/reset", (0, auth_1.default)(...EDITORS), website_controller_1.WebsiteControllers.resetSection);
// ---- media ----
router.get("/media", (0, auth_1.default)(...EDITORS), website_controller_1.WebsiteControllers.listMedia);
router.post("/media", (0, auth_1.default)(...EDITORS), singleImage, website_controller_1.WebsiteControllers.uploadMedia);
router.patch("/media/:id", (0, auth_1.default)(...EDITORS), website_controller_1.WebsiteControllers.updateMedia);
router.delete("/media/:id", (0, auth_1.default)(...EDITORS), website_controller_1.WebsiteControllers.deleteMedia);
exports.WebsiteRoutes = router;
