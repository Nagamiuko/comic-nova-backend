"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.likeComic = likeComic;
exports.unlikeComic = unlikeComic;
const prisma_1 = __importDefault(require("@/utils/prisma"));
const events_1 = require("@/realtime/events");
async function setComicLike(req, res, liked) {
    if (!req.auth)
        return res.status(401).json({ message: "Authentication required" });
    const comicId = typeof req.body?.comicId === "string" ? req.body.comicId : "";
    if (!comicId)
        return res.status(400).json({ message: "comicId is required" });
    try {
        const result = await prisma_1.default.$transaction(async (tx) => {
            const comic = await tx.comic.findUnique({ where: { id: comicId }, select: { id: true } });
            if (!comic)
                return null;
            if (liked) {
                await tx.like.upsert({
                    where: { profileId_comicId: { profileId: req.auth.profileId, comicId } },
                    create: { profileId: req.auth.profileId, comicId },
                    update: {},
                });
            }
            else {
                await tx.like.deleteMany({ where: { profileId: req.auth.profileId, comicId } });
            }
            const totalLikes = await tx.like.count({ where: { comicId } });
            await tx.comic.update({ where: { id: comicId }, data: { likeCount: totalLikes } });
            const userLiked = await tx.like.findUnique({
                where: { profileId_comicId: { profileId: req.auth.profileId, comicId } },
                select: { id: true },
            });
            return { totalLikes, liked: Boolean(userLiked) };
        });
        if (!result)
            return res.status(404).json({ message: "Comic not found" });
        const payload = { comicId, totalLikes: result.totalLikes, liked: result.liked };
        (0, events_1.emitToComic)(req, comicId, "comic:like:updated", payload);
        (0, events_1.emitToUser)(req, req.auth.userId, "comic:like:self", payload);
        return res.json({ message: liked ? "Like saved" : "Like removed", ...payload });
    }
    catch (error) {
        console.error("Update comic like failed:", error);
        return res.status(500).json({ message: "Unable to update like" });
    }
}
function likeComic(req, res) {
    return setComicLike(req, res, true);
}
function unlikeComic(req, res) {
    return setComicLike(req, res, false);
}
