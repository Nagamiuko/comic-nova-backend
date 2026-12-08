import { Response } from "express";
import jwt from "jsonwebtoken";

export function generateAccessToken(userId: string, role?: string): string {
  return jwt.sign(
    { sub: userId, userId, id: userId, ...(role ? { role } : {}) },
    process.env.JWT_SECRET!,
    { expiresIn: "7d" }
  );
}

export function generateRefreshToken(userId: string): string {
  return jwt.sign({ sub: userId, userId }, process.env.JWT_REFRESH_SECRET!, {
    expiresIn: "30d",
  });
}

export function verifyAccessToken(token: string): jwt.JwtPayload | string {
  return jwt.verify(token, process.env.JWT_SECRET!);
}

export function verifyRefreshToken(token: string): jwt.JwtPayload | string {
  return jwt.verify(token, process.env.JWT_REFRESH_SECRET!);
}

export function sendToken(
  user: { id: string; email: string; profile: unknown },
  refreshToken: string,
  statusCode: number,
  res: Response
) {
  const profile = user.profile as
    | ({ accessToken?: string; role?: string } & Record<string, unknown>)
    | null;
  const accessToken = profile?.accessToken;
  if (!accessToken) {
    throw new Error("Cannot issue a session without a persisted access token");
  }

  const cookieOptions = {
    httpOnly: true,
    secure: true,
    sameSite: "none" as const,
    path: "/",
  };
  res.cookie("_login_info_", accessToken, {
    ...cookieOptions,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  res.cookie("refreshToken", refreshToken, {
    ...cookieOptions,
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });

  const safeProfile = profile ? { ...profile } : null;
  if (safeProfile) delete safeProfile.accessToken;

  return res.status(statusCode).json({
    success: true,
    token: accessToken,
    accessToken,
    user: {
      id: user.id,
      email: user.email,
      profile: safeProfile,
    },
  });
}
