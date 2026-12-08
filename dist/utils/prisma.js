"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.prisma = void 0;
const adapter_neon_1 = require("@prisma/adapter-neon");
const client_1 = require("@prisma/client");
const serverless_1 = require("@neondatabase/serverless");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to initialize Prisma");
}
const connectionString = databaseUrl.trim().replace(/^["']|["']$/g, "");
process.env.DATABASE_URL = connectionString;
if (typeof WebSocket !== "undefined") {
    serverless_1.neonConfig.webSocketConstructor = WebSocket;
}
const adapter = new adapter_neon_1.PrismaNeon({ connectionString });
exports.prisma = new client_1.PrismaClient({ adapter });
exports.default = exports.prisma;
