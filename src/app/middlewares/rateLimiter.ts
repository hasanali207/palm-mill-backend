import rateLimit, { ipKeyGenerator } from "express-rate-limit";

// After a day offline a phone sends many records + pictures at once.
export const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX) || 2000,
  standardHeaders: true,
  legacyHeaders: false,
});

export const authLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 5,

  keyGenerator: (req) => {
    const ip = ipKeyGenerator(req.ip || "");
    const username = req.body.username || "unknown";

    return `${ip}-${username}`;
  },

  message: {
    success: false,
    message: "Too many login attempts. Try again later.",
  },

  standardHeaders: true,
  legacyHeaders: false,
});
