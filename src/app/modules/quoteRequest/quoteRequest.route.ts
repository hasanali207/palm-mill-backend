import { UserRole } from "@prisma/client";
import express from "express";
import auth from "../../middlewares/auth";
import { QuoteRequestControllers } from "./quoteRequest.controller";

/* =====================================================================
   PUBLIC routes — used by the website, no login.
   Mount:  router.use("/public", QuoteRequestPublicRoutes)

   GET   /public/block-types                     price list
   GET   /public/quote-requests/otp/channels     { WHATSAPP, PHONE, EMAIL, default }
   POST  /public/quote-requests/otp/send         { channel: WHATSAPP|PHONE|EMAIL, destination, locale }
   POST  /public/quote-requests/otp/verify       { verificationId, code }
   POST  /public/quote-requests                  form + verificationToken
   ===================================================================== */
const publicRouter = express.Router();

publicRouter.get("/block-types", QuoteRequestControllers.getPublicBlockTypes);

publicRouter.get(
  "/quote-requests/otp/channels",
  QuoteRequestControllers.getOtpChannels,
);

publicRouter.post("/quote-requests/otp/send", QuoteRequestControllers.sendOtp);

publicRouter.post(
  "/quote-requests/otp/verify",
  QuoteRequestControllers.verifyOtp,
);

publicRouter.post(
  "/quote-requests",
  QuoteRequestControllers.createQuoteRequest,
);

export const QuoteRequestPublicRoutes = publicRouter;

/* =====================================================================
   STAFF routes — dashboard.
   Mount:  router.use("/quote-requests", QuoteRequestRoutes)

   Sales reps only see / act on requests assigned to them (service).
   ===================================================================== */
const router = express.Router();

const STAFF_ROLES = [
  UserRole.OWNER,
  UserRole.ADMIN,
  UserRole.SALES_REPRESENTATIVE,
];
const MANAGER_ROLES = [UserRole.OWNER, UserRole.ADMIN];

// keep "/summary" above "/:id"
router.get(
  "/summary",
  auth(...STAFF_ROLES),
  QuoteRequestControllers.getSummary,
);

router.get("/", auth(...STAFF_ROLES), QuoteRequestControllers.getQuoteRequests);

router.get("/:id", auth(...STAFF_ROLES), QuoteRequestControllers.getById);

router.patch(
  "/:id/assign",
  auth(...MANAGER_ROLES),
  QuoteRequestControllers.assign,
);

router.patch(
  "/:id/status",
  auth(...STAFF_ROLES),
  QuoteRequestControllers.updateStatus,
);

router.post(
  "/:id/convert",
  auth(...STAFF_ROLES),
  QuoteRequestControllers.convertToOrder,
);

export const QuoteRequestRoutes = router;
