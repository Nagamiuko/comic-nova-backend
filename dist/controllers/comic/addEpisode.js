"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.addEpisode = addEpisode;
exports.getEpisode = getEpisode;
const client_1 = require("@prisma/client");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const sharp_1 = __importDefault(require("sharp"));
const uuid_1 = require("uuid");
const client_s3_1 = require("@aws-sdk/client-s3");
const prisma_1 = __importDefault(require("@/utils/prisma"));
const cloudr2_1 = require("@/utils/cloudr2");
const events_1 = require("@/realtime/events");
const googleDrive_1 = require("@/utils/googleDrive");
async function addEpisode(req, res) {
    if (!req.auth)
        return res.status(401).json({ message: "Authentication required" });
    const comicId = (typeof req.params.comicId === "string" && req.params.comicId) ||
        (typeof req.body?.comicId === "string" && req.body.comicId) ||
        (typeof req.query.comicId === "string" && req.query.comicId) ||
        "";
    const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
    const files = (req.files || []);
    const mediaLinks = req.body?.mediaLinks === undefined ? [] : (0, googleDrive_1.parseDriveMediaLinks)(req.body.mediaLinks);
    const type = req.body?.type === client_1.EpisodeType.premium ? client_1.EpisodeType.premium : client_1.EpisodeType.free;
    const coinCost = Number(req.body?.coinCost ?? req.body?.coin_cost ?? 0);
    const requestedNumber = Number(req.body?.episodeNumber ?? req.body?.episode_number);
    if (!comicId || !title)
        return res.status(400).json({ message: "comicId and title are required" });
    if (mediaLinks === null)
        return res.status(400).json({ message: "mediaLinks must contain valid Google Drive file links and media types" });
    if (files.length === 0 && mediaLinks.length === 0) {
        return res.status(400).json({ message: "Add at least one image upload or Google Drive media link" });
    }
    if (files.length + mediaLinks.length > 40)
        return res.status(400).json({ message: "An episode can contain at most 40 media items" });
    if (type === client_1.EpisodeType.premium && (!Number.isInteger(coinCost) || coinCost < 1 || coinCost > 100000)) {
        return res.status(400).json({ message: "Premium episodes require a valid coinCost" });
    }
    try {
        const [comic, profile] = await Promise.all([
            prisma_1.default.comic.findUnique({ where: { id: comicId }, select: { id: true, authorId: true } }),
            prisma_1.default.profile.findUnique({ where: { userId: req.auth.userId }, select: { id: true } }),
        ]);
        if (!comic)
            return res.status(404).json({ message: "Comic not found" });
        if (!profile)
            return res.status(404).json({ message: "Profile not found" });
        const elevated = req.auth.role === client_1.UserRole.admin || req.auth.role === client_1.UserRole.superadmin;
        if (!elevated && comic.authorId !== profile.id) {
            return res.status(403).json({ message: "Only the comic author can add episodes" });
        }
        if (files.some((file) => !file.mimetype.startsWith("image/"))) {
            return res.status(415).json({ message: "Only image files are supported" });
        }
        const episodeNumber = Number.isInteger(requestedNumber) && requestedNumber > 0
            ? requestedNumber
            : ((await prisma_1.default.episode.findFirst({ where: { comicId }, orderBy: { episodeNumber: "desc" }, select: { episodeNumber: true } }))?.episodeNumber || 0) + 1;
        const uploadedMedia = await Promise.all(files.map(async (file, index) => {
            const buffer = file.buffer || fs_1.default.readFileSync(file.path);
            await (0, sharp_1.default)(buffer).metadata(); // Reject invalid images before uploading.
            const extension = path_1.default.extname(file.originalname).toLowerCase() || ".jpg";
            const key = `episodes/${comicId}/${episodeNumber}/${String(index + 1).padStart(3, "0")}-${(0, uuid_1.v4)()}${extension}`;
            await cloudr2_1.clients3.send(new client_s3_1.PutObjectCommand((0, cloudr2_1.uploadParams)({ ...file, buffer }, key)));
            return {
                order: index + 1,
                imageUrl: `https://pub-ba5965ac0d8a4e23b9781b3defa3c6d1.r2.dev/${process.env.CLOUD_BUCKET}/${key}`,
            };
        }));
        const linkedMedia = mediaLinks.map((link, index) => ({
            order: uploadedMedia.length + index + 1,
            imageUrl: (0, googleDrive_1.toStoredDriveMediaUrl)(link),
        }));
        const episode = await prisma_1.default.episode.create({
            data: {
                comicId,
                title: title.slice(0, 200),
                episodeNumber,
                type,
                coinCost: type === client_1.EpisodeType.premium ? coinCost : 0,
                contentImages: { create: [...uploadedMedia, ...linkedMedia] },
            },
            include: { contentImages: { orderBy: { order: "asc" } } },
        });
        const episodeWithMedia = {
            ...episode,
            contentImages: episode.contentImages.map(googleDrive_1.withMediaMetadata),
        };
        (0, events_1.emitToComic)(req, comicId, "episode:created", episodeWithMedia);
        (0, events_1.emitToUser)(req, req.auth.userId, "episode:created", { comicId, episode: episodeWithMedia });
        return res.status(201).json({ message: "Episode created", episode: episodeWithMedia });
    }
    catch (error) {
        if (error?.code === "P2002")
            return res.status(409).json({ message: "Episode number already exists" });
        if (error?.code === "P2003" || error?.code === "P2025")
            return res.status(404).json({ message: "Comic not found" });
        console.error("Add episode failed:", error);
        return res.status(500).json({ message: "Unable to add episode" });
    }
}
async function getEpisode(req, res) {
    const episodeId = typeof req.params.episodeId === "string" ? req.params.episodeId : "";
    const comicId = typeof req.params.comicId === "string" ? req.params.comicId : "";
    const episodeNumber = Number(req.params.episodeNumber);
    if (!episodeId && (!comicId || !Number.isInteger(episodeNumber) || episodeNumber < 1)) {
        return res.status(400).json({ message: "episodeId or a valid comicId and episodeNumber are required" });
    }
    try {
        const include = {
            comic: { include: { author: { select: { id: true, username: true, displayName: true } } } },
            contentImages: { orderBy: { order: "asc" } },
        };
        const episode = episodeId
            ? await prisma_1.default.episode.findUnique({ where: { id: episodeId }, include })
            : await prisma_1.default.episode.findUnique({
                where: { comicId_episodeNumber: { comicId, episodeNumber } },
                include,
            });
        if (!episode)
            return res.status(404).json({ message: "Episode not found" });
        if (episode.type === client_1.EpisodeType.premium) {
            const elevated = req.auth && (req.auth.role === client_1.UserRole.admin || req.auth.role === client_1.UserRole.superadmin);
            const author = req.auth && episode.comic.authorId === req.auth.profileId;
            const purchased = req.auth
                ? Boolean(await prisma_1.default.coinTransaction.findFirst({
                    where: { profileId: req.auth.profileId, episodeId: episode.id, transactionType: "purchase" },
                    select: { id: true },
                }))
                : false;
            if (!elevated && !author && !purchased) {
                return res.status(req.auth ? 403 : 401).json({ message: "This episode must be purchased" });
            }
        }
        const updated = await prisma_1.default.episode.update({
            where: { id: episode.id },
            data: { viewCount: { increment: 1 } },
            select: { viewCount: true },
        });
        (0, events_1.emitToComic)(req, episode.comicId, "episode:view:updated", { episodeId: episode.id, viewCount: updated.viewCount });
        return res.json({
            data: {
                ...episode,
                contentImages: episode.contentImages.map(googleDrive_1.withMediaMetadata),
                viewCount: updated.viewCount,
            },
        });
    }
    catch (error) {
        console.error("Fetch episode failed:", error);
        return res.status(500).json({ message: "Unable to fetch episode" });
    }
}
