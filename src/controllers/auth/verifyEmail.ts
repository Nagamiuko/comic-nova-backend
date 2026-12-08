import { Request, Response } from "express";
import prisma from "@/utils/prisma";

export async function verifyEmail(req: Request, res: Response) {
  const token = typeof req.query.token === "string" ? req.query.token : "";
  if (!token) return res.status(400).json({ message: "Verification token is required" });

  try {
    const user = await prisma.user.findFirst({
      where: { verificationToken: token },
      select: { id: true, isVerified: true },
    });
    if (!user) return res.status(400).json({ message: "Invalid or expired verification token" });
    if (user.isVerified) return res.json({ message: "Email already verified" });

    await prisma.user.update({
      where: { id: user.id },
      data: { isVerified: true, verificationToken: null },
    });
    return res.json({ message: "Email verified successfully" });
  } catch (error) {
    console.error("Email verification failed:", error);
    return res.status(500).json({ message: "Unable to verify email" });
  }
}
