import "module-alias/register";
import dotenv from "dotenv";
import { createServer } from "http";
import { Server } from "socket.io";

async function startServer() {
  dotenv.config();
  const [{ default: app }, { originCallback }, { attachSocketHandlers }, { default: prisma }] =
    await Promise.all([
      import("@/app"),
      import("@/config/origins"),
      import("@/realtime/socket"),
      import("@/utils/prisma"),
    ]);
  const server = createServer(app);
  const io = new Server(server, {
    path: "/socket.io",
    cors: {
      origin: originCallback,
      credentials: true,
      methods: ["GET", "POST"],
    },
    maxHttpBufferSize: 1e6,
    pingInterval: 25_000,
    pingTimeout: 20_000,
  });

  app.set("io", io);
  attachSocketHandlers(io);

  const port = Number(process.env.PORT || 5000);
  server.listen(port, "0.0.0.0", () => {
    console.log(`Comic Nova API and Socket.IO listening on ${port}`);
  });

  const shutdown = (signal: string) => {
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
