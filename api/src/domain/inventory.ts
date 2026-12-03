/**
 * Pure domain logic for Append-Only Inventory Ledger, Alerts & Predictive Depletion.
 * Zero database access.
 */

import { addDaysToDateString } from "./habits.js";

export type LedgerEntryType = "PURCHASE" | "CONSUMPTION" | "ADJUSTMENT" | "EXPIRED_WASTE";

export interface LedgerEntryInput {
  entryType: LedgerEntryType;
  quantityDelta: number;
  logDate: string; // YYYY-MM-DD
  expiryDate?: string | null; // YYYY-MM-DD
}

export interface StockBalanceResult {
  rawBalance: number;
  clampedStock: number;
}

/**
 * Computes current stock strictly by summing ledger `quantityDelta` entries.
 * Returns both raw balance and 0-clamped display stock.
 */
export function computeCurrentStock(
  entries: ReadonlyArray<Pick<LedgerEntryInput, "quantityDelta">>
): StockBalanceResult {
  const raw = entries.reduce((sum, e) => sum + e.quantityDelta, 0);
  const rawBalance = Number(raw.toFixed(2));
  const clampedStock = Math.max(0, rawBalance);
  return { rawBalance, clampedStock };
}

export interface DepletionEstimate {
  avgDailyConsumption: number;
  estimatedDaysLeft: number;
  estimatedRunOutDate: string;
  isEstimate: true;
}

/**
 * Estimates days remaining and run-out date from recent `CONSUMPTION` entries
 * in [asOfDate - lookbackDays + 1, asOfDate].
 * Returns null if currentStock <= 0 or there is insufficient consumption data.
 */
export function predictDepletion(
  entries: ReadonlyArray<Pick<LedgerEntryInput, "entryType" | "quantityDelta" | "logDate">>,
  currentStock: number,
  asOfDate: string,
  lookbackDays: number = 14
): DepletionEstimate | null {
  if (currentStock <= 0 || lookbackDays <= 0) return null;

  const windowStart = addDaysToDateString(asOfDate, -(lookbackDays - 1));
  let totalConsumed = 0;
  let consumptionCount = 0;

  for (const e of entries) {
    if (
      e.entryType === "CONSUMPTION" &&
      e.quantityDelta < 0 &&
      e.logDate >= windowStart &&
      e.logDate <= asOfDate
    ) {
      totalConsumed += Math.abs(e.quantityDelta);
      consumptionCount += 1;
    }
  }

  if (consumptionCount === 0 || totalConsumed <= 0) return null;

  const avgDailyConsumption = Number((totalConsumed / lookbackDays).toFixed(2));
  if (avgDailyConsumption <= 0) return null;

  const estimatedDaysLeft = Math.max(0, Math.round(currentStock / avgDailyConsumption));
  const estimatedRunOutDate = addDaysToDateString(asOfDate, estimatedDaysLeft);

  return {
    avgDailyConsumption,
    estimatedDaysLeft,
    estimatedRunOutDate,
    isEstimate: true,
  };
}

export interface StockAlerts {
  lowStock: boolean;
  expiringSoon: boolean;
  expired: boolean;
  nearestExpiryDate: string | null;
}

export interface FifoLedgerInput {
  entryType: LedgerEntryType;
  quantityDelta: number;
  logDate: string;
  occurredAt?: string | Date;
  expiryDate?: string | null;
}

/**
 * Computes active expiry dates from remaining stock lots using FIFO depletion.
 * Historical PURCHASE batches that have already been consumed/wasted no longer
 * trigger false "Expired" alerts once newer stock is purchased.
 */
export function extractActiveExpiryDates(
  entries: ReadonlyArray<FifoLedgerInput>
): string[] {
  const ordered = entries
    .map((e, idx) => ({
      ...e,
      idx,
      ts: e.occurredAt ? new Date(e.occurredAt).getTime() : 0,
    }))
    .sort((a, b) => {
      if (a.logDate !== b.logDate) return a.logDate.localeCompare(b.logDate);
      if (a.ts !== b.ts) return a.ts - b.ts;
      return a.idx - b.idx;
    });

  const lots: Array<{ remaining: number; expiryDate: string | null }> = [];

  for (const e of ordered) {
    if (e.quantityDelta > 0) {
      lots.push({
        remaining: e.quantityDelta,
        expiryDate: e.entryType === "PURCHASE" && e.expiryDate ? e.expiryDate : null,
      });
    } else if (e.quantityDelta < 0) {
      let toDeduct = Math.abs(e.quantityDelta);
      for (const lot of lots) {
        if (toDeduct <= 0.0001) break;
        if (lot.remaining <= 0.0001) continue;
        const used = Math.min(lot.remaining, toDeduct);
        lot.remaining -= used;
        toDeduct -= used;
      }
    }
  }

  return lots
    .filter((l) => l.remaining > 0.0001 && Boolean(l.expiryDate))
    .map((l) => l.expiryDate!)
    .sort();
}

/**
 * Classifies low-stock, expiring-soon (within 3 days), and expired flags.
 */
export function classifyStockAlerts(
  item: { lowStockThreshold: number | null },
  currentStock: number,
  expiryDates: ReadonlyArray<string>,
  today: string
): StockAlerts {
  const lowStock =
    item.lowStockThreshold !== null && currentStock <= item.lowStockThreshold;

  const validExpiries = expiryDates.filter((d) => Boolean(d)).sort();
  const nearestExpiryDate = validExpiries[0] ?? null;

  if (currentStock <= 0 || validExpiries.length === 0) {
    return { lowStock, expiringSoon: false, expired: false, nearestExpiryDate };
  }

  const soonCutoff = addDaysToDateString(today, 3);
  const expired = validExpiries.some((d) => d < today);
  const expiringSoon = validExpiries.some((d) => d >= today && d <= soonCutoff);

  return { lowStock, expiringSoon, expired, nearestExpiryDate };
}
