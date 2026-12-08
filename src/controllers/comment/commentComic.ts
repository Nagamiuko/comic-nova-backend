import { Request, Response } from "express";
import { UserRole } from "@prisma/client";
import prisma from "@/utils/prisma";
import { emitToComic } from "@/realtime/events";

const commentInclude = {
  profile: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
  replies: {
    orderBy: { createdAt: "asc" as const },
    include: { profile: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
  },
};

export async function getComicComments(req: Request, res: Response) {
  const comicId = typeof req.params.comicId === "string" ? req.params.comicId : "";
  const episodeId = typeof req.query.episodeId === "string" ? req.query.episodeId : undefined;
  if (!comicId) return res.status(400).json({ message: "comicId is required" });
  try {
    const takeRaw = Number(req.query.take || 50);
    const take = Number.isFinite(takeRaw) ? Math.max(1, Math.min(100, Math.trunc(takeRaw))) : 50;
    const comments = await prisma.comment.findMany({
      where: { comicId, parentId: null, ...(episodeId ? { episodeId } : {}) },
      orderBy: { createdAt: "desc" },
      take,
      include: commentInclude,
    });
    return res.json({ data: comments, pagination: { take, count: comments.length } });
  } catch (error) {
    console.error("Fetch comments failed:", error);
    return res.status(500).json({ message: "Unable to fetch comments" });
  }
}

export async function commentComic(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  const comicId =
    (typeof req.params.comicId === "string" && req.params.comicId) ||
    (typeof req.body?.comicId === "string" && req.body.comicId) ||
    (typeof req.query.comicId === "string" && req.query.comicId) ||
    "";
  const episodeId = typeof req.body?.episodeId === "string" ? req.body.episodeId : undefined;
  const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
  if (!comicId || !content) return res.status(400).json({ message: "comicId and content are required" });
  if (content.length > 2000) return res.status(400).json({ message: "Comment must be 2,000 characters or fewer" });

  try {
    const comic = await prisma.comic.findUnique({ where: { id: comicId }, select: { id: true } });
    if (!comic) return res.status(404).json({ message: "Comic not found" });
    if (episodeId) {
      const episode = await prisma.episode.findUnique({ where: { id: episodeId }, select: { comicId: true } });
      if (!episode || episode.comicId !== comicId) return res.status(404).json({ message: "Episode not found for this comic" });
    }

    const comment = await prisma.comment.create({
      data: { profileId: req.auth.profileId, comicId, episodeId, content },
      include: commentInclude,
    });
    emitToComic(req, comicId, "comment:created", comment);
    return res.status(201).json({ message: "Comment added", data: comment });
  } catch (error) {
    console.error("Create comment failed:", error);
    return res.status(500).json({ message: "Unable to create comment" });
  }
}

export async function replyComment(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  const comicId = typeof req.params.comicId === "string" ? req.params.comicId : typeof req.body?.comicId === "string" ? req.body.comicId : "";
  const parentId = typeof req.params.parentId === "string" ? req.params.parentId : typeof req.body?.parentId === "string" ? req.body.parentId : "";
  const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
  if (!comicId || !parentId || !content) return res.status(400).json({ message: "comicId, parentId, and content are required" });
  if (content.length > 2000) return res.status(400).json({ message: "Reply must be 2,000 characters or fewer" });

  try {
    const parent = await prisma.comment.findUnique({ where: { id: parentId }, select: { id: true, comicId: true, episodeId: true } });
    if (!parent || parent.comicId !== comicId) return res.status(404).json({ message: "Parent comment not found for this comic" });
    const reply = await prisma.comment.create({
      data: { profileId: req.auth.profileId, comicId, episodeId: parent.episodeId, parentId, content },
      include: { profile: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
    });
    emitToComic(req, comicId, "comment:created", reply);
    return res.status(201).json({ message: "Reply created", data: reply });
  } catch (error) {
    console.error("Create reply failed:", error);
    return res.status(500).json({ message: "Unable to create reply" });
  }
}

export async function deleteComment(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  const commentId = typeof req.params.commentId === "string" ? req.params.commentId : "";
  if (!commentId) return res.status(400).json({ message: "commentId is required" });
  try {
    const comment = await prisma.comment.findUnique({ where: { id: commentId }, select: { id: true, comicId: true, profileId: true } });
    if (!comment) return res.status(404).json({ message: "Comment not found" });
    const elevated = req.auth.role === UserRole.admin || req.auth.role === UserRole.superadmin;
    if (comment.profileId !== req.auth.profileId && !elevated) return res.status(403).json({ message: "You cannot delete this comment" });
    await prisma.comment.delete({ where: { id: commentId } });
    emitToComic(req, comment.comicId || "", "comment:deleted", { id: commentId });
    return res.json({ message: "Comment deleted" });
  } catch (error) {
    console.error("Delete comment failed:", error);
    return res.status(500).json({ message: "Unable to delete comment" });
  }
}
