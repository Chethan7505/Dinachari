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

  // Immutable hashed assets: cache-first for fast mobile loads on 6 GB Android
  if (url.origin === self.location.origin && url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(event.request).then(
        (cached) =>
          cached ??
          fetch(event.request).then((networkRes) => {
            if (networkRes.ok) {
              const copy = networkRes.clone();
              void caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
            }
            return networkRes;
          })
      )
    );
    return;
  }

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cached = await caches.match(event.request);
      if (cached) return cached;
      if (event.request.mode === "navigate") {
        const indexCached = await caches.match("/index.html");
        if (indexCached) return indexCached;
      }
      return new Response("Offline", {
        status: 503,
        statusText: "Service Unavailable",
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    })
  );
});

// ─── Web Push & Notification Interactions ────────────────────────────────────

function buildSafeSameOriginRoute(rawRoute: string | undefined, addHighlight: boolean): string {
  const fallback = new URL("/app", self.location.origin);
  if (addHighlight) fallback.searchParams.set("highlight", "checklist");

  if (!rawRoute || !rawRoute.startsWith("/") || rawRoute.startsWith("//") || rawRoute.includes("://")) {
    return fallback.href;
  }
  try {
    const resolved = new URL(rawRoute, self.location.origin);
    if (resolved.origin !== self.location.origin) {
      return fallback.href;
    }
    if (addHighlight && !resolved.searchParams.has("highlight")) {
      resolved.searchParams.set("highlight", "checklist");
    }
    return resolved.href;
  } catch {
    return fallback.href;
  }
}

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
  const safeTargetUrl = buildSafeSameOriginRoute(payload.targetRoute || "/app", true);
  const safeUrlObj = new URL(safeTargetUrl);

  const options: NotificationOptions & {
    actions?: Array<{ action: string; title: string }>;
  } = {
    body,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: `dinachari-${payload.type || "reminder"}-${payload.logDate || "today"}`,
    data: {
      targetRoute: `${safeUrlObj.pathname}${safeUrlObj.search}`,
      logDate: payload.logDate,
      reminderId: payload.reminderId,
      notificationId: payload.notificationId,
      type: payload.type,
    },
    actions: [
      { action: "log_water", title: "+250 ml water" },
      { action: "review", title: "Open checklist" },
    ],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const rawData = (event.notification.data ?? {}) as { targetRoute?: string };
  const targetUrl =
    event.action === "log_water"
      ? buildSafeSameOriginRoute("/app?quickWater=250", false)
      : buildSafeSameOriginRoute(rawData.targetRoute, true);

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
