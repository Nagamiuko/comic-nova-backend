"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getRankings = getRankings;
const prisma_1 = __importDefault(require("@/utils/prisma"));
const rankTypes = ["daily", "weekly", "monthly", "all_time"];
async function getRankings(req, res) {
    const rankType = typeof req.query.type === "string" ? req.query.type : "all_time";
    if (!rankTypes.includes(rankType)) {
        return res.status(400).json({ message: `type must be one of ${rankTypes.join(", ")}` });
    }
    const takeValue = Number(req.query.take || 20);
    const take = Number.isFinite(takeValue) ? Math.max(1, Math.min(100, Math.trunc(takeValue))) : 20;
    try {
        const latestPeriod = await prisma_1.default.ranking.findFirst({
            where: { rankType },
            orderBy: { periodStart: "desc" },
            select: { periodStart: true },
        });
        if (latestPeriod) {
            const data = await prisma_1.default.ranking.findMany({
                where: { rankType, periodStart: latestPeriod.periodStart },
                orderBy: { rankPosition: "asc" },
                take,
                include: {
                    comic: {
                        include: {
                            author: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
                            categorie: { select: { id: true, cid: true, name: true, icon: true, color: true } },
                            _count: { select: { likes: true, episodes: true, comments: true } },
                        },
                    },
                },
            });
            return res.json({ data, type: rankType, periodStart: latestPeriod.periodStart });
        }
        const orderBy = rankType === "weekly" || rankType === "daily"
            ? { updatedAt: "desc" }
            : rankType === "monthly"
                ? { likeCount: "desc" }
                : { viewCount: "desc" };
        const comics = await prisma_1.default.comic.findMany({
            take,
            orderBy: [orderBy, { id: "desc" }],
            include: {
                author: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
                categorie: { select: { id: true, cid: true, name: true, icon: true, color: true } },
                _count: { select: { likes: true, episodes: true, comments: true } },
            },
        });
        const data = comics.map((comic, index) => ({ rankPosition: index + 1, scoreValue: rankType === "monthly" ? comic.likeCount : comic.viewCount, comic }));
        return res.json({ data, type: rankType, source: "live" });
    }
    catch (error) {
        console.error("Fetch rankings failed:", error);
        return res.status(500).json({ message: "Unable to fetch rankings" });
    }
}
