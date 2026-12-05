import { ArrowRight, Check, Package, Sparkles, UtensilsCrossed } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  fetchEatNext,
  FOOD_PREP_LABELS,
  logMessMenuSlot,
  type EatNextResponse,
  type EatNextSuggestion,
  type MealType,
} from "../lib/api";
import type { PrefillMealItem } from "./MessMenuSection";
import { Button, Card, Skeleton } from "./ui";

interface EatNextCardProps {
  date: string;
  compact?: boolean;
  refreshKey?: number;
  isEditable?: boolean;
  onLogSuggestion?: (payload: {
    mealType?: MealType;
    notes?: string | null;
    items: PrefillMealItem[];
  }) => void;
  onLogged?: () => void;
  onNotify?: (message: string, tone?: "neutral" | "danger") => void;
}

export function EatNextCard({
  date,
  compact = false,
  refreshKey = 0,
  isEditable = true,
  onLogSuggestion,
  onLogged,
  onNotify,
}: EatNextCardProps) {
  const [data, setData] = useState<EatNextResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loggingId, setLoggingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEatNext(date);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load suggestions");
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  async function handleAction(item: EatNextSuggestion) {
    if (!isEditable) return;

    if (item.kind === "MESS_MENU" && item.messSlotId) {
      setLoggingId(item.id);
      try {
        await logMessMenuSlot(item.messSlotId, { date });
        await load();
        onLogged?.();
        onNotify?.(`Logged ${item.title} from PG menu.`);
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : "Could not log meal", "danger");
      } finally {
        setLoggingId(null);
      }
      return;
    }

    onLogSuggestion?.({
      mealType: item.mealType,
      notes: item.kind === "PANTRY_ITEM" ? "From pantry stock" : null,
      items: item.items,
    });
  }

  if (loading && !data) {
    return (
      <Card padding="md" className="space-y-3">
        <Skeleton className="h-5 w-44" />
        <Skeleton className="h-16 w-full" />
        {!compact && <Skeleton className="h-16 w-full" />}
      </Card>
    );
  }

  if (error || !data) {
    return null;
  }

  const visibleSuggestions = compact ? data.suggestions.slice(0, 2) : data.suggestions.slice(0, 4);

  return (
    <Card padding="md" className="space-y-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-[var(--secondary-ink)]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            What to eat next
          </div>
          <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
            {data.headline}
          </h2>
        </div>
        {compact && (
          <Link
            to="/meals"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--accent-ink)] hover:underline"
          >
            Meals
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>

      {/* Subtle inline gap summary */}
      <p className="font-metric text-xs text-[var(--text-muted)]">
        {data.gaps.proteinRemainingG > 0
          ? `~${Math.round(data.gaps.proteinRemainingG)}g protein left`
          : "Protein target reached"}
        {data.gaps.kcalRemaining > 0 ? ` · ~${Math.round(data.gaps.kcalRemaining)} kcal` : ""}
        {data.budgetRemainingInr != null
          ? ` · ₹${Math.round(data.budgetRemainingInr).toLocaleString("en-IN")} budget left`
          : ""}
      </p>

      {visibleSuggestions.length === 0 ? (
        <p className="text-xs text-[var(--text-secondary)]">
          No extra suggestions right now — your meals are looking balanced for today.
        </p>
      ) : (
        <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55">
          {visibleSuggestions.map((s) => {
            const busy = loggingId === s.id;
            const topReasons = s.reasons.slice(0, 2);
            const prepLabel = s.prepType ? FOOD_PREP_LABELS[s.prepType] : null;
            const prepAlreadyMentioned =
              prepLabel !== null &&
              topReasons.some((r) => r.toLowerCase().includes(prepLabel.toLowerCase()));
            const metaBits = [
              ...topReasons,
              prepLabel && !prepAlreadyMentioned ? prepLabel : null,
            ].filter(Boolean);

            return (
              <div
                key={s.id}
                className="flex flex-col gap-2.5 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    {s.kind === "PANTRY_ITEM" ? (
                      <Package
                        className="h-3.5 w-3.5 shrink-0 text-[var(--secondary-ink)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <UtensilsCrossed
                        className="h-3.5 w-3.5 shrink-0 text-[var(--accent-ink)]"
                        aria-hidden="true"
                      />
                    )}
                    <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {s.title}
                    </p>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {metaBits.join(" · ")}
                  </p>
                  <p className="font-metric text-xs text-[var(--text-muted)]">
                    {s.approxProteinG != null ? `approx. ${Math.round(s.approxProteinG)}g protein` : ""}
                    {s.approxKcal != null
                      ? `${s.approxProteinG != null ? " · " : "approx. "}${Math.round(s.approxKcal)} kcal`
                      : ""}
                  </p>
                </div>

                {isEditable && (onLogSuggestion || s.kind === "MESS_MENU") && (
                  <div className="shrink-0">
                    <Button
                      variant={s.kind === "MESS_MENU" ? "primary" : "secondary"}
                      size="sm"
                      disabled={busy}
                      onClick={() => void handleAction(s)}
                    >
                      {s.kind === "MESS_MENU" ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          {busy ? "Logging…" : "I ate this"}
                        </>
                      ) : (
                        "Log this"
                      )}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">{data.disclaimer}</p>
    </Card>
  );
}
