import type { NextFunction, Request, Response } from "express";
import type { AppEnv } from "../env.js";
import { generateRandomToken, timingSafeEqualStrings } from "../lib/crypto.js";
import { AppError } from "../lib/errors.js";

export const CSRF_COOKIE_NAME = "dinachari_csrf";
export const CSRF_HEADER_NAME = "x-csrf-token";

export function issueCsrfCookie(res: Response, isProd: boolean, isHttps = false): string {
  const token = generateRandomToken(24);
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    secure: isProd || isHttps,
    sameSite: isHttps ? "none" : "lax",
    path: "/",
    maxAge: 14 * 24 * 60 * 60 * 1000,
  });
  return token;
}

export function createCsrfMiddleware(env: AppEnv) {
  const expectedOrigin = new URL(env.APP_URL).origin;

  return function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
    const method = req.method.toUpperCase();
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
      next();
      return;
    }

    const origin = req.get("origin");
    if (origin) {
      let originMatchesHost = false;
      try {
        const originHost = new URL(origin).host;
        const reqHost = req.get("x-forwarded-host") || req.get("host");
        if (reqHost && originHost === reqHost) {
          originMatchesHost = true;
        }
      } catch {
        // Invalid origin URL
      }
      if (origin !== expectedOrigin && !originMatchesHost) {
        next(new AppError(403, "CSRF_ORIGIN_MISMATCH", "Invalid request origin"));
        return;
      }
    }

    const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
    const headerToken = req.get(CSRF_HEADER_NAME);

    if (
      typeof cookieToken !== "string" ||
      typeof headerToken !== "string" ||
      cookieToken.length === 0 ||
      !timingSafeEqualStrings(cookieToken, headerToken)
    ) {
      next(new AppError(403, "CSRF_INVALID", "Missing or invalid CSRF token"));
      return;
    }

    next();
  };
}
