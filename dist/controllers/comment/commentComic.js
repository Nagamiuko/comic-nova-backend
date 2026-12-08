"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getComicComments = getComicComments;
exports.commentComic = commentComic;
exports.replyComment = replyComment;
exports.deleteComment = deleteComment;
const client_1 = require("@prisma/client");
const prisma_1 = __importDefault(require("@/utils/prisma"));
const events_1 = require("@/realtime/events");
const commentInclude = {
    profile: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
    replies: {
        orderBy: { createdAt: "asc" },
        include: { profile: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
    },
};
async function getComicComments(req, res) {
    const comicId = typeof req.params.comicId === "string" ? req.params.comicId : "";
    const episodeId = typeof req.query.episodeId === "string" ? req.query.episodeId : undefined;
    if (!comicId)
        return res.status(400).json({ message: "comicId is required" });
    try {
        const takeRaw = Number(req.query.take || 50);
        const take = Number.isFinite(takeRaw) ? Math.max(1, Math.min(100, Math.trunc(takeRaw))) : 50;
        const comments = await prisma_1.default.comment.findMany({
            where: { comicId, parentId: null, ...(episodeId ? { episodeId } : {}) },
            orderBy: { createdAt: "desc" },
            take,
            include: commentInclude,
        });
        return res.json({ data: comments, pagination: { take, count: comments.length } });
    }
    catch (error) {
        console.error("Fetch comments failed:", error);
        return res.status(500).json({ message: "Unable to fetch comments" });
    }
}
async function commentComic(req, res) {
    if (!req.auth)
        return res.status(401).json({ message: "Authentication required" });
    const comicId = (typeof req.params.comicId === "string" && req.params.comicId) ||
        (typeof req.body?.comicId === "string" && req.body.comicId) ||
        (typeof req.query.comicId === "string" && req.query.comicId) ||
        "";
    const episodeId = typeof req.body?.episodeId === "string" ? req.body.episodeId : undefined;
    const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
    if (!comicId || !content)
        return res.status(400).json({ message: "comicId and content are required" });
    if (content.length > 2000)
        return res.status(400).json({ message: "Comment must be 2,000 characters or fewer" });
    try {
        const comic = await prisma_1.default.comic.findUnique({ where: { id: comicId }, select: { id: true } });
        if (!comic)
            return res.status(404).json({ message: "Comic not found" });
        if (episodeId) {
            const episode = await prisma_1.default.episode.findUnique({ where: { id: episodeId }, select: { comicId: true } });
            if (!episode || episode.comicId !== comicId)
                return res.status(404).json({ message: "Episode not found for this comic" });
        }
        const comment = await prisma_1.default.comment.create({
            data: { profileId: req.auth.profileId, comicId, episodeId, content },
            include: commentInclude,
        });
        (0, events_1.emitToComic)(req, comicId, "comment:created", comment);
        return res.status(201).json({ message: "Comment added", data: comment });
    }
    catch (error) {
        console.error("Create comment failed:", error);
        return res.status(500).json({ message: "Unable to create comment" });
    }
}
async function replyComment(req, res) {
    if (!req.auth)
        return res.status(401).json({ message: "Authentication required" });
    const comicId = typeof req.params.comicId === "string" ? req.params.comicId : typeof req.body?.comicId === "string" ? req.body.comicId : "";
    const parentId = typeof req.params.parentId === "string" ? req.params.parentId : typeof req.body?.parentId === "string" ? req.body.parentId : "";
    const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
    if (!comicId || !parentId || !content)
        return res.status(400).json({ message: "comicId, parentId, and content are required" });
    if (content.length > 2000)
        return res.status(400).json({ message: "Reply must be 2,000 characters or fewer" });
    try {
        const parent = await prisma_1.default.comment.findUnique({ where: { id: parentId }, select: { id: true, comicId: true, episodeId: true } });
        if (!parent || parent.comicId !== comicId)
            return res.status(404).json({ message: "Parent comment not found for this comic" });
        const reply = await prisma_1.default.comment.create({
            data: { profileId: req.auth.profileId, comicId, episodeId: parent.episodeId, parentId, content },
            include: { profile: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
        });
        (0, events_1.emitToComic)(req, comicId, "comment:created", reply);
        return res.status(201).json({ message: "Reply created", data: reply });
    }
    catch (error) {
        console.error("Create reply failed:", error);
        return res.status(500).json({ message: "Unable to create reply" });
    }
}
async function deleteComment(req, res) {
    if (!req.auth)
        return res.status(401).json({ message: "Authentication required" });
    const commentId = typeof req.params.commentId === "string" ? req.params.commentId : "";
    if (!commentId)
        return res.status(400).json({ message: "commentId is required" });
    try {
        const comment = await prisma_1.default.comment.findUnique({ where: { id: commentId }, select: { id: true, comicId: true, profileId: true } });
        if (!comment)
            return res.status(404).json({ message: "Comment not found" });
        const elevated = req.auth.role === client_1.UserRole.admin || req.auth.role === client_1.UserRole.superadmin;
        if (comment.profileId !== req.auth.profileId && !elevated)
            return res.status(403).json({ message: "You cannot delete this comment" });
        await prisma_1.default.comment.delete({ where: { id: commentId } });
        (0, events_1.emitToComic)(req, comment.comicId || "", "comment:deleted", { id: commentId });
        return res.json({ message: "Comment deleted" });
    }
    catch (error) {
        console.error("Delete comment failed:", error);
        return res.status(500).json({ message: "Unable to delete comment" });
    }
}
