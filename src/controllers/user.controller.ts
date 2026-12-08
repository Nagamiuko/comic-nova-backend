import { Request, Response } from "express";
import { Prisma, UserRole } from "@prisma/client";
import prisma from "@/utils/prisma";
import { emitToUser } from "@/realtime/events";

const publicProfile = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  bio: true,
  role: true,
  coins: true,
  createdAt: true,
} satisfies Prisma.ProfileSelect;

export async function getUsers(req: Request, res: Response) {
  try {
    const requestedTake = Number(req.query.take || 50);
    const take = Number.isFinite(requestedTake)
      ? Math.max(1, Math.min(100, Math.trunc(requestedTake)))
      : 50;
    const users = await prisma.user.findMany({
      take,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        email: true,
        isVerified: true,
        createdAt: true,
        profile: { select: publicProfile },
      },
    });
    return res.json({ data: users, pagination: { take, count: users.length } });
  } catch (error) {
    console.error("Get users failed:", error);
    return res.status(500).json({ message: "Unable to fetch users" });
  }
}

export async function getUser(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.auth.userId },
      select: {
        id: true,
        email: true,
        isVerified: true,
        createdAt: true,
        profile: {
          select: {
            ...publicProfile,
            likes: { select: { comicId: true } },
            transactions: {
              orderBy: { createdAt: "desc" },
              take: 20,
            },
            _count: { select: { followers: true, following: true, bookmarks: true } },
          },
        },
      },
    });
    if (!user) return res.status(404).json({ message: "User not found" });
    return res.json({ message: "User fetched", data: user });
  } catch (error) {
    console.error("Get current user failed:", error);
    return res.status(500).json({ message: "Unable to fetch user" });
  }
}

export async function getWriters(req: Request, res: Response) {
  const username = typeof req.query.username === "string" ? req.query.username : "";
  if (!username) return res.status(400).json({ message: "username is required" });
  try {
    const profile = await prisma.profile.findUnique({
      where: { username },
      select: {
        ...publicProfile,
        likes: { select: { id: true, comicId: true } },
        followers: {
          select: {
            id: true,
            followerId: true,
            follower: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
          },
        },
        following: {
          select: {
            id: true,
            followingId: true,
            following: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
          },
        },
        comics: {
          orderBy: { updatedAt: "desc" },
          include: {
            categorie: true,
            episodes: {
              orderBy: { episodeNumber: "asc" },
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
            },
          },
        },
        _count: { select: { followers: true, following: true, comics: true } },
      },
    });
    if (!profile) return res.status(404).json({ message: "Writer not found" });
    return res.json({ message: "Writer fetched", data: profile });
  } catch (error) {
    console.error("Get writer failed:", error);
    return res.status(500).json({ message: "Unable to fetch writer" });
  }
}

export async function updateProfile(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  const { username, displayName, avatarUrl, bio } = req.body || {};
  if (username !== undefined && !/^[a-zA-Z0-9_-]{3,24}$/.test(username)) {
    return res.status(400).json({ message: "Username must be 3–24 letters, numbers, _ or -" });
  }
  try {
    const profile = await prisma.profile.update({
      where: { userId: req.auth.userId },
      data: {
        ...(username !== undefined ? { username: String(username).trim() } : {}),
        ...(displayName !== undefined ? { displayName: displayName ? String(displayName).trim().slice(0, 80) : null } : {}),
        ...(avatarUrl !== undefined ? { avatarUrl: avatarUrl ? String(avatarUrl).trim().slice(0, 500) : null } : {}),
        ...(bio !== undefined ? { bio: bio ? String(bio).trim().slice(0, 1000) : null } : {}),
      },
      select: publicProfile,
    });
    emitToUser(req, req.auth.userId, "profile:updated", profile);
    return res.json({ message: "Profile updated", data: profile });
  } catch (error: any) {
    if (error?.code === "P2002") return res.status(409).json({ message: "Username is already in use" });
    console.error("Update profile failed:", error);
    return res.status(500).json({ message: "Unable to update profile" });
  }
}

