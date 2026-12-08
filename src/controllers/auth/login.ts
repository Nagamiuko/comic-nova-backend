import { Request, Response } from "express";
import bcrypt from "bcrypt";
import prisma from "@/utils/prisma";
import {
  generateAccessToken,
  generateRefreshToken,
  sendToken,
} from "@/utils/token";

export async function login(req: Request, res: Response) {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { email },
      include: { profile: true },
    });

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: "Invalid email or password" });
    }
    if (!user.isVerified) {
      return res.status(403).json({ message: "Please verify your email" });
    }
    if (!user.profile) {
      return res.status(409).json({ message: "Account profile is incomplete" });
    }

    const accessToken = generateAccessToken(user.id, user.profile.role);
    const refreshToken = generateRefreshToken(user.id);
    const profile = await prisma.$transaction(async (tx) => {
      await tx.refreshToken.deleteMany({ where: { userId: user.id } });
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          token: refreshToken,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });
      return tx.profile.update({
        where: { userId: user.id },
        data: { accessToken },
      });
    });

    return sendToken({ ...user, profile }, refreshToken, 200, res);
  } catch (error) {
    console.error("Login failed:", error);
    return res.status(500).json({ message: "Unable to sign in" });
  }
}
