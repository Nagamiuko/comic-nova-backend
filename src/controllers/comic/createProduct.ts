import { Request, Response } from "express";
import { ComicStatus, UserRole } from "@prisma/client";
import fs from "fs";
import sharp from "sharp";
import { v4 as uuidv4 } from "uuid";
import path from "path";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import prisma from "@/utils/prisma";
import { clients3, uploadParams } from "@/utils/cloudr2";
import { emitGlobal } from "@/realtime/events";
import { getGoogleDriveFileId } from "@/utils/googleDrive";

type FolderKey = "1080x1920" | "1080x1080" | "others";

function parseTags(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).map((tag) => tag.trim()).filter(Boolean).slice(0, 30);
  if (typeof value !== "string" || !value.trim()) return [];
  const parsed = JSON.parse(value);
  if (!Array.isArray(parsed)) throw new Error("tags must be an array");
  return parsed.map(String).map((tag) => tag.trim()).filter(Boolean).slice(0, 30);
}

export async function createComic(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  if (req.auth.role !== UserRole.creator && req.auth.role !== UserRole.admin && req.auth.role !== UserRole.superadmin) {
    return res.status(403).json({ message: "A creator account is required" });
  }

  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const description = typeof req.body?.description === "string" ? req.body.description.trim() : undefined;
  const categoryId = typeof req.body?.categoryId === "string" ? req.body.categoryId : undefined;
  const status = req.body?.status || ComicStatus.ongoing;
  const coverUrl = typeof req.body?.coverUrl === "string" ? req.body.coverUrl.trim() : "";
  const files = (req.files || []) as Express.Multer.File[];
  if (!title) return res.status(400).json({ message: "Title is required" });
  if (title.length > 200) return res.status(400).json({ message: "Title is too long" });
  if (coverUrl && !getGoogleDriveFileId(coverUrl)) {
    return res.status(400).json({ message: "coverUrl must be a valid Google Drive file link" });
  }
  if (files.length === 0 && !coverUrl) {
    return res.status(400).json({ message: "A cover image file or Google Drive link is required" });
  }
  if (!Object.values(ComicStatus).includes(status as ComicStatus)) {
    return res.status(400).json({ message: "Invalid comic status" });
  }

  let tags: string[];
  try {
    tags = parseTags(req.body?.tags);
  } catch {
    return res.status(400).json({ message: "tags must be a JSON array or array of strings" });
  }

  try {
    const result: Record<FolderKey, string[]> = {
      "1080x1920": [],
      "1080x1080": [],
      others: [],
    };

    for (const file of files) {
      if (!file.mimetype.startsWith("image/")) {
        return res.status(415).json({ message: "Only image cover files are supported" });
      }
    }

    const uploaded = await Promise.all(
      files.map(async (file) => {
        const buffer = file.buffer || fs.readFileSync(file.path);
        const metadata = await sharp(buffer).metadata();
        const folder: FolderKey =
          metadata.width === 1080 && metadata.height === 1920
            ? "1080x1920"
            : metadata.width === 1080 && metadata.height === 1080
              ? "1080x1080"
              : "others";
        const extension = path.extname(file.originalname).toLowerCase() || ".jpg";
        const key = `comics/${folder}/${uuidv4()}${extension}`;
        const command = uploadParams({ ...file, buffer }, key);
        await clients3.send(new PutObjectCommand(command));
        return {
          folder,
          url: `https://pub-ba5965ac0d8a4e23b9781b3defa3c6d1.r2.dev/${process.env.CLOUD_BUCKET}/${key}`,
        };
      })
    );
    for (const item of uploaded) result[item.folder].push(item.url);

    const profile = await prisma.profile.findUnique({ where: { userId: req.auth.userId }, select: { id: true } });
    if (!profile) return res.status(404).json({ message: "Profile not found" });

    const comic = await prisma.$transaction(async (tx) => {
      const created = await tx.comic.create({
        data: {
          title,
          description: description?.slice(0, 10000) || null,
          coverUrl1: coverUrl ? [coverUrl] : result["1080x1080"].length ? result["1080x1080"] : result.others,
          coverUrl2: coverUrl ? [coverUrl] : result["1080x1920"].length ? result["1080x1920"] : result.others,
          tags,
          status: status as ComicStatus,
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

    emitGlobal(req, "comic:created", comic);
    return res.status(201).json({ message: "Comic created", data: comic });
  } catch (error: any) {
    if (error?.code === "P2003" || error?.code === "P2025") {
      return res.status(404).json({ message: "Category not found" });
    }
    console.error("Create comic failed:", error);
    return res.status(500).json({ message: "Unable to create comic" });
  }
}