export async function followUser(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  const targetProfileId = typeof req.body?.followingId === "string" ? req.body.followingId : "";
  if (!targetProfileId) return res.status(400).json({ message: "followingId is required" });
  if (targetProfileId === req.auth.profileId) return res.status(400).json({ message: "You cannot follow yourself" });

  try {
    const target = await prisma.profile.findUnique({
      where: { id: targetProfileId },
      select: { id: true, userId: true, username: true },
    });
    if (!target) return res.status(404).json({ message: "User not found" });
    const follow = await prisma.follower.upsert({
      where: {
        followerId_followingId: {
          followerId: req.auth.profileId,
          followingId: target.id,
        },
      },
      create: { followerId: req.auth.profileId, followingId: target.id },
      update: {},
    });
    emitToUser(req, target.userId, "user:followed", {
      follower: { id: req.auth.profileId, username: req.auth.username },
    });
    return res.status(201).json({ message: "Following", data: follow });
  } catch (error) {
    console.error("Follow user failed:", error);
    return res.status(500).json({ message: "Unable to follow user" });
  }
}

export async function unfollowUser(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  const targetProfileId = typeof req.body?.followingId === "string" ? req.body.followingId : "";
  if (!targetProfileId) return res.status(400).json({ message: "followingId is required" });
  try {
    await prisma.follower.deleteMany({
      where: { followerId: req.auth.profileId, followingId: targetProfileId },
    });
    return res.json({ message: "Unfollowed" });
  } catch (error) {
    console.error("Unfollow user failed:", error);
    return res.status(500).json({ message: "Unable to unfollow user" });
  }
}

export async function getFollowing(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  try {
    const data = await prisma.follower.findMany({
      where: { followerId: req.auth.profileId },
      orderBy: { createdAt: "desc" },
      include: { following: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
    });
    return res.json({ data });
  } catch (error) {
    console.error("Get following failed:", error);
    return res.status(500).json({ message: "Unable to fetch following list" });
  }
}

export async function getFollowers(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  try {
    const data = await prisma.follower.findMany({
      where: { followingId: req.auth.profileId },
      orderBy: { createdAt: "desc" },
      include: { follower: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
    });
    return res.json({ data });
  } catch (error) {
    console.error("Get followers failed:", error);
    return res.status(500).json({ message: "Unable to fetch followers" });
  }
}

export async function getBookmarks(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  try {
    const data = await prisma.bookmark.findMany({
      where: { profileId: req.auth.profileId },
      orderBy: { updatedAt: "desc" },
      include: {
        comic: { include: { author: { select: { id: true, username: true, displayName: true, avatarUrl: true } } } },
        lastReadEpisode: { select: { id: true, title: true, episodeNumber: true } },
      },
    });
    return res.json({ data });
  } catch (error) {
    console.error("Get bookmarks failed:", error);
    return res.status(500).json({ message: "Unable to fetch bookmarks" });
  }
}

export async function getCoinTransactions(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  try {
    const data = await prisma.coinTransaction.findMany({
      where: { profileId: req.auth.profileId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        episode: { select: { id: true, title: true, episodeNumber: true, comicId: true } },
      },
    });
    return res.json({ data });
  } catch (error) {
    console.error("Get transactions failed:", error);
    return res.status(500).json({ message: "Unable to fetch transactions" });
  }
}

export async function grantCoins(req: Request, res: Response) {
  if (!req.auth || (req.auth.role !== UserRole.admin && req.auth.role !== UserRole.superadmin)) {
    return res.status(403).json({ message: "Insufficient permissions" });
  }
  const targetUserId = typeof req.body?.userId === "string" ? req.body.userId : "";
  const amount = Number(req.body?.amount);
  if (!targetUserId || !Number.isInteger(amount) || amount <= 0 || amount > 1_000_000) {
    return res.status(400).json({ message: "A valid userId and positive coin amount are required" });
  }
  try {
    const updated = await prisma.$transaction(async (tx) => {
      const profile = await tx.profile.update({
        where: { userId: targetUserId },
        data: { coins: { increment: amount } },
        select: { id: true, userId: true, coins: true },
      });
      const transaction = await tx.coinTransaction.create({
        data: {
          profileId: profile.id,
          amount,
          transactionType: "admin_grant",
          description: `Granted by ${req.auth!.username}`,
        },
      });
      return { profile, transaction };
    });
    emitToUser(req, targetUserId, "wallet:updated", { balance: updated.profile.coins, transaction: updated.transaction });
    return res.json({ message: "Coins granted", balance: updated.profile.coins });
  } catch (error) {
    console.error("Grant coins failed:", error);
    return res.status(404).json({ message: "Unable to grant coins to this user" });
  }
}
