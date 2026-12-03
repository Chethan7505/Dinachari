import {
  Apple,
  Bean,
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
  Utensils,
  UtensilsCrossed,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { LogMealSheet } from "../components/LogMealSheet";
import { LogWorkoutSheet } from "../components/LogWorkoutSheet";
import {
  Badge,
  Button,
  Card,
  Chip,
  DateNavigator,
  EmptyState,
  ProgressBar,
  Sheet,
  Skeleton,
} from "../components/ui";
import {
  createSupplementIntake,
  deleteHabitLog,
  deleteHydration,
  fetchHomeSummary,
  logHabit,
  logHydration,
  setDailyReview,
  WORKOUT_CATEGORY_LABELS,
  type AuthUser,
  type DailyHabitItem,
  type DailyReviewResponse,
  type DashboardResponse,
  type HealthSummaryResponse,
  type HomeSummaryResponse,
} from "../lib/api";
import { formatQuantity, formatReadableDate } from "../lib/format";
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

export function HomePage({ user }: { user: AuthUser }) {
  const [searchParams] = useSearchParams();
  const highlightChecklist = searchParams.get("highlight") === "checklist";

  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [mealsData, setMealsData] = useState<HomeSummaryResponse["mealsSummary"] | null>(null);
  const [healthSummary, setHealthSummary] = useState<HealthSummaryResponse | null>(null);
  const [suppsDash, setSuppsDash] = useState<HomeSummaryResponse["supplementsSummary"] | null>(null);
  const [workoutsDash, setWorkoutsDash] = useState<HomeSummaryResponse["workoutsSummary"] | null>(null);
  const [dailyReview, setDailyReviewState] = useState<DailyReviewResponse | null>(null);
  const [pantryAlerts, setPantryAlerts] = useState<HomeSummaryResponse["pantryAlerts"]>([]);
  const [togglingReview, setTogglingReview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [altSheetHabit, setAltSheetHabit] = useState<DailyHabitItem | null>(null);
  const [mealSheetOpen, setMealSheetOpen] = useState(false);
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
      const summary = await fetchHomeSummary(date);
      setData(summary.dashboard);
      setMealsData(summary.mealsSummary);
      setHealthSummary(summary.healthSummary);
      setSuppsDash(summary.supplementsSummary);
      setWorkoutsDash(summary.workoutsSummary);
      setDailyReviewState(summary.dailyReview);
      setPantryAlerts(summary.pantryAlerts);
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

  async function handleLogDailyHabit(habit: DailyHabitItem, alternativeKey: string | null) {
    if (!data) return;
    const clientRequestId = crypto.randomUUID();

    // Optimistic update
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
      showToast(
        err instanceof Error ? err.message : "Could not log habit",
        "danger"
      );
    }
  }

  async function handleDailyTap(habit: DailyHabitItem) {
    if (habit.done && habit.logs.length > 0) {
      // Undo latest log for this habit on this date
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

    // Optimistic update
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
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-40 w-full" />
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

  return (
    <div className="space-y-6">
      {/* Header: greeting + date switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Hello, {firstName}</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {formatDayLabel(data.date, data.today)}
            {data.date === data.today ? ` · ${formatReadableDate(data.date)}` : ""}
          </p>
        </div>

        <DateNavigator
          date={data.date}
          today={data.today}
          canGoNext={data.canGoNext}
          onChange={(nextDate) => setSelectedDate(nextDate)}
        />
      </div>

      {!data.isEditable && (
        <div
          role="status"
          className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]"
        >
          Viewing read-only — days older than 14 days cannot be edited.
        </div>
      )}

      {/* Segmented daily progress (no combined percentage or health score) */}
      <Card className={highlightChecklist ? "ring-2 ring-[var(--accent)]" : ""}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Today&apos;s progress</h2>
          <span className="text-sm font-semibold text-[var(--accent-ink)]">
            {data.daily.doneCount} of {data.daily.totalCount} done
          </span>
        </div>

        <div
          className="mt-3 grid gap-1.5"
          style={{
            gridTemplateColumns: `repeat(${Math.max(1, data.daily.totalCount)}, minmax(0, 1fr))`,
          }}
          aria-label={`${data.daily.doneCount} of ${data.daily.totalCount} daily habits done`}
        >
          {data.daily.habits.map((h) => (
            <div
              key={h.key}
              title={`${h.label}: ${h.done ? "Done" : "Not done"}`}
              className={`h-2.5 rounded-full transition-colors ${
                h.done ? "bg-[var(--accent)]" : "bg-[var(--bg-surface-muted)]"
              }`}
            />
          ))}
        </div>

        {/* Daily review completion */}
        {dailyReview && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
            {dailyReview.completed ? (
              <>
                <span className="font-medium text-[var(--accent-ink)]">
                  Today&apos;s records reviewed.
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
                    Reopen
                  </Button>
                )}
              </>
            ) : (
              <>
                <span className="text-[var(--text-secondary)]">
                  Daily review · Have you updated today&apos;s records?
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
                    Today&apos;s data reviewed
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </Card>

      {/* Nutrition summary + Log a meal */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold">Nutrition</h2>
            <Badge tone="neutral">approx.</Badge>
          </div>
          {data.isEditable && (
            <Button size="sm" onClick={() => setMealSheetOpen(true)}>
              <UtensilsCrossed className="h-3.5 w-3.5" aria-hidden="true" />
              Log a meal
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
                    <span className="font-medium">Protein (approx.)</span>
                    <span className="text-[var(--text-secondary)]">
                      {protein} / {proteinMax} g
                    </span>
                  </div>
                  <ProgressBar value={protein} max={proteinMax} label="Protein approx." />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium">Fibre (approx.)</span>
                    <span className="text-[var(--text-secondary)]">
                      {fibre} / {fibreMax} g
                    </span>
                  </div>
                  <ProgressBar value={fibre} max={fibreMax} label="Fibre approx." />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-medium">Energy (approx.)</span>
                    <span className="text-[var(--text-secondary)]">
                      {Math.round(kcal)} / {Math.round(kcalMax)} kcal
                    </span>
                  </div>
                  <ProgressBar value={kcal} max={kcalMax} label="Energy approx." />
                </div>
              </>
            );
          })()}
        </div>

        {mealsData?.proteinGap &&
          mealsData.proteinGap.gapG > 0 &&
          mealsData.proteinGap.options.length > 0 && (
            <div className="mt-4 rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
              <div className="text-xs font-semibold">
                {mealsData.proteinGap.gapG} g protein remaining today
              </div>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Options to close the gap:{" "}
                {mealsData.proteinGap.options
                  .map((o) => `${o.foodName} (~${o.quantityLabel})`)
                  .join(" · ")}
              </p>
            </div>
          )}
      </Card>

      {/* Compact Health summary card — shows only what exists */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Health</h2>
          <Link
            to="/health?tab=checkin"
            className="text-xs font-semibold text-[var(--accent-ink)] underline underline-offset-2"
          >
            {healthSummary?.checkinToday ? "Edit check-in" : "Daily check-in"}
          </Link>
        </div>

        {healthSummary &&
        (healthSummary.latestWeightKg !== null ||
          healthSummary.lastSleepMinutes !== null ||
          healthSummary.outdoorMinutesToday !== null ||
          healthSummary.checkinToday !== null) ? (
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {healthSummary.latestWeightKg !== null && (
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                <div className="text-[11px] text-[var(--text-secondary)]">Weight</div>
                <div className="text-sm font-semibold">{healthSummary.latestWeightKg} kg</div>
                {healthSummary.weeklyAvgWeightKg !== null && (
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Wk avg {healthSummary.weeklyAvgWeightKg} kg
                  </div>
                )}
              </div>
            )}
            {healthSummary.lastSleepMinutes !== null && (
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                <div className="text-[11px] text-[var(--text-secondary)]">Sleep</div>
                <div className="text-sm font-semibold">
                  {Math.floor(healthSummary.lastSleepMinutes / 60)}h {healthSummary.lastSleepMinutes % 60}m
                </div>
              </div>
            )}
            {healthSummary.outdoorMinutesToday !== null && (
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                <div className="text-[11px] text-[var(--text-secondary)]">Outdoor</div>
                <div className="text-sm font-semibold">{healthSummary.outdoorMinutesToday} min</div>
              </div>
            )}
            {healthSummary.checkinToday && (
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                <div className="text-[11px] text-[var(--text-secondary)]">Check-in</div>
                <div className="text-sm font-semibold">
                  Energy {healthSummary.checkinToday.energy}/5
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
            Log weight, sleep, outdoor time, or a check-in on the Health tab.
          </p>
        )}
      </Card>

      {/* Pantry low-stock / expiring-soon alerts — shown only when alerts exist */}
      {pantryAlerts.length > 0 && (
        <Card>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Pantry alerts</h2>
            <Link
              to="/pantry"
              className="text-xs font-semibold text-[var(--accent-ink)] underline underline-offset-2"
            >
              Open pantry
            </Link>
          </div>
          <ul className="mt-2.5 space-y-1.5 text-xs">
            {pantryAlerts.slice(0, 4).map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] px-3 py-2"
              >
                <span className="font-medium">{item.name}</span>
                <Badge tone="amber">
                  {item.alerts.expired
                    ? "Expired"
                    : item.alerts.expiringSoon
                      ? "Expiring soon"
                      : "Low stock"}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Compact Supplements & Fitness cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Supplements</h2>
            <Link
              to="/supplements"
              className="text-xs font-semibold text-[var(--accent-ink)] underline underline-offset-2"
            >
              Manage
            </Link>
          </div>
          {suppsDash && suppsDash.todayDoses.length > 0 ? (
            <div className="mt-2.5 space-y-2">
              <div className="text-xs text-[var(--text-secondary)]">
                {suppsDash.todayDoses.filter((d) => d.status === "TAKEN").length} of{" "}
                {suppsDash.todayDoses.length} scheduled doses taken
              </div>
              {suppsDash.todayDoses
                .filter((d) => d.status === "PENDING")
                .slice(0, 2)
                .map((dose) => (
                  <div
                    key={dose.scheduleId}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs"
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
                        Take
                      </Button>
                    )}
                  </div>
                ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-[var(--text-secondary)]">
              No scheduled doses today.
            </p>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Fitness</h2>
            {data.isEditable && (
              <Button size="sm" variant="secondary" onClick={() => setWorkoutSheetOpen(true)}>
                <Dumbbell className="h-3.5 w-3.5" aria-hidden="true" />
                Log workout
              </Button>
            )}
          </div>
          {workoutsDash ? (
            <div className="mt-2.5 space-y-1.5 text-xs text-[var(--text-secondary)]">
              <div>
                Today:{" "}
                <span className="font-medium text-[var(--text-primary)]">
                  {workoutsDash.todayWorkouts.length > 0
                    ? workoutsDash.todayWorkouts
                        .map((w) => WORKOUT_CATEGORY_LABELS[w.category])
                        .join(", ")
                    : "No workout logged"}
                </span>
              </div>
              <div>
                Weekly strength:{" "}
                <span className="font-semibold text-[var(--accent-ink)]">
                  {workoutsDash.weeklySummary.strengthSessions} /{" "}
                  {workoutsDash.weeklySummary.strengthTarget}
                </span>
              </div>
              <Link
                to="/workouts"
                className="inline-block pt-1 font-semibold text-[var(--accent-ink)] underline underline-offset-2"
              >
                View workouts
              </Link>
            </div>
          ) : (
            <p className="mt-2 text-xs text-[var(--text-secondary)]">
              Log a workout to track weekly strength progress.
            </p>
          )}
        </Card>
      </div>

      {/* Today's checklist */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold">Today&apos;s checklist</h2>
        {data.daily.habits.length === 0 ? (
          <EmptyState
            title="No daily habits yet"
            description="Tap below to reload your default daily checklist."
            action={
              <Button size="sm" onClick={() => void loadDashboard(data.date)}>
                Reload checklist
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {data.daily.habits.map((habit) => {
              const Icon = HABIT_ICONS[habit.icon] ?? Check;
              const statusText =
                habit.requiredQuantity > 1
                  ? `${habit.loggedQuantity} of ${formatQuantity(habit.requiredQuantity, "servings")}`
                  : habit.done
                    ? "Done"
                    : "Tap to log";

              return (
                <button
                  key={habit.key}
                  type="button"
                  disabled={!data.isEditable}
                  onClick={() => void handleDailyTap(habit)}
                  aria-pressed={habit.done}
                  className={`flex min-h-[64px] w-full items-center justify-between gap-3 rounded-[var(--radius-card)] border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-default disabled:opacity-75 ${
                    habit.done
                      ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        habit.done
                          ? "bg-[var(--accent)] text-white"
                          : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                      }`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <div className="text-sm font-semibold">{habit.label}</div>
                      <div className="text-xs text-[var(--text-secondary)]">{statusText}</div>
                    </div>
                  </div>

                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                      habit.done
                        ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                        : "border-[var(--border-strong)]"
                    }`}
                  >
                    {habit.done && <Check className="h-4 w-4" aria-hidden="true" />}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Water */}
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-ink)]">
              <Droplets className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold">Water</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {waterTarget
                  ? `${data.hydration.totalMl} of ${waterTarget} ml`
                  : `${data.hydration.totalMl} ml logged`}
              </p>
            </div>
          </div>

          {data.hydration.entries.length > 0 && data.isEditable && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleUndoLastWater()}
              aria-label="Undo last water entry"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Undo
            </Button>
          )}
        </div>

        <div className="mt-3">
          <ProgressBar
            value={data.hydration.totalMl}
            max={waterTarget ?? 2000}
            label="Daily water intake"
          />
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {[200, 250, 500].map((ml) => (
            <Button
              key={ml}
              variant="secondary"
              size="sm"
              disabled={!data.isEditable}
              onClick={() => void handleAddWater(ml)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {ml} ml
            </Button>
          ))}
        </div>
      </Card>

      {/* This week */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">This week</h2>
          <span className="text-xs text-[var(--text-muted)]">
            {formatReadableDate(data.weekly.weekStart)} –{" "}
            {formatReadableDate(data.weekly.weekEnd)}
          </span>
        </div>

        <div className="space-y-2.5">
          {data.weekly.habits.map((habit) => {
            const Icon = HABIT_ICONS[habit.icon] ?? Check;
            return (
              <Card key={habit.key} padding="sm">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <div className="text-sm font-medium">{habit.label}</div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        {habit.count} of {formatQuantity(habit.targetCount, "days")}
                      </div>
                    </div>
                  </div>

                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!data.isEditable}
                    onClick={() => void handleLogWeekly(habit.key, habit.label)}
                    aria-label={`Log ${habit.label}`}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />1
                  </Button>
                </div>
                <div className="mt-2.5">
                  <ProgressBar
                    value={habit.count}
                    max={habit.targetCount}
                    label={`${habit.label} weekly progress`}
                  />
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Last 7 days grid */}
      <Card>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Last 7 days</h2>
          <Badge>Daily habits</Badge>
        </div>

        <div className="mt-4 space-y-2.5 overflow-x-auto">
          <div className="grid grid-cols-[1fr_repeat(7,28px)] items-center gap-1.5 text-center text-[11px] font-medium text-[var(--text-muted)]">
            <span className="text-left">Habit</span>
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
                {row.label}
              </span>
              {row.days.map((cell) => (
                <span
                  key={cell.date}
                  title={`${row.label} on ${cell.date}: ${cell.quantity}/${cell.requiredQuantity}`}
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

      <LogMealSheet
        open={mealSheetOpen}
        onClose={() => setMealSheetOpen(false)}
        date={data.date}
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
