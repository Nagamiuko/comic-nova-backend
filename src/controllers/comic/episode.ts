import { Request, Response } from "express";
import { EpisodeType, UserRole } from "@prisma/client";
import prisma from "@/utils/prisma";
import { emitToUser } from "@/realtime/events";

export async function purchaseEpisode(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  const episodeId = typeof req.params.episodeId === "string" ? req.params.episodeId : "";
  if (!episodeId) return res.status(400).json({ message: "episodeId is required" });

  try {
    const purchase = await prisma.$transaction(async (tx) => {
      const [episode, profile] = await Promise.all([
        tx.episode.findUnique({ where: { id: episodeId }, select: { id: true, comicId: true, type: true, coinCost: true, comic: { select: { authorId: true } } } }),
        tx.profile.findUnique({ where: { userId: req.auth!.userId }, select: { id: true, coins: true } }),
      ]);
      if (!episode) return { kind: "missing" as const };
      if (!profile) return { kind: "profile-missing" as const };
      if (episode.type === EpisodeType.free) return { kind: "free" as const, balance: profile.coins };

      const already = await tx.coinTransaction.findUnique({
        where: {
          profileId_episodeId_transactionType: {
            profileId: profile.id,
            episodeId,
            transactionType: "purchase",
          },
        },
        select: { id: true },
      });
      if (already) return { kind: "already" as const, balance: profile.coins, comicId: episode.comicId };

      const privileged = req.auth!.role === UserRole.admin || req.auth!.role === UserRole.superadmin;
      const isAuthor = episode.comic.authorId === profile.id;
      if (privileged || isAuthor) {
        return { kind: "unlocked" as const, balance: profile.coins, comicId: episode.comicId };
      }

      const debit = await tx.profile.updateMany({
        where: { id: profile.id, coins: { gte: episode.coinCost } },
        data: { coins: { decrement: episode.coinCost } },
      });
      if (!debit.count) return { kind: "insufficient" as const, balance: profile.coins, cost: episode.coinCost };

      const balance = profile.coins - episode.coinCost;
      const transaction = await tx.coinTransaction.create({
        data: {
          profileId: profile.id,
          episodeId,
          amount: -episode.coinCost,
          transactionType: "purchase",
          description: `Unlocked episode ${episodeId}`,
        },
      });
      return { kind: "purchased" as const, balance, comicId: episode.comicId, transaction };
    });

    if (purchase.kind === "missing") return res.status(404).json({ message: "Episode not found" });
    if (purchase.kind === "profile-missing") return res.status(404).json({ message: "Profile not found" });
    if (purchase.kind === "free") return res.status(400).json({ message: "Free episodes do not need to be purchased", balance: purchase.balance });
    if (purchase.kind === "insufficient") return res.status(402).json({ message: "Insufficient coins", balance: purchase.balance, cost: purchase.cost });

    const balance = purchase.balance;
    emitToUser(req, req.auth.userId, "wallet:updated", { balance });
    emitToUser(req, req.auth.userId, "episode:purchased", { episodeId, comicId: purchase.comicId });
    return res.json({ message: purchase.kind === "already" ? "Episode already purchased" : "Episode unlocked", alreadyPurchased: purchase.kind === "already", balance });
  } catch (error: any) {
    // The composite unique index prevents two racing requests from charging twice.
    if (error?.code === "P2002") {
      const profile = await prisma.profile.findUnique({ where: { userId: req.auth.userId }, select: { coins: true } });
      return res.json({ message: "Episode already purchased", alreadyPurchased: true, balance: profile?.coins ?? 0 });
    }
    console.error("Purchase episode failed:", error);
    return res.status(500).json({ message: "Unable to purchase episode" });
  }
}
