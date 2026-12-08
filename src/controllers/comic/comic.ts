import { Request, Response } from "express";
import { ComicStatus, Prisma, UserRole } from "@prisma/client";
import prisma from "@/utils/prisma";
import { emitToComic, emitToUser } from "@/realtime/events";

function boundedTake(value: unknown, fallback = 24, max = 100): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(1, Math.min(max, Math.trunc(parsed))) : fallback;
}

export async function getComics(req: Request, res: Response) {
  const take = boundedTake(req.query.take);
  const cursor = typeof req.query.cursor === "string" ? req.query.cursor : undefined;
  const categoryId = typeof req.query.categoryId === "string" ? req.query.categoryId : undefined;
  const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const status = typeof req.query.status === "string" ? req.query.status : undefined;
  if (status && !Object.values(ComicStatus).includes(status as ComicStatus)) {
    return res.status(400).json({ message: "Invalid comic status" });
  }

  const where: Prisma.ComicWhereInput = {
    ...(status ? { status: status as ComicStatus } : {}),
    ...(categoryId ? { categorie: { some: { id: categoryId } } } : {}),
    ...(query
      ? { OR: [{ title: { contains: query, mode: "insensitive" } }, { description: { contains: query, mode: "insensitive" } }] }
      : {}),
  };

  try {
    const comics = await prisma.comic.findMany({
      where,
      take: take + 1,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      include: {
        categorie: { select: { id: true, cid: true, name: true, icon: true, color: true, count: true } },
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
          },
          orderBy: { episodeNumber: "desc" },
        },
        author: { select: { id: true, username: true, displayName: true, avatarUrl: true, role: true } },
        _count: { select: { likes: true, comments: true, episodes: true } },
      },
    });
    const hasMore = comics.length > take;
    const data = hasMore ? comics.slice(0, take) : comics;
    return res.status(200).json({
      message: "Comics fetched",
      data,
      pagination: { take, hasMore, nextCursor: hasMore ? data[data.length - 1]?.id : null },
    });
  } catch (error) {
    console.error("Fetch comics failed:", error);
    return res.status(500).json({ message: "Unable to fetch comics" });
  }
}

export async function updateViewComic(req: Request, res: Response) {
  const comicId = typeof req.body?.comicId === "string" ? req.body.comicId : "";
  if (!comicId) return res.status(400).json({ message: "comicId is required" });
  try {
    const comic = await prisma.comic.update({
      where: { id: comicId },
      data: { viewCount: { increment: 1 } },
      select: { id: true, viewCount: true },
    });
    const payload = { comicId: comic.id, viewCount: comic.viewCount };
    emitToComic(req, comicId, "comic:view:updated", payload);
    return res.json({ message: "View recorded", ...payload });
  } catch (error: any) {
    if (error?.code === "P2025") return res.status(404).json({ message: "Comic not found" });
    console.error("Update comic view failed:", error);
    return res.status(500).json({ message: "Unable to update comic view" });
  }
}

export async function bookmarkComic(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  const comicId = typeof req.body?.comicId === "string" ? req.body.comicId : "";
  const episodeId = typeof req.body?.lastReadEpisodeId === "string" ? req.body.lastReadEpisodeId : undefined;
  if (!comicId) return res.status(400).json({ message: "comicId is required" });
  try {
    const existing = await prisma.bookmark.findUnique({
      where: { profileId_comicId: { profileId: req.auth.profileId, comicId } },
    });
    let bookmarked: boolean;
    if (existing && episodeId === undefined) {
      await prisma.bookmark.delete({ where: { id: existing.id } });
      bookmarked = false;
    } else {
      await prisma.bookmark.upsert({
        where: { profileId_comicId: { profileId: req.auth.profileId, comicId } },
        create: { profileId: req.auth.profileId, comicId, ...(episodeId ? { lastReadEpisodeId: episodeId } : {}) },
        update: { ...(episodeId ? { lastReadEpisodeId: episodeId } : {}) },
      });
      bookmarked = true;
    }
    const payload = { comicId, profileId: req.auth.profileId, bookmarked };
    emitToUser(req, req.auth.userId, "bookmark:updated", payload);
    return res.json({ message: bookmarked ? "Bookmarked" : "Bookmark removed", ...payload });
  } catch (error: any) {
    if (error?.code === "P2003" || error?.code === "P2025") return res.status(404).json({ message: "Comic or episode not found" });
    console.error("Toggle bookmark failed:", error);
    return res.status(500).json({ message: "Unable to update bookmark" });
  }
}

export async function updateComic(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  const comicId = req.params.comicId;
  const { title, description, tags, status, categoryIds } = req.body || {};
  if (title !== undefined && (typeof title !== "string" || !title.trim())) {
    return res.status(400).json({ message: "title cannot be empty" });
  }
  if (status !== undefined && !Object.values(ComicStatus).includes(status as ComicStatus)) {
    return res.status(400).json({ message: "Invalid comic status" });
  }
  if (tags !== undefined && !Array.isArray(tags)) return res.status(400).json({ message: "tags must be an array" });
  if (categoryIds !== undefined && (!Array.isArray(categoryIds) || categoryIds.some((id: unknown) => typeof id !== "string"))) {
    return res.status(400).json({ message: "categoryIds must be an array of ids" });
  }

  try {
    const existing = await prisma.comic.findUnique({ where: { id: comicId }, select: { id: true, authorId: true } });
    if (!existing) return res.status(404).json({ message: "Comic not found" });
    const elevated = req.auth.role === UserRole.admin || req.auth.role === UserRole.superadmin;
    if (!elevated && existing.authorId !== req.auth.profileId) {
      return res.status(403).json({ message: "Only the author can edit this comic" });
    }
    const updated = await prisma.comic.update({
      where: { id: comicId },
      data: {
        ...(title !== undefined ? { title: title.trim().slice(0, 200) } : {}),
        ...(description !== undefined ? { description: description ? String(description).slice(0, 10000) : null } : {}),
        ...(tags !== undefined ? { tags: tags.map((tag: unknown) => String(tag).trim()).filter(Boolean).slice(0, 30) } : {}),
        ...(status !== undefined ? { status: status as ComicStatus } : {}),
        ...(categoryIds !== undefined ? { categorie: { set: categoryIds.map((id: string) => ({ id })) } } : {}),
      },
      include: { categorie: true, author: { select: { id: true, username: true, displayName: true } } },
    });
    emitToComic(req, comicId, "comic:updated", updated);
    return res.json({ message: "Comic updated", data: updated });
  } catch (error: any) {
    if (error?.code === "P2025") return res.status(404).json({ message: "Comic or category not found" });
    console.error("Update comic failed:", error);
    return res.status(500).json({ message: "Unable to update comic" });
  }
}
