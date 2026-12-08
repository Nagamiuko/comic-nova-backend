import { Request, Response } from "express";
import prisma from "@/utils/prisma";
import {
  generateAccessToken,
  generateRefreshToken,
  sendToken,
  verifyRefreshToken,
} from "@/utils/token";

function cookie(req: Request, name: string): string | undefined {
  const prefix = `${name}=`;
  return req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length);
}

export async function refresh(req: Request, res: Response) {
  const refreshToken =
    (typeof req.body?.refreshToken === "string" && req.body.refreshToken) ||
    cookie(req, "refreshToken");
  if (!refreshToken) {
    return res.status(401).json({ message: "Refresh token is required" });
  }

  try {
    const claims = verifyRefreshToken(refreshToken);
    if (typeof claims === "string") {
      return res.status(401).json({ message: "Invalid refresh token" });
    }
    const userId = claims.userId || claims.sub;
    if (!userId) return res.status(401).json({ message: "Invalid refresh token" });

    const stored = await prisma.refreshToken.findUnique({
      where: { token: refreshToken },
    });
    if (!stored || stored.userId !== userId || stored.expiresAt <= new Date()) {
      return res.status(401).json({ message: "Refresh token is expired or revoked" });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    if (!user?.isVerified || !user.profile) {
      return res.status(401).json({ message: "Account is unavailable" });
    }

    const nextAccessToken = generateAccessToken(user.id, user.profile.role);
    const nextRefreshToken = generateRefreshToken(user.id);
    const profile = await prisma.$transaction(async (tx) => {
      await tx.refreshToken.delete({ where: { token: refreshToken } });
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          token: nextRefreshToken,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });
      return tx.profile.update({
        where: { userId: user.id },
        data: { accessToken: nextAccessToken },
      });
    });

    return sendToken({ ...user, profile }, nextRefreshToken, 200, res);
  } catch {
    return res.status(401).json({ message: "Invalid or expired refresh token" });
  }
}

export async function logout(req: Request, res: Response) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required" });
  try {
    await prisma.$transaction([
      prisma.refreshToken.deleteMany({ where: { userId: req.auth.userId } }),
      prisma.profile.update({
        where: { userId: req.auth.userId },
        data: { accessToken: null },
      }),
    ]);
    const options = { path: "/", secure: true, sameSite: "none" as const };
    res.clearCookie("_login_info_", options);
    res.clearCookie("refreshToken", options);
    return res.json({ message: "Signed out" });
  } catch (error) {
    console.error("Logout failed:", error);
    return res.status(500).json({ message: "Unable to sign out" });
  }
}
