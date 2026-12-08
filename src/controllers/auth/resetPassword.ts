import { Request, Response } from "express";
import bcrypt from "bcrypt";
import { v4 as uuidv4 } from "uuid";
import prisma from "@/utils/prisma";
import { sendPasswordReset } from "@/services/emailService";

export async function requestReset(req: Request, res: Response) {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!email) return res.status(400).json({ message: "Email is required" });

  const generic = { message: "If an account exists for that email, a reset link will be sent" };
  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(202).json(generic);

    const token = uuidv4();
    await prisma.user.update({
      where: { id: user.id },
      data: {
        resetToken: token,
        resetTokenExpiry: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    await sendPasswordReset(email, token);
    return res.status(202).json(generic);
  } catch (error) {
    console.error("Password reset request failed:", error);
    return res.status(503).json({ message: "Unable to process password reset right now" });
  }
}

export async function resetPassword(req: Request, res: Response) {
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
  if (!token || newPassword.length < 6) {
    return res.status(400).json({ message: "A valid token and password of at least 6 characters are required" });
  }

  try {
    const user = await prisma.user.findFirst({
      where: { resetToken: token, resetTokenExpiry: { gt: new Date() } },
      select: { id: true },
    });
    if (!user) return res.status(400).json({ message: "Invalid or expired reset token" });

    const password = await bcrypt.hash(newPassword, 12);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { password, resetToken: null, resetTokenExpiry: null },
      }),
      prisma.refreshToken.deleteMany({ where: { userId: user.id } }),
      prisma.profile.update({
        where: { userId: user.id },
        data: { accessToken: null },
      }),
    ]);
    return res.json({ message: "Password updated successfully" });
  } catch (error) {
    console.error("Password reset failed:", error);
    return res.status(500).json({ message: "Unable to reset password" });
  }
}
