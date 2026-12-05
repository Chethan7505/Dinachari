import {
  Apple,
  ArrowRight,
  Bean,
  CalendarClock,
  Check,
  Droplets,
  Dumbbell,
  Egg,
  Fish,
  Leaf,
  Milk,
  Nut,
  Plus,
  RotateCcw,
  Salad,
  Scale,
  SlidersHorizontal,
  Tag,
  Utensils,
  UtensilsCrossed,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { EatNextCard } from "../components/EatNextCard";
import { LifeModeBanner } from "../components/LifeModeBanner";
import { LogMealSheet, type MealDraftPrefill } from "../components/LogMealSheet";
import { LogWorkoutSheet } from "../components/LogWorkoutSheet";
import { ManageHabitsSheet } from "../components/ManageHabitsSheet";
import {
  Button,
  Card,
  Chip,
  DateNavigator,
  EmptyState,
  NumberField,
  ProgressBar,
  Sheet,
  Skeleton,
} from "../components/ui";
import {
  clearHabitSkipContext,
  createSupplementIntake,
  deleteHabitLog,
  deleteHydration,
  fetchHomeSummary,
  fetchMessMenu,
  logHabit,
  logHydration,
  logMessMenuSlot,
  MEAL_TYPE_LABELS,
  saveHabitSkipContext,
  setDailyReview,
  SKIP_REASON_OPTIONS,
  updateProfile,
  WORKOUT_CATEGORY_LABELS,
  type AuthUser,
  type DailyHabitItem,
  type DailyReviewResponse,
  type DashboardResponse,
  type HealthSummaryResponse,
  type HomeSummaryResponse,
  type MessMenuResponse,
  type MessMenuSlotRecord,
} from "../lib/api";
import { formatQuantity, formatReadableDate } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { enqueueOfflineAction } from "../lib/offlineQueue";

const HABIT_ICONS: Record<string, typeof Egg> = {
  egg: Egg,
  milk: Milk,
  apple: Apple,
  salad: Salad,
  bean: Bean,
  nut: Nut,
  leaf: Leaf,
  utensils: Utensils,
  fish: Fish,
  dumbbell: Dumbbell,
  scale: Scale,
};

function shiftIsoDate(isoDate: string, delta: number): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function formatDayLabel(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === shiftIsoDate(today, -1)) return "Yesterday";
  return formatReadableDate(date) || date;
}

function shortWeekday(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  return new Intl.DateTimeFormat("en-GB", { weekday: "narrow", timeZone: "UTC" }).format(d);
}

function DailyRhythmRing({ done, total }: { done: number; total: number }) {
  const safeTotal = Math.max(1, total);
  const ratio = Math.min(1, Math.max(0, done / safeTotal));
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  return (
    <svg viewBox="0 0 68 68" className="h-16 w-16 shrink-0" aria-hidden="true">
      <circle
        cx="34"
        cy="34"
        r={radius}
        fill="none"
        stroke="var(--bg-surface-muted)"
        strokeWidth="6"
      />
      <circle
        cx="34"
        cy="34"
        r={radius}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        transform="rotate(-90 34 34)"
        className="transition-[stroke-dashoffset] duration-300"
      />
      <text
        x="34"
        y="38"
        textAnchor="middle"
        className="font-metric fill-[var(--text-primary)] text-[13px] font-semibold"
      >
        {done}/{total}
      </text>
    </svg>
  );
}

