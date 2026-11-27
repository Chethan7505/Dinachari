/**
 * Browser Web Push subscription helpers.
 * Permission is ONLY requested following an explicit user action.
 */

export type BrowserPushState =
  | "unavailable"
  | "default"
  | "granted"
  | "denied";

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

export function getBrowserPermissionState(): BrowserPushState {
  if (!isPushSupported()) return "unavailable";
  return Notification.permission as BrowserPushState;
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function guessDeviceLabel(): string {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "Android browser";
  if (/iPhone|iPad/i.test(ua)) return "iOS browser";
  if (/Windows/i.test(ua)) return "Windows browser";
  if (/Mac/i.test(ua)) return "Mac browser";
  return "Web browser";
}

export async function subscribeCurrentBrowser(vapidPublicKey: string): Promise<{
  endpoint: string;
  keys: { p256dh: string; auth: string };
  deviceLabel: string;
  userAgent: string;
}> {
  if (!isPushSupported()) {
    throw new Error("Push notifications are not supported in this browser.");
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(
      permission === "denied"
        ? "Notification permission was denied in browser settings."
        : "Notification permission was dismissed."
    );
  }

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const keyBytes = urlBase64ToUint8Array(vapidPublicKey);
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes.buffer as ArrayBuffer,
    });
  }

  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!subscription.endpoint || !p256dh || !auth) {
    throw new Error("Browser returned an incomplete push subscription.");
  }

  return {
    endpoint: subscription.endpoint,
    keys: { p256dh, auth },
    deviceLabel: guessDeviceLabel(),
    userAgent: navigator.userAgent.slice(0, 240),
  };
}
