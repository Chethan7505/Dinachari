/**
 * IndexedDB-backed offline outbox for idempotent POST writes
 * (with automatic migration/fallback to localStorage when IndexedDB is unavailable).
 * Relies on `clientRequestId` on the backend so retries never duplicate.
 */

const LEGACY_STORAGE_KEY = "dinachari_offline_outbox_v1";
const DB_NAME = "dinachari_offline_v1";
const STORE_NAME = "outbox";
const DB_VERSION = 1;

export type OfflineQueueEndpoint =
  | "/api/habits/log"
  | "/api/hydration"
  | "/api/meals"
  | "/api/health/weight"
  | "/api/health/sleep"
  | "/api/health/outdoor"
  | "/api/supplement-intakes"
  | "/api/workouts"
  | "/api/activity";

export interface OfflineQueueItem {
  id: string;
  endpoint: OfflineQueueEndpoint;
  payload: Record<string, unknown>;
  label: string;
  createdAt: string;
  attempts?: number;
}

function notifyQueueChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("dinachari:offline-queue-changed"));
  }
}

function getCsrfToken(): string {
  if (typeof document === "undefined") return "";
  const prefix = "dinachari_csrf=";
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return "";
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined";
}

function openOutboxDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

function readLegacyLocalStorage(): OfflineQueueItem[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

function writeLegacyLocalStorage(items: OfflineQueueItem[]): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore quota errors
  }
}

async function migrateLegacyIfNeeded(db: IDBDatabase): Promise<void> {
  const legacy = readLegacyLocalStorage();
  if (legacy.length === 0) return;

  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    for (const item of legacy) {
      store.put(item);
    }
    tx.oncomplete = () => {
      try {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch {
        // ignore
      }
      resolve();
    };
    tx.onerror = () => resolve();
  });
}

export async function getOfflineQueueAsync(): Promise<OfflineQueueItem[]> {
  if (!hasIndexedDb()) {
    return readLegacyLocalStorage();
  }
  try {
    const db = await openOutboxDb();
    await migrateLegacyIfNeeded(db);
    return await new Promise<OfflineQueueItem[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = (req.result as OfflineQueueItem[]) ?? [];
        items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(items);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return readLegacyLocalStorage();
  }
}

async function replaceOfflineQueueAsync(items: OfflineQueueItem[]): Promise<void> {
  if (!hasIndexedDb()) {
    writeLegacyLocalStorage(items);
    notifyQueueChanged();
    return;
  }
  try {
    const db = await openOutboxDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
    });
    notifyQueueChanged();
  } catch {
    writeLegacyLocalStorage(items);
    notifyQueueChanged();
  }
}

/**
 * Synchronous read helper (legacy fallback / initial state).
 */
export function getOfflineQueue(): OfflineQueueItem[] {
  return readLegacyLocalStorage();
}

export async function enqueueOfflineAction(
  endpoint: OfflineQueueEndpoint,
  payload: Record<string, unknown>,
  label: string
): Promise<OfflineQueueItem> {
  const clientRequestId =
    typeof payload["clientRequestId"] === "string" && payload["clientRequestId"]
      ? payload["clientRequestId"]
      : crypto.randomUUID();
  const normalizedPayload = { ...payload, clientRequestId };

  const item: OfflineQueueItem = {
    id: crypto.randomUUID(),
    endpoint,
    payload: normalizedPayload,
    label,
    createdAt: new Date().toISOString(),
    attempts: 0,
  };

  const current = await getOfflineQueueAsync();
  // Deduplicate by endpoint + clientRequestId
  const alreadyQueued = current.some(
    (x) =>
      x.endpoint === item.endpoint &&
      x.payload["clientRequestId"] === clientRequestId
  );
  if (!alreadyQueued) {
    await replaceOfflineQueueAsync([...current, item]);
  }
  return item;
}

/**
 * Attempts to flush queued offline writes in FIFO order.
 * Preserves failed items if connectivity is still unavailable or server returns 5xx.
 */
export async function flushOfflineQueue(
  fetchImpl: typeof fetch = fetch
): Promise<{ synced: number; remaining: number }> {
  const items = await getOfflineQueueAsync();
  if (items.length === 0 || (typeof navigator !== "undefined" && !navigator.onLine)) {
    return { synced: 0, remaining: items.length };
  }

  const remaining: OfflineQueueItem[] = [];
  let synced = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    try {
      const res = await fetchImpl(item.endpoint, {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-CSRF-Token": getCsrfToken(),
        },
        body: JSON.stringify(item.payload),
      });
      if (res.ok || (res.status >= 400 && res.status < 500)) {
        // 2xx synced (or idempotent replay); 4xx permanent validation error -> drop
        synced += 1;
      } else {
        remaining.push({ ...item, attempts: (item.attempts ?? 0) + 1 });
      }
    } catch {
      // Network still unreachable — preserve this and subsequent items
      remaining.push(...items.slice(i));
      break;
    }
  }

  await replaceOfflineQueueAsync(remaining);
  return { synced, remaining: remaining.length };
}
