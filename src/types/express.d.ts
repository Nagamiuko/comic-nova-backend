import type { UserRole } from "@prisma/client";

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: string;
        profileId: string;
        role: UserRole;
        username: string;
      };
    }
  }
}

export {};
