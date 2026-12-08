import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "@prisma/client";
import { neonConfig } from "@neondatabase/serverless";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required to initialize Prisma");
}

const connectionString = databaseUrl.trim().replace(/^["']|["']$/g, "");
process.env.DATABASE_URL = connectionString;

if (typeof WebSocket !== "undefined") {
  neonConfig.webSocketConstructor = WebSocket;
}

const adapter = new PrismaNeon({ connectionString });
export const prisma = new PrismaClient({ adapter });

export default prisma;
