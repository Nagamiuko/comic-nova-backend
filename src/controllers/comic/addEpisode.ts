import { Request, Response } from "express";
import { EpisodeType, UserRole } from "@prisma/client";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { v4 as uuidv4 } from "uuid";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import prisma from "@/utils/prisma";
import { clients3, uploadParams } from "@/utils/cloudr2";
import { emitToComic, emitToUser } from "@/realtime/events";
import { parseDriveMediaLinks, toStoredDriveMediaUrl, withMediaMetadata } from "@/utils/googleDrive";

export async function addEpisode(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  const comicId =
    (typeof req.params.comicId === "string" && req.params.comicId) ||
    (typeof req.body?.comicId === "string" && req.body.comicId) ||
    (typeof req.query.comicId === "string" && req.query.comicId) ||
    "";
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const files = (req.files || []) as Express.Multer.File[];
  const mediaLinks = req.body?.mediaLinks === undefined ? [] : parseDriveMediaLinks(req.body.mediaLinks);
  const type = req.body?.type === EpisodeType.premium ? EpisodeType.premium : EpisodeType.free;
  const coinCost = Number(req.body?.coinCost ?? req.body?.coin_cost ?? 0);
  const requestedNumber = Number(req.body?.episodeNumber ?? req.body?.episode_number);

  if (!comicId || !title) return res.status(400).json({ message: "comicId and title are required" });
  if (mediaLinks === null) return res.status(400).json({ message: "mediaLinks must contain valid Google Drive file links and media types" });
  if (files.length === 0 && mediaLinks.length === 0) {
    return res.status(400).json({ message: "Add at least one image upload or Google Drive media link" });
  }
  if (files.length + mediaLinks.length > 40) return res.status(400).json({ message: "An episode can contain at most 40 media items" });
  if (type === EpisodeType.premium && (!Number.isInteger(coinCost) || coinCost < 1 || coinCost > 100_000)) {
    return res.status(400).json({ message: "Premium episodes require a valid coinCost" });
  }

  try {
    const [comic, profile] = await Promise.all([
      prisma.comic.findUnique({ where: { id: comicId }, select: { id: true, authorId: true } }),
      prisma.profile.findUnique({ where: { userId: req.auth.userId }, select: { id: true } }),
    ]);
    if (!comic) return res.status(404).json({ message: "Comic not found" });
    if (!profile) return res.status(404).json({ message: "Profile not found" });
    const elevated = req.auth.role === UserRole.admin || req.auth.role === UserRole.superadmin;
    if (!elevated && comic.authorId !== profile.id) {
      return res.status(403).json({ message: "Only the comic author can add episodes" });
    }
    if (files.some((file) => !file.mimetype.startsWith("image/"))) {
      return res.status(415).json({ message: "Only image files are supported" });
    }

    const episodeNumber =
      Number.isInteger(requestedNumber) && requestedNumber > 0
        ? requestedNumber
        : ((await prisma.episode.findFirst({ where: { comicId }, orderBy: { episodeNumber: "desc" }, select: { episodeNumber: true } }))?.episodeNumber || 0) + 1;

    const uploadedMedia = await Promise.all(
      files.map(async (file, index) => {
        const buffer = file.buffer || fs.readFileSync(file.path);
        await sharp(buffer).metadata(); // Reject invalid images before uploading.
        const extension = path.extname(file.originalname).toLowerCase() || ".jpg";
        const key = `episodes/${comicId}/${episodeNumber}/${String(index + 1).padStart(3, "0")}-${uuidv4()}${extension}`;
        await clients3.send(new PutObjectCommand(uploadParams({ ...file, buffer }, key)));
        return {
          order: index + 1,
          imageUrl: `https://pub-ba5965ac0d8a4e23b9781b3defa3c6d1.r2.dev/${process.env.CLOUD_BUCKET}/${key}`,
        };
      })
    );
    const linkedMedia = mediaLinks.map((link, index) => ({
      order: uploadedMedia.length + index + 1,
      imageUrl: toStoredDriveMediaUrl(link),
    }));

    const episode = await prisma.episode.create({
      data: {
        comicId,
        title: title.slice(0, 200),
        episodeNumber,
        type,
        coinCost: type === EpisodeType.premium ? coinCost : 0,
        contentImages: { create: [...uploadedMedia, ...linkedMedia] },
      },
      include: { contentImages: { orderBy: { order: "asc" } } },
    });
    const episodeWithMedia = {
      ...episode,
      contentImages: episode.contentImages.map(withMediaMetadata),
    };
    emitToComic(req, comicId, "episode:created", episodeWithMedia);
    emitToUser(req, req.auth.userId, "episode:created", { comicId, episode: episodeWithMedia });
    return res.status(201).json({ message: "Episode created", episode: episodeWithMedia });
  } catch (error: any) {
    if (error?.code === "P2002") return res.status(409).json({ message: "Episode number already exists" });
    if (error?.code === "P2003" || error?.code === "P2025") return res.status(404).json({ message: "Comic not found" });
    console.error("Add episode failed:", error);
    return res.status(500).json({ message: "Unable to add episode" });
  }
}

export async function getEpisode(req: Request, res: Response) {
  const episodeId = typeof req.params.episodeId === "string" ? req.params.episodeId : "";
  const comicId = typeof req.params.comicId === "string" ? req.params.comicId : "";
  const episodeNumber = Number(req.params.episodeNumber);
  if (!episodeId && (!comicId || !Number.isInteger(episodeNumber) || episodeNumber < 1)) {
    return res.status(400).json({ message: "episodeId or a valid comicId and episodeNumber are required" });
  }

  try {
    const include = {
      comic: { include: { author: { select: { id: true, username: true, displayName: true } } } },
      contentImages: { orderBy: { order: "asc" as const } },
    };
    const episode = episodeId
      ? await prisma.episode.findUnique({ where: { id: episodeId }, include })
      : await prisma.episode.findUnique({
          where: { comicId_episodeNumber: { comicId, episodeNumber } },
          include,
        });
    if (!episode) return res.status(404).json({ message: "Episode not found" });

    if (episode.type === EpisodeType.premium) {
      const elevated = req.auth && (req.auth.role === UserRole.admin || req.auth.role === UserRole.superadmin);
      const author = req.auth && episode.comic.authorId === req.auth.profileId;
      const purchased = req.auth
        ? Boolean(await prisma.coinTransaction.findFirst({
            where: { profileId: req.auth.profileId, episodeId: episode.id, transactionType: "purchase" },
            select: { id: true },
          }))
        : false;
      if (!elevated && !author && !purchased) {
        return res.status(req.auth ? 403 : 401).json({ message: "This episode must be purchased" });
      }
    }

    const updated = await prisma.episode.update({
      where: { id: episode.id },
      data: { viewCount: { increment: 1 } },
      select: { viewCount: true },
    });
    emitToComic(req, episode.comicId, "episode:view:updated", { episodeId: episode.id, viewCount: updated.viewCount });
    return res.json({
      data: {
        ...episode,
        contentImages: episode.contentImages.map(withMediaMetadata),
        viewCount: updated.viewCount,
      },
    });
  } catch (error) {
    console.error("Fetch episode failed:", error);
    return res.status(500).json({ message: "Unable to fetch episode" });
  }
}
