import cookieParser from "cookie-parser";
import cors from "cors";
import express, { Request, Response } from "express";
import status from "http-status";
import path from "path";
import gloBalErroHandler from "./app/middlewares/globalErrorHandler";
import { globalLimiter } from "./app/middlewares/rateLimiter";
import router from "./app/routes";

const app = express();

// behind Render / Railway / Nginx: real client IP for the rate limiter
app.set("trust proxy", 1);

// Allowed frontends: CORS_ORIGINS=https://mill.example.com,https://admin.example.com
const ORIGINS = [
  ...(process.env.CORS_ORIGINS || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
  "http://localhost:3000",
  "http://192.168.0.103:3000",
  "http://192.168.0.103:3001",
  "https://usine.gilbricelogisticgrp.com/",
  "https://usine.gilbricelogisticgrp.com/",
];

app.use(
  cors({
    origin: ORIGINS,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE"],
    credentials: true,
  }),
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// pictures saved on disk (when Cloudinary is not configured)
app.use(
  "/uploads",
  express.static(path.resolve(process.env.UPLOAD_DIR || "uploads"), {
    maxAge: "30d",
    immutable: true,
  }),
);

app.use(globalLimiter);

app.get("/", (req: Request, res: Response) => {
  res.send({ Message: "Palm Oil Mill API" });
});

app.use("/api/v1", router);

app.use((req: Request, res: Response) => {
  res.status(status.NOT_FOUND).json({
    success: false,
    message: "Api Not Found",
    error: {
      path: req.originalUrl,
      message: "Your requested path is not found",
    },
  });
});

app.use(gloBalErroHandler);

export default app;
