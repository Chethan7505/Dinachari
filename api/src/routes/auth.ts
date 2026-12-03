import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { withUserDb } from "../db.js";
import type { AppEnv } from "../env.js";
import {
  generateRandomToken,
  sha256Base64Url,
  signCookiePayload,
  timingSafeEqualStrings,
  verifyCookiePayload,
} from "../lib/crypto.js";
import { AppError } from "../lib/errors.js";
import type { OidcProvider } from "../lib/oidc.js";
import { createRequireAuth, SESSION_COOKIE_NAME } from "../middleware/auth.js";
import { CSRF_COOKIE_NAME, createCsrfMiddleware, issueCsrfCookie } from "../middleware/csrf.js";

const OAUTH_TX_COOKIE_NAME = "dinachari_oauth_tx";
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const OAUTH_TX_TTL_MS = 10 * 60 * 1000;

interface OAuthTxPayload {
  state: string;
  nonce: string;
  codeVerifier: string;
  exp: number;
}

const callbackQuerySchema = z.object({
  code: z.string().min(1).optional(),
  state: z.string().min(1).optional(),
  error: z.string().min(1).optional(),
});

export function createAuthRouter(deps: {
  env: AppEnv;
  db: PrismaClient;
  oidc: OidcProvider;
}): Router {
  const { env, db, oidc } = deps;
  const router = Router();
  const isProd = env.NODE_ENV === "production";
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  function resolveAppBaseUrl(req: import("express").Request): string {
    if (env.NODE_ENV === "test") return env.APP_URL;
    const host = req.get("x-forwarded-host") || req.get("host");
    if (!host) return env.APP_URL;
    const proto = req.get("x-forwarded-proto") || req.protocol || "http";
    return `${proto}://${host}`;
  }

  function isHttpsRequest(req: import("express").Request): boolean {
    return req.secure || req.get("x-forwarded-proto") === "https";
  }

  const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: {
        code: "RATE_LIMITED",
        message: "Too many authentication requests, please try again shortly.",
      },
    },
  });

  router.use(authRateLimiter);

  router.get("/google", (req, res) => {
    const state = generateRandomToken(24);
    const nonce = generateRandomToken(24);
    const codeVerifier = generateRandomToken(32);
    const codeChallenge = sha256Base64Url(codeVerifier);
    const baseUrl = resolveAppBaseUrl(req);
    const redirectUri = `${baseUrl}/api/auth/google/callback`;
    const isHttps = isHttpsRequest(req);

    const txPayload: OAuthTxPayload = {
      state,
      nonce,
      codeVerifier,
      exp: Date.now() + OAUTH_TX_TTL_MS,
    };

    res.cookie(OAUTH_TX_COOKIE_NAME, signCookiePayload(txPayload, env.SESSION_SECRET), {
      httpOnly: true,
      secure: isProd || isHttps,
      sameSite: isHttps ? "none" : "lax",
      path: "/api/auth/google",
      maxAge: OAUTH_TX_TTL_MS,
    });

    const authUrl = oidc.buildAuthUrl({
      clientId: env.GOOGLE_CLIENT_ID,
      redirectUri,
      state,
      nonce,
      codeChallenge,
    });

    res.redirect(302, authUrl);
  });

  router.get("/google/callback", async (req, res, next) => {
    try {
      const baseUrl = resolveAppBaseUrl(req);
      const redirectUri = `${baseUrl}/api/auth/google/callback`;
      const isHttps = isHttpsRequest(req);

      const parsedQuery = callbackQuerySchema.safeParse(req.query);
      if (!parsedQuery.success) {
        throw new AppError(400, "INVALID_CALLBACK_PARAMS", "Invalid OAuth callback parameters");
      }

      const { code, state, error } = parsedQuery.data;

      if (error) {
        res.clearCookie(OAUTH_TX_COOKIE_NAME, { path: "/api/auth/google" });
        res.redirect(302, `${baseUrl}/?error=${encodeURIComponent(error)}`);
        return;
      }

      const rawTxCookie = req.cookies?.[OAUTH_TX_COOKIE_NAME];
      res.clearCookie(OAUTH_TX_COOKIE_NAME, { path: "/api/auth/google" });

      if (typeof rawTxCookie !== "string") {
        throw new AppError(400, "INVALID_STATE", "Missing OAuth transaction state");
      }

      const txPayload = verifyCookiePayload<OAuthTxPayload>(rawTxCookie, env.SESSION_SECRET);
      if (!txPayload || txPayload.exp < Date.now()) {
        throw new AppError(400, "INVALID_STATE", "OAuth transaction expired or tampered");
      }

      if (!state || !timingSafeEqualStrings(state, txPayload.state)) {
        throw new AppError(400, "INVALID_STATE", "Invalid OAuth state");
      }

      if (!code) {
        throw new AppError(400, "MISSING_CODE", "Missing authorization code");
      }

      const claims = await oidc.exchangeCodeAndVerifyIdToken({
        code,
        codeVerifier: txPayload.codeVerifier,
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        redirectUri,
        expectedNonce: txPayload.nonce,
      });

      const user = await db.user.upsert({
        where: { googleSub: claims.sub },
        update: {
          email: claims.email,
          name: claims.name,
          avatarUrl: claims.picture ?? null,
        },
        create: {
          googleSub: claims.sub,
          email: claims.email,
          name: claims.name,
          avatarUrl: claims.picture ?? null,
        },
      });

      const rawSessionToken = generateRandomToken(32);
      const tokenHash = sha256Base64Url(rawSessionToken);
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

      await withUserDb(
        user.id,
        async (tx) => {
          await tx.userProfile.upsert({
            where: { userId: user.id },
            update: {},
            create: {
              userId: user.id,
              timezone: "Asia/Kolkata",
              country: "IN",
            },
          });

          await tx.session.create({
            data: {
              userId: user.id,
              tokenHash,
              expiresAt,
            },
          });
        },
        db
      );

      res.cookie(SESSION_COOKIE_NAME, rawSessionToken, {
        httpOnly: true,
        secure: isProd || isHttps,
        sameSite: isHttps ? "none" : "lax",
        path: "/",
        maxAge: SESSION_TTL_MS,
      });
      issueCsrfCookie(res, isProd, isHttps);

      res.redirect(302, `${baseUrl}/app`);
    } catch (err) {
      next(err);
    }
  });

  router.get("/me", requireAuth, async (req, res, next) => {
    try {
      const auth = req.auth!;
      const profile = await withUserDb(
        auth.user.id,
        (tx) =>
          tx.userProfile.findUnique({
            where: { userId: auth.user.id },
            select: {
              userId: true,
              dateOfBirth: true,
              timezone: true,
              country: true,
              onboardingCompletedAt: true,
            },
          }),
        db
      );

      if (!req.cookies?.[CSRF_COOKIE_NAME]) {
        issueCsrfCookie(res, isProd, isHttpsRequest(req));
      }

      res.json({
        user: auth.user,
        profile,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/logout", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const auth = req.auth!;
      await withUserDb(
        auth.user.id,
        (tx) =>
          tx.session.deleteMany({
            where: {
              tokenHash: auth.sessionTokenHash,
              userId: auth.user.id,
            },
          }),
        db
      );

      res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
