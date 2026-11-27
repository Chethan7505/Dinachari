import { beforeEach, describe, expect, it } from "vitest";
import {
  enqueueOfflineAction,
  flushOfflineQueue,
  getOfflineQueueAsync,
} from "../src/lib/offlineQueue";

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
    },
  });
}

describe("Offline queue (IndexedDB/localStorage fallback & dedupe)", () => {
  beforeEach(() => {
    installMemoryLocalStorage();
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { onLine: true },
    });
  });

  it("deduplicates by endpoint + clientRequestId and flushes in FIFO order", async () => {
    await enqueueOfflineAction(
      "/api/hydration",
      { amountMl: 250, clientRequestId: "req-1" },
      "Water 250 ml"
    );
    // Duplicate clientRequestId for same endpoint must not double-queue
    await enqueueOfflineAction(
      "/api/hydration",
      { amountMl: 250, clientRequestId: "req-1" },
      "Water 250 ml"
    );
    await enqueueOfflineAction(
      "/api/workouts",
      { category: "STRENGTH", clientRequestId: "req-2" },
      "Strength workout"
    );

    const queued = await getOfflineQueueAsync();
    expect(queued).toHaveLength(2);

    const calls: string[] = [];
    const mockFetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ ok: true }), { status: 201 });
    }) as typeof fetch;

    const result = await flushOfflineQueue(mockFetch);
    expect(result).toEqual({ synced: 2, remaining: 0 });
    expect(calls).toEqual(["/api/hydration", "/api/workouts"]);
    expect(await getOfflineQueueAsync()).toHaveLength(0);
  });

  it("preserves remaining items when network fails mid-flush", async () => {
    await enqueueOfflineAction(
      "/api/habits/log",
      { habitKey: "protein", clientRequestId: "h-1" },
      "Protein"
    );
    await enqueueOfflineAction(
      "/api/meals",
      { mealType: "LUNCH", clientRequestId: "m-1" },
      "Lunch"
    );

    let count = 0;
    const flakyFetch = (async () => {
      count += 1;
      if (count === 1) return new Response("{}", { status: 200 });
      throw new Error("Network down");
    }) as typeof fetch;

    const res = await flushOfflineQueue(flakyFetch);
    expect(res).toEqual({ synced: 1, remaining: 1 });
    const left = await getOfflineQueueAsync();
    expect(left).toHaveLength(1);
    expect(left[0]?.endpoint).toBe("/api/meals");
  });
});
