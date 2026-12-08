"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createComic = createComic;
const client_1 = require("@prisma/client");
const fs_1 = __importDefault(require("fs"));
const sharp_1 = __importDefault(require("sharp"));
const uuid_1 = require("uuid");
const path_1 = __importDefault(require("path"));
const client_s3_1 = require("@aws-sdk/client-s3");
const prisma_1 = __importDefault(require("@/utils/prisma"));
const cloudr2_1 = require("@/utils/cloudr2");
const events_1 = require("@/realtime/events");
const googleDrive_1 = require("@/utils/googleDrive");
function parseTags(value) {
    if (Array.isArray(value))
        return value.map(String).map((tag) => tag.trim()).filter(Boolean).slice(0, 30);
    if (typeof value !== "string" || !value.trim())
        return [];
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed))
        throw new Error("tags must be an array");
    return parsed.map(String).map((tag) => tag.trim()).filter(Boolean).slice(0, 30);
}
async function createComic(req, res) {
    if (!req.auth)
        return res.status(401).json({ message: "Authentication required" });
    if (req.auth.role !== client_1.UserRole.creator && req.auth.role !== client_1.UserRole.admin && req.auth.role !== client_1.UserRole.superadmin) {
        return res.status(403).json({ message: "A creator account is required" });
    }
    const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
    const description = typeof req.body?.description === "string" ? req.body.description.trim() : undefined;
    const categoryId = typeof req.body?.categoryId === "string" ? req.body.categoryId : undefined;
    const status = req.body?.status || client_1.ComicStatus.ongoing;
    const coverUrl = typeof req.body?.coverUrl === "string" ? req.body.coverUrl.trim() : "";
    const files = (req.files || []);
    if (!title)
        return res.status(400).json({ message: "Title is required" });
    if (title.length > 200)
        return res.status(400).json({ message: "Title is too long" });
    if (coverUrl && !(0, googleDrive_1.getGoogleDriveFileId)(coverUrl)) {
        return res.status(400).json({ message: "coverUrl must be a valid Google Drive file link" });
    }
    if (files.length === 0 && !coverUrl) {
        return res.status(400).json({ message: "A cover image file or Google Drive link is required" });
    }
    if (!Object.values(client_1.ComicStatus).includes(status)) {
        return res.status(400).json({ message: "Invalid comic status" });
    }
    let tags;
    try {
        tags = parseTags(req.body?.tags);
    }
    catch {
        return res.status(400).json({ message: "tags must be a JSON array or array of strings" });
    }
    try {
        const result = {
            "1080x1920": [],
            "1080x1080": [],
            others: [],
        };
        for (const file of files) {
            if (!file.mimetype.startsWith("image/")) {
                return res.status(415).json({ message: "Only image cover files are supported" });
            }
        }
        const uploaded = await Promise.all(files.map(async (file) => {
            const buffer = file.buffer || fs_1.default.readFileSync(file.path);
            const metadata = await (0, sharp_1.default)(buffer).metadata();
            const folder = metadata.width === 1080 && metadata.height === 1920
                ? "1080x1920"
                : metadata.width === 1080 && metadata.height === 1080
                    ? "1080x1080"
                    : "others";
            const extension = path_1.default.extname(file.originalname).toLowerCase() || ".jpg";
            const key = `comics/${folder}/${(0, uuid_1.v4)()}${extension}`;
            const command = (0, cloudr2_1.uploadParams)({ ...file, buffer }, key);
            await cloudr2_1.clients3.send(new client_s3_1.PutObjectCommand(command));
            return {
                folder,
                url: `https://pub-ba5965ac0d8a4e23b9781b3defa3c6d1.r2.dev/${process.env.CLOUD_BUCKET}/${key}`,
            };
        }));
        for (const item of uploaded)
            result[item.folder].push(item.url);
        const profile = await prisma_1.default.profile.findUnique({ where: { userId: req.auth.userId }, select: { id: true } });
        if (!profile)
            return res.status(404).json({ message: "Profile not found" });
        const comic = await prisma_1.default.$transaction(async (tx) => {
            const created = await tx.comic.create({
                data: {
                    title,
                    description: description?.slice(0, 10000) || null,
                    coverUrl1: coverUrl ? [coverUrl] : result["1080x1080"].length ? result["1080x1080"] : result.others,
                    coverUrl2: coverUrl ? [coverUrl] : result["1080x1920"].length ? result["1080x1920"] : result.others,
                    tags,
                    status: status,
                    authorId: profile.id,
                    ...(categoryId ? { categorie: { connect: [{ id: categoryId }] } } : {}),
                },
                include: { author: { select: { id: true, username: true, displayName: true } }, categorie: true },
            });
            if (categoryId) {
                await tx.categories.update({ where: { id: categoryId }, data: { count: { increment: 1 } } });
            }
            return created;
        });
        (0, events_1.emitGlobal)(req, "comic:created", comic);
        return res.status(201).json({ message: "Comic created", data: comic });
    }
    catch (error) {
        if (error?.code === "P2003" || error?.code === "P2025") {
            return res.status(404).json({ message: "Category not found" });
        }
        console.error("Create comic failed:", error);
        return res.status(500).json({ message: "Unable to create comic" });
    }
}
