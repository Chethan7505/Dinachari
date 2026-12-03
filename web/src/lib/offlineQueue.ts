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
  | `/api/habits/${string}/log`
  | "/api/hydration"
  | "/api/meals"
  | "/api/weight"
  | "/api/sleep"
  | "/api/outdoor"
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
  status?: "PENDING" | "FAILED";
  lastError?: string | null;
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

export async function removeOfflineItemAsync(id: string): Promise<void> {
  const current = await getOfflineQueueAsync();
  await replaceOfflineQueueAsync(current.filter((item) => item.id !== id));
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
    status: "PENDING",
    lastError: null,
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

export interface FlushOfflineResult {
  synced: number;
  failed: number;
  remaining: number;
  authRequired: boolean;
}

/**
 * Attempts to flush queued offline writes in FIFO order.
 * - Preserves items on network failure, 401/403 (session/CSRF expired), 429, or 5xx.
 * - Marks unrecoverable 400/404/409/422 errors as FAILED instead of silently dropping them.
 */
export async function flushOfflineQueue(
  fetchImpl: typeof fetch = fetch
): Promise<FlushOfflineResult> {
  const items = await getOfflineQueueAsync();
  if (items.length === 0 || (typeof navigator !== "undefined" && !navigator.onLine)) {
    return { synced: 0, failed: 0, remaining: items.length, authRequired: false };
  }

  const remaining: OfflineQueueItem[] = [];
  let synced = 0;
  let failed = 0;
  let authRequired = false;

  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    if (item.status === "FAILED") {
      remaining.push(item);
      continue;
    }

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

      if (res.ok) {
        synced += 1;
      } else if (res.status === 401 || res.status === 403) {
        // Session or CSRF expired — preserve this and subsequent items without deleting data
        authRequired = true;
        remaining.push(
          {
            ...item,
            attempts: (item.attempts ?? 0) + 1,
            status: "PENDING",
            lastError: "Sign in again to sync queued changes.",
          },
          ...items.slice(i + 1)
        );
        break;
      } else if (res.status === 429 || res.status >= 500) {
        remaining.push({
          ...item,
          attempts: (item.attempts ?? 0) + 1,
          status: "PENDING",
          lastError: `Server busy (${res.status}); will retry.`,
        });
      } else {
        // Permanent 4xx validation/conflict error — preserve visibly as FAILED rather than silently dropping
        let errMessage = `Request rejected (${res.status})`;
        try {
          const body = (await res.json()) as { error?: { message?: string } };
          if (body?.error?.message) errMessage = body.error.message;
        } catch {
          // ignore non-JSON body
        }
        failed += 1;
        remaining.push({
          ...item,
          attempts: (item.attempts ?? 0) + 1,
          status: "FAILED",
          lastError: errMessage,
        });
      }
    } catch {
      // Network still unreachable — preserve this and subsequent items
      remaining.push(...items.slice(i));
      break;
    }
  }

  await replaceOfflineQueueAsync(remaining);
  return { synced, failed, remaining: remaining.length, authRequired };
}
