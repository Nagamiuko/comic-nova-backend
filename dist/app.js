"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const route_1 = __importDefault(require("@/routes/route"));
const user_route_1 = __importDefault(require("@/routes/user.route"));
const product_route_1 = __importDefault(require("@/routes/product.route"));
const comment_route_1 = __importDefault(require("@/routes/comment.route"));
const comic_route_1 = __importDefault(require("@/routes/comic.route"));
const origins_1 = require("@/config/origins");
const coins_1 = require("@/controllers/user/coins");
const asyncRoute_1 = require("@/utils/asyncRoute");
const app = (0, express_1.default)();
app.set("trust proxy", 1);
app.use((0, cors_1.default)({
    origin: origins_1.originCallback,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-api-key"],
}));
app.post("/api/coins/webhook", express_1.default.raw({ type: "application/json" }), (0, asyncRoute_1.asyncRoute)(coins_1.coinPaymentWebhook));
app.use(express_1.default.json({ limit: "2mb" }));
app.use(express_1.default.urlencoded({ extended: true, limit: "2mb" }));
app.get("/", (_req, res) => {
    res.json({ name: "Comic Nova API", status: "ok" });
});
app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
});
app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
});
app.use("/api", route_1.default);
app.use("/api", user_route_1.default);
app.use("/api", product_route_1.default);
app.use("/api", comic_route_1.default);
app.use("/api", comment_route_1.default);
app.use((_req, res) => {
    res.status(404).json({ message: "Route not found" });
});
app.use((error, _req, res, next) => {
    if (res.headersSent)
        return next(error);
    const status = Number(error?.status || error?.statusCode || 500);
    if (status >= 500)
        console.error("Unhandled API error:", error);
    res.status(status).json({
        message: status >= 500 ? "Internal server error" : error.message,
    });
});
exports.default = app;