export function HomePage({ user }: { user: AuthUser }) {
  const { tr, localizeHabit, localizeMealType } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const highlightChecklist = searchParams.get("highlight") === "checklist";
  const quickWaterHandledRef = useRef(false);

  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [mealsData, setMealsData] = useState<HomeSummaryResponse["mealsSummary"] | null>(null);
  const [healthSummary, setHealthSummary] = useState<HealthSummaryResponse | null>(null);
  const [suppsDash, setSuppsDash] = useState<HomeSummaryResponse["supplementsSummary"] | null>(null);
  const [workoutsDash, setWorkoutsDash] = useState<HomeSummaryResponse["workoutsSummary"] | null>(null);
  const [dailyReview, setDailyReviewState] = useState<DailyReviewResponse | null>(null);
  const [pantryAlerts, setPantryAlerts] = useState<HomeSummaryResponse["pantryAlerts"]>([]);
  const [messMenuData, setMessMenuData] = useState<MessMenuResponse | null>(null);
  const [loggingSlotId, setLoggingSlotId] = useState<string | null>(null);
  const [eatNextRefreshKey, setEatNextRefreshKey] = useState(0);

  const [togglingReview, setTogglingReview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [altSheetHabit, setAltSheetHabit] = useState<DailyHabitItem | null>(null);
  const [skipSheetHabit, setSkipSheetHabit] = useState<DailyHabitItem | null>(null);
  const [manageHabitsOpen, setManageHabitsOpen] = useState(false);
  const [editingWaterPresets, setEditingWaterPresets] = useState(false);
  const [presetInputs, setPresetInputs] = useState<[string, string, string]>(["250", "500", "750"]);
  const [savingPresets, setSavingPresets] = useState(false);
  const [mealSheetOpen, setMealSheetOpen] = useState(false);
  const [mealDraftPrefill, setMealDraftPrefill] = useState<MealDraftPrefill | null>(null);
  const [workoutSheetOpen, setWorkoutSheetOpen] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    tone?: "neutral" | "danger";
    undo?: () => Promise<void>;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (message: string, tone: "neutral" | "danger" = "neutral", undo?: () => Promise<void>) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({ message, tone, undo });
      toastTimerRef.current = window.setTimeout(() => setToast(null), 4500);
    },
    []
  );

  const loadDashboard = useCallback(async (date?: string, opts?: { silent?: boolean }) => {
    if (!opts?.silent) {
      setLoading(true);
    }
    setError(null);
    try {
      const [summary, messMenu] = await Promise.all([
        fetchHomeSummary(date),
        fetchMessMenu(date).catch(() => null),
      ]);
      setData(summary.dashboard);
      setMealsData(summary.mealsSummary);
      setHealthSummary(summary.healthSummary);
      setSuppsDash(summary.supplementsSummary);
      setWorkoutsDash(summary.workoutsSummary);
      setDailyReviewState(summary.dailyReview);
      setPantryAlerts(summary.pantryAlerts);
      setMessMenuData(messMenu);
      setEatNextRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your dashboard");
    } finally {
      if (!opts?.silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadDashboard(selectedDate);
  }, [loadDashboard, selectedDate]);

  useEffect(() => {
    const raw = searchParams.get("quickWater");
    if (!raw || quickWaterHandledRef.current) return;
    const amount = Number(raw);
    quickWaterHandledRef.current = true;
    const next = new URLSearchParams(searchParams);
    next.delete("quickWater");
    setSearchParams(next, { replace: true });
    if (!Number.isFinite(amount) || amount < 50 || amount > 2000) return;

    void logHydration({
      amountMl: Math.round(amount),
      clientRequestId: crypto.randomUUID(),
    })
      .then(async (res) => {
        await loadDashboard(undefined, { silent: true });
        showToast(`+${Math.round(amount)} ml water logged`, "neutral", async () => {
          await deleteHydration(res.entry.id);
          await loadDashboard(undefined, { silent: true });
        });
      })
      .catch(() => {
        showToast("Could not quick-log water right now.", "danger");
      });
  }, [searchParams, setSearchParams, loadDashboard, showToast]);

  async function handleQuickLogMessSlot(slot: MessMenuSlotRecord) {
    if (!data || !data.isEditable) return;
    setLoggingSlotId(slot.id);
    try {
      await logMessMenuSlot(slot.id, { date: data.date });
      await loadDashboard(data.date, { silent: true });
      showToast(`Logged ${MEAL_TYPE_LABELS[slot.mealType]} from PG menu`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not log PG meal", "danger");
    } finally {
      setLoggingSlotId(null);
    }
  }

  async function handleLogDailyHabit(habit: DailyHabitItem, alternativeKey: string | null) {
    if (!data) return;
    const clientRequestId = crypto.randomUUID();

    setData((prev) => {
      if (!prev) return prev;
      const nextHabits = prev.daily.habits.map((h) => {
        if (h.key !== habit.key) return h;
        const nextQty = h.loggedQuantity + 1;
        return {
          ...h,
          loggedQuantity: nextQty,
          done: nextQty >= h.requiredQuantity,
        };
      });
      return {
        ...prev,
        daily: {
          habits: nextHabits,
          doneCount: nextHabits.filter((h) => h.done).length,
          totalCount: nextHabits.length,
        },
      };
    });

    const payload = {
      quantity: 1,
      alternativeKey,
      date: data.date,
      clientRequestId,
    };

    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await enqueueOfflineAction(
          `/api/habits/${encodeURIComponent(habit.key)}/log`,
          payload,
          `Log ${habit.label}`
        );
        showToast(`Saved ${habit.label} offline — will sync when online`);
        return;
      }
      const { log } = await logHabit(habit.key, payload);
      await loadDashboard(data.date, { silent: true });
      showToast(`Logged ${habit.label}`, "neutral", async () => {
        await deleteHabitLog(log.id);
        await loadDashboard(data.date, { silent: true });
      });
    } catch (err) {
      if (err instanceof TypeError) {
        await enqueueOfflineAction(
          `/api/habits/${encodeURIComponent(habit.key)}/log`,
          payload,
          `Log ${habit.label}`
        );
        showToast(`Saved ${habit.label} offline — will sync when online`);
        return;
      }
      await loadDashboard(data.date, { silent: true });
      showToast(err instanceof Error ? err.message : "Could not log habit", "danger");
    }
  }

  async function handleDailyTap(habit: DailyHabitItem) {
    if (habit.done && habit.logs.length > 0) {
      const latest = habit.logs[0]!;
      try {
        await deleteHabitLog(latest.id);
        await loadDashboard(data?.date, { silent: true });
        showToast(`Undid ${habit.label}`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Could not undo", "danger");
      }
      return;
    }

    if (habit.alternatives && habit.alternatives.length > 0) {
      setAltSheetHabit(habit);
      return;
    }

    await handleLogDailyHabit(habit, null);
  }

  async function handleAddWater(amountMl: number) {
    if (!data) return;
    const clientRequestId = crypto.randomUUID();

    setData((prev) =>
      prev
        ? {
            ...prev,
            hydration: {
              ...prev.hydration,
              totalMl: prev.hydration.totalMl + amountMl,
            },
          }
        : prev
    );

    const payload = { amountMl, date: data.date, clientRequestId };
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await enqueueOfflineAction("/api/hydration", payload, `Add ${amountMl} ml water`);
        showToast(`Saved ${amountMl} ml offline — will sync when online`);
        return;
      }
      await logHydration(payload);
      await loadDashboard(data.date, { silent: true });
      showToast(`Added ${amountMl} ml water`);
    } catch (err) {
      if (err instanceof TypeError) {
        await enqueueOfflineAction("/api/hydration", payload, `Add ${amountMl} ml water`);
        showToast(`Saved ${amountMl} ml offline — will sync when online`);
        return;
      }
      await loadDashboard(data.date, { silent: true });
      showToast(err instanceof Error ? err.message : "Could not add water", "danger");
    }
  }

  async function handleUndoLastWater() {
    if (!data || data.hydration.entries.length === 0) return;
    const latest = data.hydration.entries[0]!;
    try {
      await deleteHydration(latest.id);
      await loadDashboard(data.date, { silent: true });
      showToast(`Removed ${latest.amountMl} ml`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not undo water", "danger");
    }
  }

  async function handleSaveWaterPresets(override?: number[]) {
    const rawValues =
      override ??
      presetInputs.map((v) => Math.round(Number(v))).filter((n) => Number.isFinite(n) && n >= 50);
    const cleaned = Array.from(new Set(rawValues.map((n) => Math.max(50, Math.min(2000, n))))).sort(
      (a, b) => a - b
    );
    if (cleaned.length < 2) {
      showToast("Enter at least 2 bottle sizes between 50 and 2000 ml", "danger");
      return;
    }
    setSavingPresets(true);
    try {
      await updateProfile({ waterPresetsMl: cleaned.slice(0, 4) });
      setEditingWaterPresets(false);
      await loadDashboard(data?.date, { silent: true });
      showToast(`Water buttons updated (${cleaned.slice(0, 4).join(" / ")} ml)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save bottle sizes", "danger");
    } finally {
      setSavingPresets(false);
    }
  }

  async function handleSetSkipContext(habit: DailyHabitItem, reasonTag: string) {
    if (!data) return;
    try {
      await saveHabitSkipContext(habit.key, { reasonTag, date: data.date });
      setSkipSheetHabit(null);
      await loadDashboard(data.date, { silent: true });
      const lbl = SKIP_REASON_OPTIONS.find((o) => o.tag === reasonTag)?.label ?? reasonTag;
      showToast(`Noted "${lbl}" for ${habit.label}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save note", "danger");
    }
  }

  async function handleClearSkipContext(habit: DailyHabitItem) {
    if (!data) return;
    try {
      await clearHabitSkipContext(habit.key, data.date);
      setSkipSheetHabit(null);
      await loadDashboard(data.date, { silent: true });
      showToast(`Cleared note for ${habit.label}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not clear note", "danger");
    }
  }

  async function handleLogWeekly(key: string, label: string) {
    if (!data) return;
    const clientRequestId = crypto.randomUUID();

    setData((prev) =>
      prev
        ? {
            ...prev,
            weekly: {
              ...prev.weekly,
              habits: prev.weekly.habits.map((h) =>
                h.key === key ? { ...h, count: h.count + 1 } : h
              ),
            },
          }
        : prev
    );

    const payload = {
      quantity: 1,
      date: data.date,
      clientRequestId,
    };

    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await enqueueOfflineAction(
          `/api/habits/${encodeURIComponent(key)}/log`,
          payload,
          `Log ${label}`
        );
        showToast(`Saved ${label} offline — will sync when online`);
        return;
      }
      const { log } = await logHabit(key, payload);
      await loadDashboard(data.date, { silent: true });
      showToast(`Logged ${label}`, "neutral", async () => {
        await deleteHabitLog(log.id);
        await loadDashboard(data.date, { silent: true });
      });
    } catch (err) {
      if (err instanceof TypeError) {
        await enqueueOfflineAction(
          `/api/habits/${encodeURIComponent(key)}/log`,
          payload,
          `Log ${label}`
        );
        showToast(`Saved ${label} offline — will sync when online`);
        return;
      }
      await loadDashboard(data.date, { silent: true });
      showToast(err instanceof Error ? err.message : "Could not log weekly habit", "danger");
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-12 w-2/3" />
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-56 w-full" />
          </div>
          <div className="space-y-4 lg:col-span-5">
            <Skeleton className="h-44 w-full" />
            <Skeleton className="h-44 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <Card className="text-center">
        <p role="alert" className="text-sm text-[var(--danger)]">
          {error}
        </p>
        <Button className="mt-4" onClick={() => void loadDashboard(selectedDate)}>
          Try again
        </Button>
      </Card>
    );
  }

  if (!data) return null;

  const firstName = user.name.split(" ")[0] || user.name;
  const waterTarget = data.hydration.targetMl;
  const todayMessSlots = messMenuData?.todaySlots ?? [];

  return (
    <div className="space-y-6">
      {/* Header: greeting + date switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
            {tr(`Hello, ${firstName}`, `ನಮಸ್ಕಾರ, ${firstName}`, `नमस्ते, ${firstName}`)}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {data.date === data.today
              ? `${tr("Today", "ಇಂದು", "आज")} · ${formatReadableDate(data.date)}`
              : data.date === shiftIsoDate(data.today, -1)
                ? tr("Yesterday", "ನಿನ್ನೆ", "कल")
                : formatDayLabel(data.date, data.today)}
          </p>
        </div>

        <DateNavigator
          date={data.date}
          today={data.today}
          canGoNext={data.canGoNext}
          onChange={(nextDate) => setSelectedDate(nextDate)}
        />
      </div>

      <LifeModeBanner
        activeMode={data.activeLifeMode ?? null}
        date={data.date}
        isEditable={data.isEditable}
        onChanged={() => loadDashboard(data.date, { silent: true })}
        onNotify={(msg, tone) => showToast(msg, tone)}
      />

      {!data.isEditable && (
        <div
          role="status"
          className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]"
        >
          {tr(
            "Viewing read-only — days older than 14 days cannot be edited.",
            "ಓದಲು ಮಾತ್ರ — 14 ದಿನಗಳಿಗಿಂತ ಹಳೆಯ ದಿನಗಳನ್ನು ಬದಲಾಯಿಸಲಾಗುವುದಿಲ್ಲ.",
            "केवल देखने के लिए — 14 दिनों से पुराने दिन संपादित नहीं किए जा सकते।"
          )}
        </div>
      )}

      {/* Spacious 2-column desktop dashboard */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN (Primary Daily Rhythm + PG Menu + Habits) */}
        <div className="space-y-6 lg:col-span-7">
          {/* Daily Rhythm Hero Card */}
          <Card className={highlightChecklist ? "ring-2 ring-[var(--accent)]" : ""}>
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--accent-ink)]">
                  {data.activeLifeMode?.softenTargets
                    ? tr("Gentle rhythm", "ಶಾಂತ ಲಯ", "सौम्य लय")
                    : tr("Daily rhythm", "ದೈನಂದಿನ ಲಯ", "दैनिक लय")}
                </p>
                <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  {data.daily.doneCount === data.daily.totalCount && data.daily.totalCount > 0
                    ? tr(
                        "All daily habits ticked",
                        "ಇಂದಿನ ಎಲ್ಲಾ ಅಭ್ಯಾಸಗಳು ಪೂರ್ಣಗೊಂಡಿವೆ",
                        "आज की सभी दैनिक आदतें पूरी हो गईं"
                      )
                    : tr(
                        `${data.daily.doneCount} of ${data.daily.totalCount} habits done`,
                        `${data.daily.totalCount} ರಲ್ಲಿ ${data.daily.doneCount} ಅಭ್ಯಾಸಗಳು ಪೂರ್ಣ`,
                        `${data.daily.totalCount} में से ${data.daily.doneCount} आदतें पूरी`
                      )}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {data.activeLifeMode?.softenTargets
                    ? tr(
                        `Taking it easy during ${data.activeLifeMode.shortLabel.toLowerCase()} — log whatever helps today.`,
                        `${data.activeLifeMode.shortLabel} ಸಮಯದಲ್ಲಿ ನಿಧಾನವಾಗಿರಿ — ಇಂದು ಸಾಧ್ಯವಾದಷ್ಟನ್ನು ದಾಖಲಿಸಿ.`,
                        `${data.activeLifeMode.shortLabel} के दौरान आराम से चलें — आज जो संभव हो वही लॉग करें।`
                      )
                    : tr(
                        "Steady habits beat perfection — log whatever fits today.",
                        "ಪರಿಪೂರ್ಣತೆಗಿಂತ ನಿರಂತರ ಅಭ್ಯಾಸ ಮುಖ್ಯ — ಇಂದು ಸಾಧ್ಯವಾದದ್ದನ್ನು ದಾಖಲಿಸಿ.",
                        "पूर्णता से बेहतर निरंतरता है — आज जो फिट बैठे वही लॉग करें।"
                      )}
                </p>
              </div>
              <DailyRhythmRing done={data.daily.doneCount} total={data.daily.totalCount} />
            </div>

            <div
              className="mt-4 grid gap-1.5"
              style={{
                gridTemplateColumns: `repeat(${Math.max(1, data.daily.totalCount)}, minmax(0, 1fr))`,
              }}
              aria-label={`${data.daily.doneCount} of ${data.daily.totalCount} daily habits done`}
            >
              {data.daily.habits.map((h) => (
                <div
                  key={h.key}
                  title={`${h.label}: ${h.done ? "Done" : "Not done"}`}
                  className={`h-2 rounded-full transition-colors ${
                    h.done ? "bg-[var(--accent)]" : "bg-[var(--bg-surface-muted)]"
                  }`}
                />
              ))}
            </div>

            {dailyReview && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
                {dailyReview.completed ? (
                  <>
                    <span className="font-medium text-[var(--accent-ink)]">
                      {tr("Today's records reviewed.", "ಇಂದಿನ ದಾಖಲೆ ಪರಿಶೀಲಿಸಲಾಗಿದೆ.", "आज का रिकॉर्ड समीक्षा हो गया।")}
                    </span>
                    {data.isEditable && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={togglingReview}
                        onClick={() => {
                          setTogglingReview(true);
                          void setDailyReview(false, data.date)
                            .then(() => loadDashboard(data.date, { silent: true }))
                            .catch((err) =>
                              showToast(
                                err instanceof Error ? err.message : "Could not update review",
                                "danger"
                              )
                            )
                            .finally(() => setTogglingReview(false));
                        }}
                      >
                        {tr("Reopen", "ಮತ್ತೆ ತೆರೆಯಿರಿ", "फिर से खोलें")}
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <span className="text-[var(--text-secondary)]">
                      {tr(
                        "Daily review · Have you updated today's records?",
                        "ದೈನಂದಿನ ಪರಿಶೀಲನೆ · ಇಂದಿನ ದಾಖಲೆಗಳನ್ನು ನವೀಕರಿಸಿದ್ದೀರಾ?",
                        "दैनिक समीक्षा · क्या आपने आज के रिकॉर्ड अपडेट कर लिए?"
                      )}
                    </span>
                    {data.isEditable && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={togglingReview}
                        onClick={() => {
                          setTogglingReview(true);
                          void setDailyReview(true, data.date)
                            .then(() => loadDashboard(data.date, { silent: true }))
                            .catch((err) =>
                              showToast(
                                err instanceof Error ? err.message : "Could not update review",
                                "danger"
                              )
                            )
                            .finally(() => setTogglingReview(false));
                        }}
                      >
                        {tr("Today's data reviewed", "ಇಂದಿನ ಡೇಟಾ ಪರಿಶೀಲಿಸಲಾಗಿದೆ", "आज का डेटा जाँच लिया")}
                      </Button>
                    )}
                  </>
                )}
              </div>
            )}
          </Card>

          {/* Today's PG Mess Menu Quick-Log Strip */}
          <Card padding="md" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-[var(--accent-ink)]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold">
                  {tr("Today's PG menu", "ಇಂದಿನ PG ಮೆನು", "आज का PG मेन्यू")}
                </h2>
              </div>
              <Link
                to="/meals?tab=menu"
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-ink)] hover:underline"
              >
                {messMenuData?.menu
                  ? tr("Full calendar", "ಪೂರ್ಣ ಕ್ಯಾಲೆಂಡರ್", "पूरा कैलेंडर")
                  : tr("Set up PG menu", "PG ಮೆನು ಹೊಂದಿಸಿ", "PG मेन्यू सेट करें")}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {todayMessSlots.length > 0 ? (
              <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55">
                {todayMessSlots.map((slot) => {
                  const dishSummary = slot.items.map((i) => i.foodName).join(", ");
                  const busy = loggingSlotId === slot.id;
                  return (
                    <div
                      key={slot.id}
                      className="flex flex-col gap-2 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                          {localizeMealType(slot.mealType)} · {dishSummary}
                        </p>
                        <p className="font-metric text-xs text-[var(--text-muted)]">
                          {slot.approxTotals.kcal != null
                            ? tr(
                                `approx. ${slot.approxTotals.kcal} kcal`,
                                `ಅಂದಾಜು ${slot.approxTotals.kcal} kcal`,
                                `लगभग ${slot.approxTotals.kcal} kcal`
                              )
                            : tr("approx. calories unavailable", "ಕ್ಯಾಲೋರಿ ಲಭ್ಯವಿಲ್ಲ", "कैलोरी उपलब्ध नहीं")}
                          {slot.approxTotals.proteinG != null
                            ? tr(
                                ` · ${slot.approxTotals.proteinG}g protein`,
                                ` · ${slot.approxTotals.proteinG}g ಪ್ರೋಟೀನ್`,
                                ` · ${slot.approxTotals.proteinG}g प्रोटीन`
                              )
                            : ""}
                        </p>
                      </div>
                      {data.isEditable && (
                        <Button
                          size="sm"
                          variant={slot.alreadyLogged ? "ghost" : "secondary"}
                          disabled={busy}
                          onClick={() => void handleQuickLogMessSlot(slot)}
                        >
                          {slot.alreadyLogged ? (
                            <>
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              {tr("Logged", "ದಾಖಲಾಗಿದೆ", "लॉग हो गया")}
                            </>
                          ) : busy ? (
                            tr("Logging…", "ದಾಖಲಿಸಲಾಗುತ್ತಿದೆ…", "लॉग हो रहा है…")
                          ) : (
                            tr("I ate this", "ನಾನು ಇದನ್ನು ತಿಂದೆ", "मैंने यह खाया")
                          )}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {tr(
                  "Save your repeating PG or hostel mess menu once to log breakfast, lunch, and dinner in a single tap.",
                  "ತಿಂಡಿ, ಮಧ್ಯಾಹ್ನದ ಊಟ ಮತ್ತು ರಾತ್ರಿಯ ಊಟವನ್ನು ಒಂದೇ ಟ್ಯಾಪ್‌ನಲ್ಲಿ ದಾಖಲಿಸಲು ನಿಮ್ಮ PG ಅಥವಾ ಹಾಸ್ಟೆಲ್ ಮೆಸ್ ಮೆನುವನ್ನು ಒಮ್ಮೆ ಉಳಿಸಿ.",
                  "एक टैप में नाश्ता, लंच और डिनर लॉग करने के लिए अपना PG या हॉस्टल मेस मेन्यू एक बार सेव करें।"
                )}
              </p>
            )}
          </Card>

          {/* Today's checklist */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold">
                {tr("Today's checklist", "ಇಂದಿನ ಅಭ್ಯಾಸ ಪಟ್ಟಿ", "आज की चेकलिस्ट")}
              </h2>
              {data.isEditable && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setManageHabitsOpen(true)}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  {tr("Customize", "ಬದಲಾಯಿಸಿ", "कस्टमाइज़")}
                </Button>
              )}
            </div>
            {data.daily.habits.length === 0 ? (
              <EmptyState
                title={tr("No daily habits active", "ಯಾವುದೇ ದೈನಂದಿನ ಅಭ್ಯಾಸ ಸಕ್ರಿಯವಾಗಿಲ್ಲ", "कोई दैनिक आदत सक्रिय नहीं है")}
                description={tr(
                  "Add a custom habit or restore defaults to build your checklist.",
                  "ನಿಮ್ಮ ಪಟ್ಟಿಯನ್ನು ರಚಿಸಲು ಹೊಸ ಅಭ್ಯಾಸ ಸೇರಿಸಿ ಅಥವಾ ಡೀಫಾಲ್ಟ್‌ಗಳನ್ನು ಮರುಸ್ಥಾಪಿಸಿ.",
                  "अपनी चेकलिस्ट बनाने के लिए कस्टम आदत जोड़ें या डिफ़ॉल्ट वापस लाएँ।"
                )}
                action={
                  <Button size="sm" onClick={() => setManageHabitsOpen(true)}>
                    {tr("Customize habits", "ಅಭ್ಯಾಸ ಬದಲಾಯಿಸಿ", "आदतें बदलें")}
                  </Button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {data.daily.habits.map((habit) => {
                  const Icon = HABIT_ICONS[habit.icon] ?? Check;
                  const habitDisplay = localizeHabit(habit.key, habit.label);
                  const statusText =
                    habit.requiredQuantity > 1
                      ? tr(
                          `${habit.loggedQuantity} of ${formatQuantity(habit.requiredQuantity, "servings")}`,
                          `${habit.loggedQuantity} / ${habit.requiredQuantity} ಸೇವನೆ`,
                          `${habit.loggedQuantity} / ${habit.requiredQuantity} सर्विंग`
                        )
                      : habit.done
                        ? tr("Done", "ಪೂರ್ಣ", "पूर्ण")
                        : habit.skipContext
                          ? habit.skipContext.reasonLabel
                          : tr("Tap to log", "ದಾಖಲಿಸಲು ಒತ್ತಿ", "लॉग करने के लिए टैप करें");

                  return (
                    <div
                      key={habit.key}
                      className={`flex min-h-[64px] w-full items-center justify-between gap-2 rounded-[var(--radius-card)] border p-2 transition ${
                        habit.done
                          ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                          : habit.skipContext
                            ? "border-[var(--border-strong)] bg-[var(--bg-surface-muted)]/60"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!data.isEditable}
                        onClick={() => void handleDailyTap(habit)}
                        aria-pressed={habit.done}
                        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-default disabled:opacity-75"
                      >
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                            habit.done
                              ? "bg-[var(--accent)] text-white"
                              : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                          }`}
                        >
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold">{habitDisplay}</div>
                          <div className="font-metric flex items-center gap-1 text-xs text-[var(--text-secondary)]">
                            {habit.skipContext && !habit.done && (
                              <Tag className="h-3 w-3 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                            )}
                            <span className="truncate">{statusText}</span>
                          </div>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5 pr-1">
                        {!habit.done && data.isEditable && (
                          <button
                            type="button"
                            onClick={() => setSkipSheetHabit(habit)}
                            aria-label={`Add context note for ${habitDisplay}`}
                            title={habit.skipContext ? `Note: ${habit.skipContext.reasonLabel}` : "Add optional note"}
                            className={`rounded-lg px-2 py-1 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                              habit.skipContext
                                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs"
                                : "text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            {habit.skipContext ? tr("Edit", "ತಿದ್ದುಪಡಿ", "बदलें") : tr("Note", "ಟಿಪ್ಪಣಿ", "नोट")}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!data.isEditable}
                          onClick={() => void handleDailyTap(habit)}
                          aria-label={habit.done ? `Undo ${habitDisplay}` : `Log ${habitDisplay}`}
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition ${
                            habit.done
                              ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                              : "border-[var(--border-strong)] hover:border-[var(--accent)]"
                          }`}
                        >
                          {habit.done && <Check className="h-4 w-4" aria-hidden="true" />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* This week */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold">
                {tr("This week", "ಈ ವಾರ", "इस सप्ताह")}
              </h2>
              <span className="font-metric text-xs text-[var(--text-muted)]">
                {formatReadableDate(data.weekly.weekStart)} –{" "}
                {formatReadableDate(data.weekly.weekEnd)}
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {data.weekly.habits.map((habit) => {
                const Icon = HABIT_ICONS[habit.icon] ?? Check;
                const weeklyLabel = localizeHabit(habit.key, habit.label);
                return (
                  <Card key={habit.key} padding="sm">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">{weeklyLabel}</div>
                          <div className="font-metric text-xs text-[var(--text-secondary)]">
                            {tr(
                              `${habit.count} of ${formatQuantity(habit.targetCount, "days")}`,
                              `${habit.count} / ${habit.targetCount} ದಿನಗಳು`,
                              `${habit.count} / ${habit.targetCount} दिन`
                            )}
                          </div>
                        </div>
                      </div>

                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={!data.isEditable}
                        onClick={() => void handleLogWeekly(habit.key, weeklyLabel)}
                        aria-label={`Log ${weeklyLabel}`}
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />1
                      </Button>
                    </div>
                    <div className="mt-2.5">
                      <ProgressBar
                        value={habit.count}
                        max={habit.targetCount}
                        label={`${weeklyLabel} weekly progress`}
                      />
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>

          {/* Last 7 days grid */}
          <Card>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-base font-semibold">
                {tr("Last 7 days", "ಕಳೆದ 7 ದಿನಗಳು", "पिछले 7 दिन")}
              </h2>
              <span className="text-xs text-[var(--text-muted)]">
                {tr("Daily habits", "ದೈನಂದಿನ ಅಭ್ಯಾಸಗಳು", "दैनिक आदतें")}
              </span>
            </div>

            <div className="mt-4 space-y-2.5 overflow-x-auto">
              <div className="grid grid-cols-[1fr_repeat(7,28px)] items-center gap-1.5 text-center text-[11px] font-medium text-[var(--text-muted)]">
                <span className="text-left">{tr("Habit", "ಅಭ್ಯಾಸ", "आदत")}</span>
                {data.sevenDayGrid.dates.map((d) => (
                  <span key={d} title={d}>
                    {shortWeekday(d)}
                  </span>
                ))}
              </div>

              {data.sevenDayGrid.rows.map((row) => (
                <div
                  key={row.key}
                  className="grid grid-cols-[1fr_repeat(7,28px)] items-center gap-1.5"
                >
                  <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                    {localizeHabit(row.key, row.label)}
                  </span>
                  {row.days.map((cell) => (
                    <span
                      key={cell.date}
                      title={`${localizeHabit(row.key, row.label)} on ${cell.date}: ${cell.quantity}/${cell.requiredQuantity}`}
                      className={`mx-auto h-5 w-5 rounded-md border transition-colors ${
                        cell.done
                          ? "border-[var(--accent)] bg-[var(--accent)]"
                          : cell.quantity > 0
                            ? "border-[var(--secondary)] bg-[var(--secondary-soft)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]"
                      }`}
                    />
                  ))}
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* RIGHT COLUMN (Nutrition + Eat Next + Water + Health/Supplements/Workouts) */}
        <div className="space-y-6 lg:col-span-5">
          {/* Nutrition summary + Log a meal */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <h2 className="font-display text-base font-semibold">
                  {tr("Nutrition", "ಪೋಷಕಾಂಶ", "पोषण")}
                </h2>
                <span className="font-metric text-xs text-[var(--text-muted)]">
                  {tr("approx.", "ಅಂದಾಜು", "लगभग")}
                </span>
              </div>
              {data.isEditable && (
                <Button
                  size="sm"
                  onClick={() => {
                    setMealDraftPrefill(null);
                    setMealSheetOpen(true);
                  }}
                >
                  <UtensilsCrossed className="h-3.5 w-3.5" aria-hidden="true" />
                  {tr("Log a meal", "ಆಹಾರ ಸೇರಿಸಿ", "भोजन लॉग करें")}
                </Button>
              )}
            </div>

            <div className="mt-4 space-y-3">
              {(() => {
                const t = mealsData?.dayTotals.totals ?? {};
                const protein = Number(t.protein ?? 0);
                const fibre = Number(t.fibre ?? 0);
                const kcal = Number(t.kcal ?? 0);
                const proteinMax = mealsData?.targets?.proteinG ?? mealsData?.proteinTarget ?? 60;
                const fibreMax = mealsData?.targets?.fibreG ?? 25;
                const kcalMax = mealsData?.targets?.kcal ?? 2000;

                return (
                  <>
                    <div>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-medium">{tr("Protein", "ಪ್ರೋಟೀನ್", "प्रोटीन")}</span>
                        <span className="font-metric text-[var(--text-secondary)]">
                          {protein} / {proteinMax} g
                        </span>
                      </div>
                      <ProgressBar value={protein} max={proteinMax} label="Protein approx." />
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-medium">{tr("Fibre", "ನಾರು (Fibre)", "फाइबर")}</span>
                        <span className="font-metric text-[var(--text-secondary)]">
                          {fibre} / {fibreMax} g
                        </span>
                      </div>
                      <ProgressBar value={fibre} max={fibreMax} label="Fibre approx." />
                    </div>

                    <div>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-medium">{tr("Energy", "ಕ್ಯಾಲೋರಿ (Energy)", "ऊर्जा (कैलोरी)")}</span>
                        <span className="font-metric text-[var(--text-secondary)]">
                          {Math.round(kcal)} / {Math.round(kcalMax)} kcal
                        </span>
                      </div>
                      <ProgressBar value={kcal} max={kcalMax} label="Energy approx." />
                    </div>
                  </>
                );
              })()}
            </div>
          </Card>

          {/* Compact Rule-Based Eat Next Helper */}
          <EatNextCard
            date={data.date}
            compact
            refreshKey={eatNextRefreshKey}
            isEditable={data.isEditable}
            onLogSuggestion={(draft) => {
              setMealDraftPrefill(draft);
              setMealSheetOpen(true);
            }}
            onLogged={() => void loadDashboard(data.date, { silent: true })}
            onNotify={(msg, tone) => showToast(msg, tone)}
          />

          {/* Water */}
          <Card>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-ink)]">
                  <Droplets className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-base font-semibold">
                    {tr("Water", "ನೀರು", "पानी")}
                  </h2>
                  <p className="font-metric text-xs text-[var(--text-secondary)]">
                    {waterTarget
                      ? `${data.hydration.totalMl} / ${waterTarget} ml`
                      : tr(`${data.hydration.totalMl} ml logged`, `${data.hydration.totalMl} ml ದಾಖಲಾಗಿದೆ`, `${data.hydration.totalMl} ml लॉग किया`)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                {data.hydration.entries.length > 0 && data.isEditable && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleUndoLastWater()}
                    aria-label="Undo last water entry"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    {tr("Undo", "ರದ್ದು", "वापस")}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const current = data.hydration.presetsMl?.length
                      ? data.hydration.presetsMl
                      : [250, 500, 750];
                    setPresetInputs([
                      String(current[0] ?? 250),
                      String(current[1] ?? 500),
                      String(current[2] ?? 750),
                    ]);
                    setEditingWaterPresets((v) => !v);
                  }}
                  aria-label="Customize water bottle presets"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  {tr("Bottles", "ಬಾಟಲಿಗಳು", "बोतलें")}
                </Button>
              </div>
            </div>

            <div className="mt-3">
              <ProgressBar
                value={data.hydration.totalMl}
                max={waterTarget ?? 2000}
                label="Daily water intake"
              />
            </div>

            {editingWaterPresets ? (
              <div className="mt-3.5 space-y-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--text-primary)]">
                    Your bottle sizes (ml)
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleSaveWaterPresets([250, 750, 1000])}
                    className="text-[11px] font-medium text-[var(--accent-ink)] hover:underline"
                  >
                    1 L bottle set
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {([0, 1, 2] as const).map((idx) => (
                    <NumberField
                      key={idx}
                      id={`water-preset-${idx}`}
                      label={`Size ${idx + 1}`}
                      value={presetInputs[idx]}
                      onValueChange={(val) => {
                        const next: [string, string, string] = [...presetInputs];
                        next[idx] = val;
                        setPresetInputs(next);
                      }}
                      integerOnly
                    />
                  ))}
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditingWaterPresets(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    loading={savingPresets}
                    onClick={() => void handleSaveWaterPresets()}
                  >
                    Save bottles
                  </Button>
                </div>
              </div>
            ) : (
              <div
                className="mt-3.5 grid gap-2"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(
                    2,
                    (data.hydration.presetsMl?.length ? data.hydration.presetsMl : [250, 500, 750])
                      .length
                  )}, minmax(0, 1fr))`,
                }}
              >
                {(data.hydration.presetsMl?.length
                  ? data.hydration.presetsMl
                  : [250, 500, 750]
                ).map((ml) => (
                  <Button
                    key={ml}
                    variant="secondary"
                    size="sm"
                    disabled={!data.isEditable}
                    onClick={() => void handleAddWater(ml)}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {ml >= 1000 && ml % 1000 === 0 ? `${ml / 1000} L` : `${ml} ml`}
                  </Button>
                ))}
              </div>
            )}
          </Card>

          {/* Pantry Alerts — only when alerts exist */}
          {pantryAlerts.length > 0 && (
            <Card>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold">
                  {tr("Pantry alerts", "ದಾಸ್ತಾನು ಎಚ್ಚರಿಕೆಗಳು", "पैंट्री अलर्ट")}
                </h2>
                <Link
                  to="/pantry"
                  className="text-xs font-medium text-[var(--accent-ink)] hover:underline"
                >
                  {tr("Open pantry", "ದಾಸ್ತಾನು ತೆರೆಯಿರಿ", "पैंट्री खोलें")}
                </Link>
              </div>
              <ul className="mt-2.5 divide-y divide-[var(--border-subtle)] text-xs">
                {pantryAlerts.slice(0, 4).map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {item.name}
                    </span>
                    <span className="shrink-0 font-medium text-[var(--amber-ink)]">
                      {item.alerts.expired
                        ? tr("Expired", "ಅವಧಿ ಮುಗಿದಿದೆ", "एक्सपायर हो गया")
                        : item.alerts.expiringSoon
                          ? tr("Expiring soon", "ಶೀಘ್ರದಲ್ಲಿ ಮುಗಿಯುತ್ತದೆ", "जल्द एक्सपायर")
                          : tr("Low stock", "ಕಡಿಮೆ ದಾಸ್ತಾನು", "कम स्टॉक")}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Compact Health Summary */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold">
                {tr("Health", "ಆರೋಗ್ಯ", "स्वास्थ्य")}
              </h2>
              <Link
                to="/health?tab=checkin"
                className="text-xs font-medium text-[var(--accent-ink)] hover:underline"
              >
                {healthSummary?.checkinToday
                  ? tr("Edit check-in", "ಚೆಕ್-ಇನ್ ಬದಲಿಸಿ", "चेक-इन बदलें")
                  : tr("Daily check-in", "ದೈನಂದಿನ ಚೆಕ್-ಇನ್", "दैनिक चेक-इन")}
              </Link>
            </div>

            {healthSummary &&
            (healthSummary.latestWeightKg !== null ||
              healthSummary.lastSleepMinutes !== null ||
              healthSummary.outdoorMinutesToday !== null ||
              healthSummary.checkinToday !== null) ? (
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                {healthSummary.latestWeightKg !== null && (
                  <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 p-2.5">
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {tr("Weight", "ತೂಕ", "वजन")}
                    </div>
                    <div className="font-metric text-sm font-semibold">
                      {healthSummary.latestWeightKg} kg
                    </div>
                    {healthSummary.weeklyAvgWeightKg !== null && (
                      <div className="font-metric text-[11px] text-[var(--text-muted)]">
                        {tr("Wk avg", "ವಾರದ ಸರಾಸರಿ", "साप्ताहिक औसत")} {healthSummary.weeklyAvgWeightKg} kg
                      </div>
                    )}
                  </div>
                )}
                {healthSummary.lastSleepMinutes !== null && (
                  <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 p-2.5">
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {tr("Sleep", "ನಿದ್ರೆ", "नींद")}
                    </div>
                    <div className="font-metric text-sm font-semibold">
                      {Math.floor(healthSummary.lastSleepMinutes / 60)}h{" "}
                      {healthSummary.lastSleepMinutes % 60}m
                    </div>
                  </div>
                )}
                {healthSummary.outdoorMinutesToday !== null && (
                  <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 p-2.5">
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {tr("Outdoor", "ಹೊರಾಂಗಣ", "बाहरी समय")}
                    </div>
                    <div className="font-metric text-sm font-semibold">
                      {healthSummary.outdoorMinutesToday} {tr("min", "ನಿಮಿಷ", "मिनट")}
                    </div>
                  </div>
                )}
                {healthSummary.checkinToday && (
                  <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 p-2.5">
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {tr("Check-in", "ಚೆಕ್-ಇನ್", "चेक-इन")}
                    </div>
                    <div className="font-metric text-sm font-semibold">
                      {tr("Energy", "ಶಕ್ತಿ", "ऊर्जा")} {healthSummary.checkinToday.energy}/5
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-2 text-xs text-[var(--text-secondary)]">
                {tr(
                  "Log weight, sleep, outdoor time, or a check-in on the Health tab.",
                  "ಆರೋಗ್ಯ ಟ್ಯಾಬ್‌ನಲ್ಲಿ ತೂಕ, ನಿದ್ರೆ, ಬಿಸಿಲು ಅಥವಾ ಚೆಕ್-ಇನ್ ದಾಖಲಿಸಿ.",
                  "स्वास्थ्य टैब में वजन, नींद, बाहरी समय या चेक-इन लॉग करें।"
                )}
              </p>
            )}
          </Card>

          {/* Compact Supplements & Fitness */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1">
            <Card>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold">
                  {tr("Supplements", "ಪೂರಕಗಳು", "सप्लीमेंट्स")}
                </h2>
                <Link
                  to="/supplements"
                  className="text-xs font-medium text-[var(--accent-ink)] hover:underline"
                >
                  {tr("Manage", "ನಿರ್ವಹಿಸಿ", "प्रबंधित करें")}
                </Link>
              </div>
              {suppsDash && suppsDash.todayDoses.length > 0 ? (
                <div className="mt-2.5 space-y-2">
                  <div className="font-metric text-xs text-[var(--text-secondary)]">
                    {tr(
                      `${suppsDash.todayDoses.filter((d) => d.status === "TAKEN").length} of ${suppsDash.todayDoses.length} scheduled doses taken`,
                      `${suppsDash.todayDoses.length} ರಲ್ಲಿ ${suppsDash.todayDoses.filter((d) => d.status === "TAKEN").length} ಡೋಸ್ ತೆಗೆದುಕೊಳ್ಳಲಾಗಿದೆ`,
                      `${suppsDash.todayDoses.length} में से ${suppsDash.todayDoses.filter((d) => d.status === "TAKEN").length} खुराक ली गई`
                    )}
                  </div>
                  {suppsDash.todayDoses
                    .filter((d) => d.status === "PENDING")
                    .slice(0, 2)
                    .map((dose) => (
                      <div
                        key={dose.scheduleId}
                        className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 px-3 py-2 text-xs"
                      >
                        <span className="truncate font-medium">
                          {dose.supplementName} · {dose.scheduledTime}
                        </span>
                        {data.isEditable && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              void createSupplementIntake({
                                supplementId: dose.supplementId,
                                scheduleId: dose.scheduleId,
                                quantity: dose.doseQuantity,
                                unit: dose.doseUnit,
                                date: data.date,
                                status: "TAKEN",
                                clientRequestId: crypto.randomUUID(),
                              })
                                .then(() => loadDashboard(data.date, { silent: true }))
                                .catch((err) =>
                                  showToast(
                                    err instanceof Error ? err.message : "Could not log supplement",
                                    "danger"
                                  )
                                )
                            }
                          >
                            {tr("Take", "ತೆಗೆದುಕೊಳ್ಳಿ", "लिया")}
                          </Button>
                        )}
                      </div>
                    ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  {tr("No scheduled doses today.", "ಇಂದು ನಿಗದಿತ ಡೋಸ್ ಇಲ್ಲ.", "आज कोई निर्धारित खुराक नहीं है।")}
                </p>
              )}
            </Card>

            <Card>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold">
                  {tr("Fitness", "ವ್ಯಾಯಾಮ", "फिटनेस")}
                </h2>
                {data.isEditable && (
                  <Button size="sm" variant="secondary" onClick={() => setWorkoutSheetOpen(true)}>
                    <Dumbbell className="h-3.5 w-3.5" aria-hidden="true" />
                    {tr("Log workout", "ವ್ಯಾಯಾಮ ದಾಖಲಿಸಿ", "वर्कआउट लॉग करें")}
                  </Button>
                )}
              </div>
              {workoutsDash ? (
                <div className="mt-2.5 space-y-1.5 text-xs text-[var(--text-secondary)]">
                  <div>
                    {tr("Today:", "ಇಂದು:", "आज:")}{" "}
                    <span className="font-medium text-[var(--text-primary)]">
                      {workoutsDash.todayWorkouts.length > 0
                        ? workoutsDash.todayWorkouts
                            .map((w) => WORKOUT_CATEGORY_LABELS[w.category])
                            .join(", ")
                        : tr("No workout logged", "ಯಾವುದೇ ವ್ಯಾಯಾಮ ದಾಖಲಾಗಿಲ್ಲ", "कोई वर्कआउट लॉग नहीं")}
                    </span>
                  </div>
                  <div>
                    {tr("Weekly strength:", "ವಾರದ ಶಕ್ತಿ ವ್ಯಾಯಾಮ:", "साप्ताहिक स्ट्रेंथ:")}{" "}
                    <span className="font-metric font-semibold text-[var(--accent-ink)]">
                      {workoutsDash.weeklySummary.strengthSessions} /{" "}
                      {workoutsDash.weeklySummary.strengthTarget}
                    </span>
                  </div>
                  <Link
                    to="/workouts"
                    className="inline-block pt-1 font-medium text-[var(--accent-ink)] hover:underline"
                  >
                    {tr("View workouts", "ವ್ಯಾಯಾಮಗಳನ್ನು ನೋಡಿ", "वर्कआउट देखें")}
                  </Link>
                </div>
              ) : (
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  {tr(
                    "Log a workout to track weekly strength progress.",
                    "ವಾರದ ಶಕ್ತಿ ಪ್ರಗತಿಯನ್ನು ನೋಡಲು ವ್ಯಾಯಾಮ ದಾಖಲಿಸಿ.",
                    "साप्ताहिक स्ट्रेंथ प्रगति ट्रैक करने के लिए वर्कआउट लॉग करें।"
                  )}
                </p>
              )}
            </Card>
          </div>
        </div>
      </div>

      {/* Alternatives Sheet (e.g. Protein) */}
      <Sheet
        open={Boolean(altSheetHabit)}
        onClose={() => setAltSheetHabit(null)}
        title={altSheetHabit ? `Log ${altSheetHabit.label}` : "Log habit"}
      >
        {altSheetHabit && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--text-secondary)]">
              Pick what counted, or skip details to log right away.
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(altSheetHabit.alternatives ?? []).map((alt) => (
                <Chip
                  key={alt.key}
                  selected={false}
                  onClick={() => {
                    const target = altSheetHabit;
                    setAltSheetHabit(null);
                    void handleLogDailyHabit(target, alt.key);
                  }}
                >
                  {alt.label}
                </Chip>
              ))}
            </div>
            <Button
              variant="ghost"
              className="w-full"
              onClick={() => {
                const target = altSheetHabit;
                setAltSheetHabit(null);
                void handleLogDailyHabit(target, null);
              }}
            >
              Skip details
            </Button>
          </div>
        )}
      </Sheet>

      {/* Neutral Skip Context Sheet */}
      <Sheet
        open={Boolean(skipSheetHabit)}
        onClose={() => setSkipSheetHabit(null)}
        title={skipSheetHabit ? `Context for ${skipSheetHabit.label}` : "Habit context"}
      >
        {skipSheetHabit && (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Optional neutral tag — helps your weekly review spot real-life bottlenecks (like PG
              menu gaps or stockouts) without any guilt.
            </p>
            <div className="grid grid-cols-2 gap-2">
              {SKIP_REASON_OPTIONS.map((opt) => (
                <Chip
                  key={opt.tag}
                  selected={skipSheetHabit.skipContext?.reasonTag === opt.tag}
                  onClick={() => void handleSetSkipContext(skipSheetHabit, opt.tag)}
                >
                  {opt.label}
                </Chip>
              ))}
            </div>
            {skipSheetHabit.skipContext && (
              <Button
                variant="ghost"
                className="w-full"
                onClick={() => void handleClearSkipContext(skipSheetHabit)}
              >
                Clear note
              </Button>
            )}
          </div>
        )}
      </Sheet>

      <ManageHabitsSheet
        open={manageHabitsOpen}
        onClose={() => setManageHabitsOpen(false)}
        allHabits={data.allHabits ?? []}
        onChanged={() => loadDashboard(data.date, { silent: true })}
        onNotify={(msg, tone) => showToast(msg, tone)}
      />

      <LogMealSheet
        open={mealSheetOpen}
        onClose={() => {
          setMealSheetOpen(false);
          setMealDraftPrefill(null);
        }}
        date={data.date}
        initialDraft={mealDraftPrefill}
        onSaved={() => void loadDashboard(data.date, { silent: true })}
      />

      <LogWorkoutSheet
        open={workoutSheetOpen}
        onClose={() => setWorkoutSheetOpen(false)}
        date={data.date}
        onSaved={() => void loadDashboard(data.date, { silent: true })}
      />

      {/* Undo Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium shadow-lg sm:bottom-6"
        >
          <span
            className={
              toast.tone === "danger" ? "text-[var(--danger)]" : "text-[var(--text-primary)]"
            }
          >
            {toast.message}
          </span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.undo;
                setToast(null);
                if (fn) void fn();
              }}
              className="font-semibold text-[var(--accent-ink)] underline underline-offset-2"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default HomePage;
