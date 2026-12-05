import { Check, Compass, Feather, Sparkles, Tag } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  fetchWeeklyReflection,
  saveWeeklyReflection,
  type WeeklyReflectionResponse,
} from "../lib/api";
import { Badge, Button, Card, Skeleton, TextField } from "./ui";

export function WeeklyReflectionCard({ weekStart }: { weekStart?: string }) {
  const [data, setData] = useState<WeeklyReflectionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [highlight, setHighlight] = useState("");
  const [blockerNote, setBlockerNote] = useState("");
  const [nextWeekFocus, setNextWeekFocus] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWeeklyReflection(weekStart);
      setData(res);
      setHighlight(res.reflection?.highlight ?? "");
      setBlockerNote(res.reflection?.blockerNote ?? "");
      setNextWeekFocus(res.reflection?.nextWeekFocus ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load weekly reflection");
    } finally {
      setLoading(false);
    }
  }, [weekStart]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave() {
    if (!data) return;
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      await saveWeeklyReflection({
        weekStartDate: data.weekStart,
        highlight: highlight.trim() || null,
        blockerNote: blockerNote.trim() || null,
        nextWeekFocus: nextWeekFocus.trim() || null,
      });
      setSavedMsg("Reflection saved");
      window.setTimeout(() => setSavedMsg(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save reflection");
    } finally {
      setSaving(false);
    }
  }

  if (loading && !data) {
    return <Skeleton className="h-44 w-full" />;
  }

  if (!data) return null;

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-ink)]">
            <Feather className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-base font-semibold">Gentle weekly review</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Descriptive patterns for {data.weekStart} to {data.weekEnd} — notice what helped and
              what got in the way.
            </p>
          </div>
        </div>
        {data.lifeModesThisWeek.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {data.lifeModesThisWeek.map((m) => (
              <Badge key={m.id} tone="amber">
                <Compass className="mr-1 h-3 w-3" aria-hidden="true" />
                {m.label}
              </Badge>
            ))}
          </div>
        )}
      </div>

      {/* Observational patterns */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-ink)]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Most steady this week
          </div>
          {data.patterns.topConsistentHabits.length > 0 ? (
            <ul className="mt-2 space-y-1.5 text-xs">
              {data.patterns.topConsistentHabits.map((item) => (
                <li key={item.habitKey} className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {item.label}
                  </span>
                  <span className="font-metric shrink-0 text-[var(--text-secondary)]">
                    {item.daysCompleted}/7 days
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              Log a few habits this week to see what flowed easiest.
            </p>
          )}
        </div>

        <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
            Noted context patterns
          </div>
          {data.patterns.recurringContexts.length > 0 ? (
            <ul className="mt-2 space-y-1.5 text-xs">
              {data.patterns.recurringContexts.map((c) => (
                <li
                  key={`${c.habitKey}-${c.reasonTag}`}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="truncate text-[var(--text-primary)]">
                    <strong className="font-medium">{c.habitLabel}</strong> · {c.reasonLabel}
                  </span>
                  <span className="font-metric shrink-0 text-[var(--text-muted)]">
                    {c.count}×
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              Optional habit notes (like &ldquo;Out of stock&rdquo; or &ldquo;Busy / Exams&rdquo;)
              will show up here so you can spot real bottlenecks.
            </p>
          )}
        </div>
      </div>

      {/* Personal reflection notes */}
      <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField
            id="reflection-highlight"
            label="One thing that went well"
            optional
            placeholder="e.g. Kept up water intake even during lab days"
            value={highlight}
            onChange={(e) => setHighlight(e.target.value)}
            maxLength={400}
          />
          <TextField
            id="reflection-blocker"
            label="What got in the way"
            optional
            placeholder="e.g. Ran out of bananas mid-week"
            value={blockerNote}
            onChange={(e) => setBlockerNote(e.target.value)}
            maxLength={400}
          />
        </div>
        <TextField
          id="reflection-next-focus"
          label="One calm focus for next week"
          optional
          placeholder="e.g. Keep roasted peanuts stocked in room for evening snack"
          value={nextWeekFocus}
          onChange={(e) => setNextWeekFocus(e.target.value)}
          maxLength={300}
        />

        {error && (
          <p role="alert" className="text-xs text-[var(--danger)]">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-[var(--accent-ink)]">
            {savedMsg ? (
              <span className="inline-flex items-center gap-1 font-medium">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {savedMsg}
              </span>
            ) : (
              ""
            )}
          </span>
          <Button size="sm" loading={saving} onClick={() => void handleSave()}>
            Save reflection
          </Button>
        </div>
      </div>
    </Card>
  );
}
