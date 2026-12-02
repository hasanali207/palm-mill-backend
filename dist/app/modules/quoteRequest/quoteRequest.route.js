"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.QuoteRequestRoutes = exports.QuoteRequestPublicRoutes = void 0;
const client_1 = require("@prisma/client");
const express_1 = __importDefault(require("express"));
const auth_1 = __importDefault(require("../../middlewares/auth"));
const quoteRequest_controller_1 = require("./quoteRequest.controller");
/* =====================================================================
   PUBLIC routes — used by the website, no login.
   Mount:  router.use("/public", QuoteRequestPublicRoutes)

   GET   /public/block-types                     price list
   GET   /public/quote-requests/otp/channels     { WHATSAPP, PHONE, EMAIL, default }
   POST  /public/quote-requests/otp/send         { channel: WHATSAPP|PHONE|EMAIL, destination, locale }
   POST  /public/quote-requests/otp/verify       { verificationId, code }
   POST  /public/quote-requests                  form + verificationToken
   ===================================================================== */
const publicRouter = express_1.default.Router();
publicRouter.get("/block-types", quoteRequest_controller_1.QuoteRequestControllers.getPublicBlockTypes);
publicRouter.get("/quote-requests/otp/channels", quoteRequest_controller_1.QuoteRequestControllers.getOtpChannels);
publicRouter.post("/quote-requests/otp/send", quoteRequest_controller_1.QuoteRequestControllers.sendOtp);
publicRouter.post("/quote-requests/otp/verify", quoteRequest_controller_1.QuoteRequestControllers.verifyOtp);
publicRouter.post("/quote-requests", quoteRequest_controller_1.QuoteRequestControllers.createQuoteRequest);
exports.QuoteRequestPublicRoutes = publicRouter;
/* =====================================================================
   STAFF routes — dashboard.
   Mount:  router.use("/quote-requests", QuoteRequestRoutes)

   Sales reps only see / act on requests assigned to them (service).
   ===================================================================== */
const router = express_1.default.Router();
const STAFF_ROLES = [
    client_1.UserRole.OWNER,
    client_1.UserRole.ADMIN,
    client_1.UserRole.SALES_REPRESENTATIVE,
];
const MANAGER_ROLES = [client_1.UserRole.OWNER, client_1.UserRole.ADMIN];
// keep "/summary" above "/:id"
router.get("/summary", (0, auth_1.default)(...STAFF_ROLES), quoteRequest_controller_1.QuoteRequestControllers.getSummary);
router.get("/", (0, auth_1.default)(...STAFF_ROLES), quoteRequest_controller_1.QuoteRequestControllers.getQuoteRequests);
router.get("/:id", (0, auth_1.default)(...STAFF_ROLES), quoteRequest_controller_1.QuoteRequestControllers.getById);
router.patch("/:id/assign", (0, auth_1.default)(...MANAGER_ROLES), quoteRequest_controller_1.QuoteRequestControllers.assign);
router.patch("/:id/status", (0, auth_1.default)(...STAFF_ROLES), quoteRequest_controller_1.QuoteRequestControllers.updateStatus);
router.post("/:id/convert", (0, auth_1.default)(...STAFF_ROLES), quoteRequest_controller_1.QuoteRequestControllers.convertToOrder);
exports.QuoteRequestRoutes = router;
