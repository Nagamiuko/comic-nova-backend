import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import routes from "@/routes/route";
import user from "@/routes/user.route";
import product from "@/routes/product.route";
import comments from "@/routes/comment.route";
import comic from "@/routes/comic.route";
import { originCallback } from "@/config/origins";
import { coinPaymentWebhook } from "@/controllers/user/coins";
import { asyncRoute } from "@/utils/asyncRoute";

const app = express();

app.set("trust proxy", 1);
app.use(
  cors({
    origin: originCallback,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-api-key"],
  })
);
app.post("/api/coins/webhook", express.raw({ type: "application/json" }), asyncRoute(coinPaymentWebhook));
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));

app.get("/", (_req: Request, res: Response) => {
  res.json({ name: "Comic Nova API", status: "ok" });
});
app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});
app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});

app.use("/api", routes);
app.use("/api", user);
app.use("/api", product);
app.use("/api", comic);
app.use("/api", comments);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ message: "Route not found" });
});

app.use(
  (error: any, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    const status = Number(error?.status || error?.statusCode || 500);
    if (status >= 500) console.error("Unhandled API error:", error);
    res.status(status).json({
      message: status >= 500 ? "Internal server error" : error.message,
    });
  }
);

export default app;
