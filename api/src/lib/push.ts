/**
 * Server-side Web Push delivery wrapper using `web-push` (BSD-3-Clause, free).
 * Never logs or exposes subscription keys/endpoints or VAPID private keys.
 */

import type { AppEnv } from "../env.js";

type WebPushModule = typeof import("web-push");
const loadWebPush = () =>
  new Function('return import("web-push")')() as Promise<WebPushModule>;

// Ensure static file tracers (e.g., Vercel NFT) include "web-push" in the serverless bundle
// without executing require("web-push") at runtime in CommonJS.
if (process.env.__NFT_TRACE_NEVER__ === "1") {
  void import("web-push");
}

export interface PushSubscriptionTarget {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushNotificationPayload {
  notificationId: string;
  reminderId: string;
  type: string;
  title: string;
  body: string;
  logDate: string;
  targetRoute: string;
}

export type PushSendOutcome =
  | { ok: true }
  | { ok: false; permanent: boolean; statusCode?: number; errorCode: string };

export interface WebPushProvider {
  isConfigured(): boolean;
  getPublicKey(): string | null;
  send(
    subscription: PushSubscriptionTarget,
    payload: PushNotificationPayload
  ): Promise<PushSendOutcome>;
}

export function createWebPushProvider(env: AppEnv): WebPushProvider {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim() || null;
  const privateKey = env.VAPID_PRIVATE_KEY?.trim() || null;
  const subject = env.VAPID_SUBJECT?.trim() || "mailto:admin@example.com";

  let configured = Boolean(publicKey && privateKey);
  let vapidInitialized = false;

  async function getWebPush(): Promise<WebPushModule | null> {
    if (!configured || !publicKey || !privateKey) return null;
    const mod = await loadWebPush();
    const wp = (mod as unknown as { default?: WebPushModule }).default ?? mod;
    if (!vapidInitialized && env.NODE_ENV !== "test") {
      try {
        wp.setVapidDetails(subject, publicKey, privateKey);
        vapidInitialized = true;
      } catch {
        configured = false;
        return null;
      }
    }
    return wp;
  }

  return {
    isConfigured: () => configured,
    getPublicKey: () => publicKey,
    async send(subscription, payload) {
      const wp = await getWebPush();
      if (!wp) {
        return {
          ok: false,
          permanent: false,
          errorCode: "VAPID_NOT_CONFIGURED",
        };
      }

      try {
        await wp.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: {
              p256dh: subscription.p256dh,
              auth: subscription.auth,
            },
          },
          JSON.stringify(payload),
          { TTL: 3600 }
        );
        return { ok: true };
      } catch (err: unknown) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode: unknown }).statusCode)
            : undefined;

        // 404 Not Found or 410 Gone means subscription is expired/invalid -> remove/deactivate
        const permanent = statusCode === 404 || statusCode === 410;
        const errorCode = statusCode ? `HTTP_${statusCode}` : "NETWORK_ERROR";
        return { ok: false, permanent, statusCode, errorCode };
      }
    },
  };
}
