import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge, Button, Card, EmptyState, ProgressBar, Skeleton } from "../components/ui";
import {
  EXPENSE_CATEGORY_LABELS,
  fetchAnalyticsExport,
  fetchHealthInsights,
  fetchMealsInsights,
  fetchMonthlyAnalytics,
  fetchWeeklyAnalytics,
  MEAL_TYPE_LABELS,
  type AnalyticsPeriodMode,
  type HealthInsightsResponse,
  type MealsInsightsResponse,
  type MonthlyAnalyticsResponse,
  type WeeklyAnalyticsResponse,
} from "../lib/api";

const LazyAnalyticsReportCharts = lazy(
  () => import("../components/AnalyticsReportCharts")
);

function shortDayLabel(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(d);
}

function shiftIsoDate(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatDelta(val: number | null, unit: string): string | null {
  if (val === null) return null;
  const sign = val > 0 ? "+" : "";
  return `${sign}${val} ${unit} vs prev`;
}

function formatDurationMin(mins: number | null): string {
  if (mins === null) return "—";
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return `${h}h ${m}m`;
}

export function InsightsPage() {
  // Legacy 7-day insights
  const [data, setData] = useState<MealsInsightsResponse | null>(null);
  const [healthData, setHealthData] = useState<HealthInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Phase 6 Weekly / Monthly reports
  const [mode, setMode] = useState<AnalyticsPeriodMode>("weekly");
  const [weekStart, setWeekStart] = useState<string | undefined>(undefined);
  const [month, setMonth] = useState<string | undefined>(undefined);
  const [weeklyReport, setWeeklyReport] = useState<WeeklyAnalyticsResponse | null>(null);
  const [monthlyReport, setMonthlyReport] = useState<MonthlyAnalyticsResponse | null>(null);
  const [reportLoading, setReportLoading] = useState(true);
  const [reportError, setReportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const loadLegacy = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, hRes] = await Promise.all([
        fetchMealsInsights(),
        fetchHealthInsights().catch(() => null),
      ]);
      setData(res);
      setHealthData(hRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load insights");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadReport = useCallback(async () => {
    setReportLoading(true);
    setReportError(null);
    try {
      if (mode === "weekly") {
        const res = await fetchWeeklyAnalytics(weekStart);
        setWeeklyReport(res);
      } else {
        const res = await fetchMonthlyAnalytics(month);
        setMonthlyReport(res);
      }
    } catch (err) {
      setReportError(err instanceof Error ? err.message : "Could not load report");
    } finally {
      setReportLoading(false);
    }
  }, [mode, weekStart, month]);

  useEffect(() => {
    void loadLegacy();
  }, [loadLegacy]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const activeReport = mode === "weekly" ? weeklyReport : monthlyReport;
  const activeSummary = activeReport?.current ?? null;
  const activeDelta = activeReport?.comparison ?? null;
  const canGoNext =
    mode === "weekly"
      ? Boolean(weeklyReport && weeklyReport.bounds.startDate < weeklyReport.currentWeekStart)
      : Boolean(monthlyReport && monthlyReport.bounds.label < monthlyReport.currentMonth);

  function handlePrevPeriod() {
    if (mode === "weekly" && weeklyReport) {
      setWeekStart(shiftIsoDate(weeklyReport.bounds.startDate, -7));
    } else if (mode === "monthly" && monthlyReport) {
      setMonth(shiftMonth(monthlyReport.bounds.label, -1));
    }
  }

  function handleNextPeriod() {
    if (!canGoNext) return;
    if (mode === "weekly" && weeklyReport) {
      setWeekStart(shiftIsoDate(weeklyReport.bounds.startDate, 7));
    } else if (mode === "monthly" && monthlyReport) {
      setMonth(shiftMonth(monthlyReport.bounds.label, 1));
    }
  }

  async function handleExport(format: "json" | "csv") {
    if (!activeReport) return;
    setExporting(true);
    try {
      const dateParam =
        mode === "weekly" ? activeReport.bounds.startDate : activeReport.bounds.label;
      const payload = await fetchAnalyticsExport(mode, dateParam);
      let blob: Blob;
      let filename: string;
      if (format === "json") {
        blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
        filename = `dinachari-${mode}-${dateParam}.json`;
      } else {
        const rows = activeReport.current.dailySeries;
        const header = "date,protein_g,kcal,water_ml,weight_kg,habits_completed,sleep_min,spent_inr";
        const csvLines = rows.map((r) =>
          [
            r.date,
            r.proteinG ?? "",
            r.kcal ?? "",
            r.waterMl,
            r.weightKg ?? "",
            r.habitsCompleted,
            r.sleepMinutes ?? "",
            r.spentInr,
          ].join(",")
        );
        blob = new Blob([[header, ...csvLines].join("\n")], { type: "text/csv;charset=utf-8" });
        filename = `dinachari-${mode}-${dateParam}.csv`;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setReportError(err instanceof Error ? err.message : "Could not export report");
    } finally {
      setExporting(false);
    }
  }

  const hasAnyProtein = data ? data.dailyProtein.some((d) => d.proteinG > 0) : false;
  const proteinChartData = data
    ? data.dailyProtein.map((d) => ({ day: shortDayLabel(d.date), proteinG: d.proteinG }))
    : [];

  const ratingsChartData = data
    ? data.ratingsByMealType.map((r) => ({
        mealType: MEAL_TYPE_LABELS[r.mealType],
        satisfaction: r.avgSatisfaction ?? 0,
        fullness: r.avgFullness ?? 0,
      }))
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Insights &amp; Reports</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Descriptive personal summaries — patterns, not medical advice.
          </p>
        </div>

        {/* Period Switcher + Export */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
            <button
              type="button"
              onClick={() => setMode("weekly")}
              className={`min-h-[36px] rounded-[calc(var(--radius-control)-2px)] px-3 text-xs font-medium transition ${
                mode === "weekly"
                  ? "bg-[var(--accent)] text-white"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Weekly
            </button>
            <button
              type="button"
              onClick={() => setMode("monthly")}
              className={`min-h-[36px] rounded-[calc(var(--radius-control)-2px)] px-3 text-xs font-medium transition ${
                mode === "monthly"
                  ? "bg-[var(--accent)] text-white"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Monthly
            </button>
          </div>

          <Button
            size="sm"
            variant="secondary"
            disabled={!activeReport || exporting}
            onClick={() => void handleExport("json")}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            JSON
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!activeReport || exporting}
            onClick={() => void handleExport("csv")}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            CSV
          </Button>
        </div>
      </div>

      {/* Period Navigator */}
      {activeReport && (
        <div className="flex items-center justify-between rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
          <button
            type="button"
            onClick={handlePrevPeriod}
            aria-label={mode === "weekly" ? "Previous week" : "Previous month"}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full hover:bg-[var(--bg-surface-muted)]"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="text-center">
            <div className="text-sm font-semibold">{activeReport.bounds.label}</div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              Compared with {activeReport.bounds.prevLabel}
            </div>
          </div>
          <button
            type="button"
            onClick={handleNextPeriod}
            disabled={!canGoNext}
            aria-label={mode === "weekly" ? "Next week" : "Next month"}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full hover:bg-[var(--bg-surface-muted)] disabled:opacity-35"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Phase 6 Modular Report */}
      {reportLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      ) : reportError || !activeSummary || !activeDelta ? (
        <Card className="text-center">
          <p role="alert" className="text-sm text-[var(--danger)]">
            {reportError ?? "Could not load period report"}
          </p>
          <Button className="mt-4" onClick={() => void loadReport()}>
            Try again
          </Button>
        </Card>
      ) : (
        <div className="space-y-4">
          {!activeSummary.dataQuality.hasEnoughData && (
            <Card className="border-[var(--amber)]/40 bg-[var(--amber-soft)]">
              <p className="text-xs text-[var(--amber-ink)]">
                Sparse data notice: {activeSummary.dataQuality.activeDays} active day(s) logged in this{" "}
                {mode === "weekly" ? "week" : "month"} (recommended ≥{" "}
                {activeSummary.dataQuality.minDaysRequired} days for clearer patterns).
              </p>
            </Card>
          )}

          {/* 5 Separate Modular Summary Cards */}
          <div className="grid gap-4 md:grid-cols-2">
            {/* 1. Habits & Hydration */}
            <Card>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Habits &amp; Hydration</h2>
                <Badge tone="neutral">
                  {activeSummary.habitsAndHydration.daysWithWaterLogged}/{activeSummary.totalDays} water days
                </Badge>
              </div>
              <div className="mb-3 text-xs text-[var(--text-secondary)]">
                Avg daily water:{" "}
                <span className="font-semibold text-[var(--text-primary)]">
                  {activeSummary.habitsAndHydration.avgDailyWaterMl !== null
                    ? `${activeSummary.habitsAndHydration.avgDailyWaterMl} ml`
                    : "—"}
                </span>
                {activeSummary.habitsAndHydration.waterTargetMl !== null &&
                  ` (target ${activeSummary.habitsAndHydration.waterTargetMl} ml · met ${activeSummary.habitsAndHydration.daysWaterTargetMet}d)`}
                {formatDelta(activeDelta.waterAvgDeltaMl, "ml") && (
                  <span className="ml-1.5 text-[var(--text-muted)]">
                    · {formatDelta(activeDelta.waterAvgDeltaMl, "ml")}
                  </span>
                )}
              </div>
              <div className="space-y-2">
                {activeSummary.habitsAndHydration.dailyHabits.slice(0, 6).map((h) => (
                  <div key={h.key} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span>{h.label}</span>
                      <span className="text-[var(--text-secondary)]">
                        {h.daysCompleted}/{h.totalDays}d ({h.consistencyPct}%)
                      </span>
                    </div>
                    <ProgressBar value={h.daysCompleted} max={h.totalDays} label={h.label} />
                  </div>
                ))}
              </div>
            </Card>

            {/* 2. Nutrition & Meals */}
            <Card>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Nutrition &amp; Meals (approx.)</h2>
                <Badge tone="neutral">
                  {activeSummary.nutritionAndMeals.daysWithMeals}d · {activeSummary.nutritionAndMeals.totalMeals} meals
                </Badge>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <dt className="text-[var(--text-secondary)]">Avg protein</dt>
                  <dd className="mt-0.5 text-sm font-semibold">
                    {activeSummary.nutritionAndMeals.avgDailyProteinG !== null
                      ? `${activeSummary.nutritionAndMeals.avgDailyProteinG} g`
                      : "—"}
                  </dd>
                  {formatDelta(activeDelta.proteinAvgDeltaG, "g") && (
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {formatDelta(activeDelta.proteinAvgDeltaG, "g")}
                    </div>
                  )}
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <dt className="text-[var(--text-secondary)]">Avg fibre</dt>
                  <dd className="mt-0.5 text-sm font-semibold">
                    {activeSummary.nutritionAndMeals.avgDailyFibreG !== null
                      ? `${activeSummary.nutritionAndMeals.avgDailyFibreG} g`
                      : "—"}
                  </dd>
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <dt className="text-[var(--text-secondary)]">Avg energy</dt>
                  <dd className="mt-0.5 text-sm font-semibold">
                    {activeSummary.nutritionAndMeals.avgDailyKcal !== null
                      ? `${activeSummary.nutritionAndMeals.avgDailyKcal} kcal`
                      : "—"}
                  </dd>
                </div>
              </dl>
              <div className="mt-3 flex flex-wrap gap-3 text-xs text-[var(--text-secondary)]">
                <span>
                  Avg satisfaction:{" "}
                  <strong className="text-[var(--text-primary)]">
                    {activeSummary.nutritionAndMeals.avgSatisfaction !== null
                      ? `${activeSummary.nutritionAndMeals.avgSatisfaction}/5`
                      : "—"}
                  </strong>
                </span>
                <span>
                  Avg fullness:{" "}
                  <strong className="text-[var(--text-primary)]">
                    {activeSummary.nutritionAndMeals.avgFullness !== null
                      ? `${activeSummary.nutritionAndMeals.avgFullness}/5`
                      : "—"}
                  </strong>
                </span>
              </div>
              {activeSummary.nutritionAndMeals.missingDataItemCount > 0 && (
                <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                  Estimated totals: {activeSummary.nutritionAndMeals.missingDataItemCount} logged item(s) had missing nutrient fields.
                </p>
              )}
            </Card>

            {/* 3. Body, Sleep, Outdoor & Check-ins */}
            <Card>
              <h2 className="mb-2 text-base font-semibold">Body, Sleep &amp; Check-ins</h2>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <dt className="text-[var(--text-secondary)]">Avg weight</dt>
                  <dd className="mt-0.5 text-sm font-semibold">
                    {activeSummary.health.weight.avgKg !== null
                      ? `${activeSummary.health.weight.avgKg} kg`
                      : "—"}
                  </dd>
                  {formatDelta(activeDelta.weightAvgDeltaKg, "kg") && (
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {formatDelta(activeDelta.weightAvgDeltaKg, "kg")}
                    </div>
                  )}
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <dt className="text-[var(--text-secondary)]">Avg sleep</dt>
                  <dd className="mt-0.5 text-sm font-semibold">
                    {formatDurationMin(activeSummary.health.sleep.avgDurationMinutes)}
                  </dd>
                  {activeSummary.health.sleep.avgBedtime && (
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {activeSummary.health.sleep.avgBedtime} → {activeSummary.health.sleep.avgWakeTime}
                    </div>
                  )}
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <dt className="text-[var(--text-secondary)]">Outdoor total</dt>
                  <dd className="mt-0.5 text-sm font-semibold">
                    {activeSummary.health.outdoor.totalMinutes} min
                  </dd>
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <dt className="text-[var(--text-secondary)]">Check-in avgs (1–5)</dt>
                  <dd className="mt-0.5 text-xs font-medium">
                    E: {activeSummary.health.checkins.avgEnergy ?? "—"} · A:{" "}
                    {activeSummary.health.checkins.avgAppetite ?? "—"} · W:{" "}
                    {activeSummary.health.checkins.avgWellness ?? "—"}
                  </dd>
                </div>
              </dl>
            </Card>

            {/* 4. Supplements & Workouts */}
            <Card>
              <h2 className="mb-2 text-base font-semibold">Supplements &amp; Workouts</h2>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <div className="text-[var(--text-secondary)]">Supplements</div>
                  <div className="mt-0.5 text-sm font-semibold">
                    {activeSummary.supplementsAndWorkouts.supplements.adherencePct !== null
                      ? `${activeSummary.supplementsAndWorkouts.supplements.adherencePct}% taken`
                      : "—"}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    Taken: {activeSummary.supplementsAndWorkouts.supplements.takenCount} · Skipped:{" "}
                    {activeSummary.supplementsAndWorkouts.supplements.skippedCount}
                  </div>
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <div className="text-[var(--text-secondary)]">Workouts</div>
                  <div className="mt-0.5 text-sm font-semibold">
                    {activeSummary.supplementsAndWorkouts.workouts.totalSessions} sessions (
                    {activeSummary.supplementsAndWorkouts.workouts.totalMinutes} min)
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    Strength: {activeSummary.supplementsAndWorkouts.workouts.strengthSessions}
                    {activeSummary.supplementsAndWorkouts.workouts.strengthTarget !== null &&
                      ` / ${activeSummary.supplementsAndWorkouts.workouts.strengthTarget}`}
                  </div>
                </div>
              </div>
            </Card>
          </div>

          {/* 5. Food Spend & Waste Summary */}
          <Card>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold">Food Expenses &amp; Pantry Waste</h2>
              <span className="text-base font-semibold">
                ₹{activeSummary.expensesAndInventory.totalSpentInr}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap gap-3 text-xs text-[var(--text-secondary)]">
              {activeSummary.expensesAndInventory.monthlyBudgetInr !== null && (
                <span>
                  Monthly budget: ₹{activeSummary.expensesAndInventory.monthlyBudgetInr} (
                  {activeSummary.expensesAndInventory.remainingInr! >= 0
                    ? `₹${activeSummary.expensesAndInventory.remainingInr} remaining`
                    : `₹${Math.abs(activeSummary.expensesAndInventory.remainingInr!)} over`}
                  )
                </span>
              )}
              <span>
                Expired/waste entries: {activeSummary.expensesAndInventory.wasteEntryCount} (qty{" "}
                {activeSummary.expensesAndInventory.wasteTotalQty})
              </span>
              {activeSummary.expensesAndInventory.byCategory[0] && (
                <span>
                  Top category:{" "}
                  {EXPENSE_CATEGORY_LABELS[activeSummary.expensesAndInventory.byCategory[0].category]} (₹
                  {activeSummary.expensesAndInventory.byCategory[0].amountInr})
                </span>
              )}
            </div>
          </Card>

          {/* Lazy-loaded Period Charts */}
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <LazyAnalyticsReportCharts summary={activeSummary} />
          </Suspense>
        </div>
      )}

      {/* Existing Phase 2B / 3A 7-day charts preserved */}
      {!loading && !error && data && (
        <div className="space-y-4 border-t border-[var(--border-subtle)] pt-4">
          <h2 className="text-lg font-semibold">Last 7 days detail</h2>
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold">7-day protein intake (approx.)</h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {data.proteinTarget !== null
                    ? `Daily target: ${data.proteinTarget} g`
                    : "No daily protein target set"}
                </p>
              </div>
            </div>

            {!hasAnyProtein ? (
              <EmptyState
                title="No protein data for the last 7 days"
                description="Log meals on the Meals tab to see your 7-day protein trend."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={proteinChartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                    <XAxis dataKey="day" tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
                    <YAxis tick={{ fontSize: 12, fill: "var(--text-secondary)" }} unit=" g" />
                    <Tooltip />
                    {data.proteinTarget !== null && (
                      <ReferenceLine
                        y={data.proteinTarget}
                        stroke="var(--amber)"
                        strokeDasharray="4 4"
                        label={{ value: "Target", position: "right", fill: "var(--amber-ink)", fontSize: 11 }}
                      />
                    )}
                    <Bar dataKey="proteinG" name="Protein (g)" fill="var(--accent)" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card>
            <div className="mb-3">
              <h3 className="text-base font-semibold">Satisfaction and fullness by meal type</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Average 1–5 ratings this week, shown separately.
              </p>
            </div>

            {ratingsChartData.length === 0 ? (
              <EmptyState
                title="No meal ratings yet this week"
                description="Rate satisfaction or fullness when logging meals to see patterns here."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={ratingsChartData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                    <XAxis dataKey="mealType" tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
                    <YAxis domain={[0, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="satisfaction" name="Avg Satisfaction" fill="var(--accent)" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="fullness" name="Avg Fullness" fill="var(--amber)" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          {healthData && healthData.sleepVsEnergy.length >= 7 && (
            <Card>
              <div className="mb-3">
                <h3 className="text-base font-semibold">Sleep duration vs next-day energy</h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Patterns, not causes — descriptive summary only, not medical advice.
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                    <XAxis type="number" dataKey="sleepHours" name="Sleep" unit=" h" tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
                    <YAxis type="number" dataKey="energy" name="Energy" domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
                    <Tooltip cursor={{ strokeDasharray: "3 3" }} />
                    <Scatter name="Days" data={healthData.sleepVsEnergy} fill="var(--accent)" />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}

          {healthData && healthData.weeklyAverageWeight.length >= 7 && (
            <Card>
              <div className="mb-3">
                <h3 className="text-base font-semibold">Weekly average weight over time</h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Patterns, not causes — descriptive summary only, not medical advice.
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={healthData.weeklyAverageWeight} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                    <XAxis dataKey="weekStart" tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
                    <YAxis domain={["auto", "auto"]} unit=" kg" tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="avgKg" name="Weekly avg (kg)" stroke="var(--accent)" strokeWidth={2.5} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

export default InsightsPage;
