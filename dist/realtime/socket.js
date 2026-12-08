"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.attachSocketHandlers = attachSocketHandlers;
const prisma_1 = __importDefault(require("@/utils/prisma"));
const token_1 = require("@/utils/token");
function getSocketToken(socket) {
    const authToken = socket.handshake.auth?.token;
    if (typeof authToken === "string" && authToken.trim())
        return authToken.trim();
    const authorization = socket.handshake.headers.authorization;
    if (typeof authorization === "string" && authorization.startsWith("Bearer ")) {
        return authorization.slice(7).trim();
    }
    return undefined;
}
function attachSocketHandlers(io) {
    io.use(async (socket, next) => {
        const token = getSocketToken(socket);
        if (!token)
            return next(); // Public comic rooms support signed-out readers.
        try {
            const claims = (0, token_1.verifyAccessToken)(token);
            const userId = claims.userId || claims.sub || claims.id;
            if (!userId)
                return next(new Error("unauthorized"));
            const profile = await prisma_1.default.profile.findFirst({
                where: { userId, accessToken: token },
                select: {
                    id: true,
                    userId: true,
                    username: true,
                    role: true,
                    user: { select: { isVerified: true } },
                },
            });
            if (!profile || !profile.user.isVerified) {
                return next(new Error("unauthorized"));
            }
            socket.data.auth = {
                userId: profile.userId,
                profileId: profile.id,
                username: profile.username,
                role: profile.role,
            };
            next();
        }
        catch {
            next(new Error("unauthorized"));
        }
    });
    io.on("connection", (socket) => {
        const auth = socket.data.auth;
        if (auth)
            socket.join(`user:${auth.userId}`);
        socket.emit("realtime:ready", { authenticated: Boolean(auth) });
        socket.on("comic:join", async (payload = {}, ack) => {
            const comicId = typeof payload.comicId === "string" ? payload.comicId : "";
            if (!comicId || comicId.length > 100) {
                ack?.({ ok: false, message: "Invalid comicId" });
                return;
            }
            try {
                const exists = await prisma_1.default.comic.findUnique({
                    where: { id: comicId },
                    select: { id: true },
                });
                if (!exists) {
                    ack?.({ ok: false, message: "Comic not found" });
                    return;
                }
                await socket.join(`comic:${comicId}`);
                ack?.({ ok: true, room: `comic:${comicId}` });
            }
            catch {
                ack?.({ ok: false, message: "Unable to join comic room" });
            }
        });
        socket.on("comic:leave", (payload = {}) => {
            if (typeof payload.comicId === "string") {
                void socket.leave(`comic:${payload.comicId}`);
            }
        });
        socket.on("episode:join", async (payload = {}, ack) => {
            const episodeId = typeof payload.episodeId === "string" ? payload.episodeId : "";
            if (!episodeId || episodeId.length > 100) {
                ack?.({ ok: false, message: "Invalid episodeId" });
                return;
            }
            try {
                const episode = await prisma_1.default.episode.findUnique({
                    where: { id: episodeId },
                    select: { id: true, comicId: true },
                });
                if (!episode) {
                    ack?.({ ok: false, message: "Episode not found" });
                    return;
                }
                await socket.join(`comic:${episode.comicId}`);
                await socket.join(`episode:${episodeId}`);
                ack?.({ ok: true, comicId: episode.comicId, episodeId });
            }
            catch {
                ack?.({ ok: false, message: "Unable to join episode room" });
            }
        });
        socket.on("episode:leave", (payload = {}) => {
            if (typeof payload.episodeId === "string") {
                void socket.leave(`episode:${payload.episodeId}`);
            }
        });
    });
}
