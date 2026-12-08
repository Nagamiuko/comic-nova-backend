import { Request, Response } from "express";
import prisma from "@/utils/prisma";
import { emitToComic, emitToUser } from "@/realtime/events";

async function setComicLike(req: Request, res: Response, liked: boolean) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  const comicId = typeof req.body?.comicId === "string" ? req.body.comicId : "";
  if (!comicId) return res.status(400).json({ message: "comicId is required" });

  try {
    const result = await prisma.$transaction(async (tx) => {
      const comic = await tx.comic.findUnique({ where: { id: comicId }, select: { id: true } });
      if (!comic) return null;

      if (liked) {
        await tx.like.upsert({
          where: { profileId_comicId: { profileId: req.auth!.profileId, comicId } },
          create: { profileId: req.auth!.profileId, comicId },
          update: {},
        });
      } else {
        await tx.like.deleteMany({ where: { profileId: req.auth!.profileId, comicId } });
      }

      const totalLikes = await tx.like.count({ where: { comicId } });
      await tx.comic.update({ where: { id: comicId }, data: { likeCount: totalLikes } });
      const userLiked = await tx.like.findUnique({
        where: { profileId_comicId: { profileId: req.auth!.profileId, comicId } },
        select: { id: true },
      });
      return { totalLikes, liked: Boolean(userLiked) };
    });
    if (!result) return res.status(404).json({ message: "Comic not found" });

    const payload = { comicId, totalLikes: result.totalLikes, liked: result.liked };
    emitToComic(req, comicId, "comic:like:updated", payload);
    emitToUser(req, req.auth.userId, "comic:like:self", payload);
    return res.json({ message: liked ? "Like saved" : "Like removed", ...payload });
  } catch (error) {
    console.error("Update comic like failed:", error);
    return res.status(500).json({ message: "Unable to update like" });
  }
}

export function likeComic(req: Request, res: Response) {
  return setComicLike(req, res, true);
}

export function unlikeComic(req: Request, res: Response) {
  return setComicLike(req, res, false);
}
