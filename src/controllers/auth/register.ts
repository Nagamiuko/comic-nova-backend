import { Request, Response } from "express";
import bcrypt from "bcrypt";
import { UserRole } from "@prisma/client";
import { v4 as uuidv4 } from "uuid";
import prisma from "@/utils/prisma";
import { sendEmailVerification } from "@/services/emailService";
import { generateAccessToken } from "@/utils/token";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const usernamePattern = /^[a-zA-Z0-9_-]{3,24}$/;

export async function register(req: Request, res: Response) {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";

  if (!emailPattern.test(email) || !usernamePattern.test(username) || password.length < 6) {
    return res.status(400).json({
      message: "Enter a valid email, a 3–24 character username, and a password of at least 6 characters",
    });
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 12);
    const verificationToken = uuidv4();
    const created = await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        verificationToken,
        profile: {
          create: {
            username,
            role: UserRole.user,
          },
        },
      },
      include: { profile: true },
    });

    const accessToken = generateAccessToken(created.id, created.profile?.role);
    const profile = await prisma.profile.update({
      where: { userId: created.id },
      data: { accessToken },
    });

    let verificationEmailSent = true;
    try {
      await sendEmailVerification(email, verificationToken);
    } catch (mailError) {
      verificationEmailSent = false;
      console.error("Verification email delivery failed:", mailError);
    }

    return res.status(201).json({
      message: verificationEmailSent
        ? "Registered successfully. Check your email to verify your account."
        : "Account created, but verification email could not be sent. Request a new verification email.",
      verificationEmailSent,
      user: {
        id: created.id,
        email: created.email,
        profile: { id: profile.id, username: profile.username },
      },
    });
  } catch (error: any) {
    if (error?.code === "P2002") {
      return res.status(409).json({ message: "Email or username is already in use" });
    }
    console.error("Registration failed:", error);
    return res.status(500).json({ message: "Unable to create account" });
  }
}

export async function resendVerification(req: Request, res: Response) {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!emailPattern.test(email)) {
    return res.status(400).json({ message: "A valid email is required" });
  }

  try {
    const user = await prisma.user.findUnique({ where: { email } });
    // Use the same response for unknown and verified accounts to avoid account enumeration.
    if (!user || user.isVerified) {
      return res.json({ message: "If the account needs verification, an email will be sent" });
    }

    const verificationToken = uuidv4();
    await prisma.user.update({
      where: { id: user.id },
      data: { verificationToken },
    });
    await sendEmailVerification(email, verificationToken);
    return res.json({ message: "Verification email sent" });
  } catch (error) {
    console.error("Resend verification failed:", error);
    return res.status(503).json({ message: "Unable to send verification email" });
  }
}
