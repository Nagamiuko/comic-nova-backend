"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.comicDetail = comicDetail;
const prisma_1 = __importDefault(require("@/utils/prisma"));
async function comicDetail(req, res) {
    const comicId = (typeof req.params.comicId === "string" && req.params.comicId) ||
        (typeof req.query.comicId === "string" && req.query.comicId) ||
        "";
    if (!comicId)
        return res.status(400).json({ message: "comicId is required" });
    try {
        const comic = await prisma_1.default.comic.findUnique({
            where: { id: comicId },
            include: {
                author: { select: { id: true, username: true, displayName: true, avatarUrl: true, role: true } },
                categorie: { select: { id: true, cid: true, name: true, icon: true, color: true } },
                episodes: {
                    select: {
                        id: true,
                        comicId: true,
                        title: true,
                        episodeNumber: true,
                        type: true,
                        coinCost: true,
                        viewCount: true,
                        createdAt: true,
                        updatedAt: true,
                    },
                    orderBy: { episodeNumber: "asc" },
                },
                comments: {
                    where: { parentId: null },
                    orderBy: { createdAt: "desc" },
                    take: 100,
                    include: {
                        profile: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
                        replies: {
                            orderBy: { createdAt: "asc" },
                            include: {
                                profile: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
                            },
                        },
                    },
                },
                _count: { select: { likes: true, comments: true, episodes: true } },
            },
        });
        if (!comic)
            return res.status(404).json({ message: "Comic not found" });
        const [likedByCurrentUser, bookmarkedByCurrentUser] = req.auth
            ? await Promise.all([
                prisma_1.default.like.findUnique({ where: { profileId_comicId: { profileId: req.auth.profileId, comicId } }, select: { id: true } }),
                prisma_1.default.bookmark.findUnique({ where: { profileId_comicId: { profileId: req.auth.profileId, comicId } }, select: { id: true } }),
            ]).then(([like, bookmark]) => [Boolean(like), Boolean(bookmark)])
            : [false, false];
        return res.json({ message: "Comic detail fetched", data: { ...comic, likedByCurrentUser, bookmarkedByCurrentUser } });
    }
    catch (error) {
        console.error("Fetch comic detail failed:", error);
        return res.status(500).json({ message: "Unable to fetch comic detail" });
    }
}
