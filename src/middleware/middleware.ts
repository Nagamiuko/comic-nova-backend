import { NextFunction, Request, Response } from "express";
import { UserRole } from "@prisma/client";
import path from "path";
import prisma from "@/utils/prisma";
import { verifyAccessToken } from "@/utils/token";

const accessDeniedPath = path.join(
  __dirname,
  "..",
  "..",
  "public",
  "access-denied.html"
);

function bearerToken(req: Request): string | undefined {
  const authorization = req.header("Authorization");
  if (!authorization) return undefined;
  const [scheme, token] = authorization.trim().split(/\s+/, 2);
  return scheme?.toLowerCase() === "bearer" && token ? token : undefined;
}

export const AuthenticationMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const token = bearerToken(req);
  if (!token) {
    res.status(401).json({ message: "Authentication required" });
    return;
  }

  try {
    const claims = verifyAccessToken(token) as {
      userId?: string;
      sub?: string;
      id?: string;
    };
    const userId = claims.userId || claims.sub || claims.id;
    if (!userId) {
      res.status(401).json({ message: "Invalid access token" });
      return;
    }

    const profile = await prisma.profile.findFirst({
      where: { accessToken: token, userId },
      select: {
        id: true,
        userId: true,
        username: true,
        role: true,
        user: { select: { isVerified: true } },
      },
    });

    if (!profile) {
      res.status(401).json({ message: "Access token is expired or revoked" });
      return;
    }
    if (!profile.user.isVerified) {
      res.status(403).json({ message: "Please verify your email" });
      return;
    }

    req.auth = {
      userId: profile.userId,
      profileId: profile.id,
      username: profile.username,
      role: profile.role,
    };
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired access token" });
  }
};

export const requireRole = (...roles: UserRole[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ message: "Authentication required" });
      return;
    }
    if (!roles.includes(req.auth.role)) {
      res.status(403).json({ message: "Insufficient permissions" });
      return;
    }
    next();
  };
};

export const OptionalAuthenticationMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (!bearerToken(req)) {
    next();
    return;
  }
  void AuthenticationMiddleware(req, res, next);
};

// Kept for legacy integrations; public read endpoints no longer depend on a browser-visible API key.
export const SecretKeyAuthentication = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const secret = req.header("x-api-key");
  if (!process.env.API_KEY || secret !== process.env.API_KEY) {
    res.status(401).json({ message: "Invalid API key" });
    return;
  }
  next();
};

export const accessDeniedFile = accessDeniedPath;
