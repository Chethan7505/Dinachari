/**
 * Lightweight localStorage-backed offline outbox for idempotent POST writes
 * (supplement intakes and workout sessions).
 * Relies on `clientRequestId` on the backend so retries never duplicate.
 */

const QUEUE_KEY = "dinachari_offline_outbox_v1";

export interface OfflineQueueItem {
  id: string;
  endpoint: "/api/supplement-intakes" | "/api/workouts";
  payload: Record<string, unknown>;
  label: string;
  createdAt: string;
}

function getCsrfToken(): string {
  const prefix = "dinachari_csrf=";
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return "";
}

export function getOfflineQueue(): OfflineQueueItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(items: OfflineQueueItem[]): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent("dinachari:offline-queue-changed"));
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueueOfflineAction(
  endpoint: OfflineQueueItem["endpoint"],
  payload: Record<string, unknown>,
  label: string
): OfflineQueueItem {
  const item: OfflineQueueItem = {
    id: crypto.randomUUID(),
    endpoint,
    payload,
    label,
    createdAt: new Date().toISOString(),
  };
  const current = getOfflineQueue();
  saveOfflineQueue([...current, item]);
  return item;
}

/**
 * Attempts to flush queued offline writes in FIFO order.
 * Preserves failed items if connectivity is still unavailable.
 */
export async function flushOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  const items = getOfflineQueue();
  if (items.length === 0 || (typeof navigator !== "undefined" && !navigator.onLine)) {
    return { synced: 0, remaining: items.length };
  }

  const remaining: OfflineQueueItem[] = [];
  let synced = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    try {
      const res = await fetch(item.endpoint, {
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
        // 2xx synced (or idempotent replay); 4xx permanent validation error -> drop from queue
        synced += 1;
      } else {
        remaining.push(item);
      }
    } catch {
      // Network still unreachable — preserve this and subsequent items
      remaining.push(...items.slice(i));
      break;
    }
  }

  saveOfflineQueue(remaining);
  return { synced, remaining: remaining.length };
}
