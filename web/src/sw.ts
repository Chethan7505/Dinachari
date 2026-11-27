/// <reference lib="webworker" />
declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

const CACHE_NAME = "dinachari-shell-v1";
const PRECACHE_URLS = (self.__WB_MANIFEST ?? []).map((entry) => entry.url);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.pathname.startsWith("/api/")) {
    return;
  }

  event.respondWith(
    fetch(event.request).catch(() =>
      caches
        .match(event.request)
        .then((cached) => cached ?? (caches.match("/index.html") as Promise<Response>))
    )
  );
});

// ─── Web Push & Notification Interactions ────────────────────────────────────

self.addEventListener("push", (event) => {
  let payload: {
    title?: string;
    body?: string;
    targetRoute?: string;
    logDate?: string;
    reminderId?: string;
    notificationId?: string;
    type?: string;
  } = {};

  if (event.data) {
    try {
      payload = event.data.json() as typeof payload;
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = payload.title || "Time for your daily check-in!";
  const body =
    payload.body ||
    "Before you wrap up your day, update your meals, nutrition, water, sleep and activity records.";
  const targetRoute = payload.targetRoute || "/app";

  const options: NotificationOptions & {
    actions?: Array<{ action: string; title: string }>;
  } = {
    body,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: `dinachari-${payload.type || "reminder"}-${payload.logDate || "today"}`,
    data: {
      targetRoute: `${targetRoute}?highlight=checklist`,
      logDate: payload.logDate,
      reminderId: payload.reminderId,
      notificationId: payload.notificationId,
      type: payload.type,
    },
    actions: [{ action: "review", title: "Review today's data" }],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const rawData = (event.notification.data ?? {}) as { targetRoute?: string };
  const targetPath = rawData.targetRoute || "/app?highlight=checklist";
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            await client.focus();
            if ("navigate" in client && typeof client.navigate === "function") {
              await client.navigate(targetUrl);
            }
            return;
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});

self.addEventListener("notificationclose", () => {
  // No-op hook for dismissed notifications
});
