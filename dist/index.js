"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("module-alias/register");
const dotenv_1 = __importDefault(require("dotenv"));
const http_1 = require("http");
const socket_io_1 = require("socket.io");
async function startServer() {
    dotenv_1.default.config();
    const [{ default: app }, { originCallback }, { attachSocketHandlers }, { default: prisma }] = await Promise.all([
        Promise.resolve().then(() => __importStar(require("@/app"))),
        Promise.resolve().then(() => __importStar(require("@/config/origins"))),
        Promise.resolve().then(() => __importStar(require("@/realtime/socket"))),
        Promise.resolve().then(() => __importStar(require("@/utils/prisma"))),
    ]);
    const server = (0, http_1.createServer)(app);
    const io = new socket_io_1.Server(server, {
        path: "/socket.io",
        cors: {
            origin: originCallback,
            credentials: true,
            methods: ["GET", "POST"],
        },
        maxHttpBufferSize: 1e6,
        pingInterval: 25000,
        pingTimeout: 20000,
    });
    app.set("io", io);
    attachSocketHandlers(io);
    const port = Number(process.env.PORT || 5000);
    server.listen(port, "0.0.0.0", () => {
        console.log(`Comic Nova API and Socket.IO listening on ${port}`);
    });
    const shutdown = (signal) => {
        console.log(`${signal} received; closing API server`);
        io.close(() => {
            void prisma.$disconnect().finally(() => process.exit(0));
        });
    };
    process.once("SIGTERM", () => shutdown("SIGTERM"));
    process.once("SIGINT", () => shutdown("SIGINT"));
}
void startServer().catch((error) => {
    console.error("API startup failed:", error);
    process.exitCode = 1;
});
