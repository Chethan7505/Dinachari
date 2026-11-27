import type { PrismaClient } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { withSessionTokenDb } from "../db.js";
import { sha256Base64Url } from "../lib/crypto.js";
import { AppError } from "../lib/errors.js";

export const SESSION_COOKIE_NAME = "dinachari_session";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

declare global {
  namespace Express {
    interface Request {
      auth?: {
        user: AuthenticatedUser;
        sessionTokenHash: string;
      };
    }
  }
}

export function createRequireAuth(db: PrismaClient) {
  return async function requireAuth(
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
      if (typeof rawToken !== "string" || rawToken.length === 0) {
        next(new AppError(401, "UNAUTHORIZED", "Authentication required"));
        return;
      }

      const tokenHash = sha256Base64Url(rawToken);
      const session = await withSessionTokenDb(
        tokenHash,
        (tx) =>
          tx.session.findUnique({
            where: { tokenHash },
            include: { user: true },
          }),
        db
      );

      if (!session || session.expiresAt.getTime() <= Date.now()) {
        next(new AppError(401, "SESSION_EXPIRED", "Session is invalid or expired"));
        return;
      }

      req.auth = {
        user: {
          id: session.user.id,
          email: session.user.email,
          name: session.user.name,
          avatarUrl: session.user.avatarUrl,
        },
        sessionTokenHash: tokenHash,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}
