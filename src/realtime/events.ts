import type { Request } from "express";
import type { Server } from "socket.io";

export function socketServer(req: Request): Server | undefined {
  return req.app.get("io") as Server | undefined;
}

export function emitToComic(
  req: Request,
  comicId: string,
  event: string,
  payload: unknown
) {
  socketServer(req)?.to(`comic:${comicId}`).emit(event, payload);
}

export function emitToUser(
  req: Request,
  userId: string,
  event: string,
  payload: unknown
) {
  socketServer(req)?.to(`user:${userId}`).emit(event, payload);
}

export function emitGlobal(req: Request, event: string, payload: unknown) {
  socketServer(req)?.emit(event, payload);
}
