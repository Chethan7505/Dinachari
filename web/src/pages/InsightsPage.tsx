import { ChevronLeft, ChevronRight, Compass, Download, Printer } from "lucide-react";
import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { WeeklyReflectionCard } from "../components/WeeklyReflectionCard";
import { Badge, Button, Card, ProgressBar, Skeleton } from "../components/ui";
import {
  EXPENSE_CATEGORY_LABELS,
  fetchAnalyticsExport,
  fetchHealthInsights,
  fetchMealsInsights,
  fetchMonthlyAnalytics,
  fetchWeeklyAnalytics,
  type AnalyticsPeriodMode,
  type HealthInsightsResponse,
  type MealsInsightsResponse,
  type MonthlyAnalyticsResponse,
  type WeeklyAnalyticsResponse,
} from "../lib/api";
import { useI18n } from "../lib/i18n";

const LazyAnalyticsReportCharts = lazy(
  () => import("../components/AnalyticsReportCharts")
);
const LazyInsightsLegacyCharts = lazy(
  () => import("../components/charts/InsightsLegacyCharts")
);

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
  const { tr, localizeHabit } = useI18n();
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

  return (
    <div className="space-y-6">
      {/* Print-only paper header */}
      <div className="hidden border-b border-black/20 pb-3 print:block">
        <div className="flex items-baseline justify-between gap-4">
          <p className="font-display text-xl font-bold text-black">
            Dinachari — {mode === "weekly" ? "Weekly" : "Monthly"} Personal Summary
          </p>
          {activeReport && (
            <span className="text-xs font-medium text-black/75">{activeReport.bounds.label}</span>
          )}
        </div>
        <p className="mt-1 text-xs font-medium text-black/75">
          Personal self-tracked estimates — not a medical record, clinical assessment, or diagnosis.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-semibold">
            {tr("Insights & Reports", "ಒಳನೋಟಗಳು ಮತ್ತು ವರದಿಗಳು", "इनसाइट्स और रिपोर्ट")}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {tr(
              "Descriptive personal summaries — patterns, not medical advice.",
              "ವಿವರಣಾತ್ಮಕ ವೈಯಕ್ತಿಕ ಸಾರಾಂಶಗಳು — ಮಾದರಿಗಳು ಮಾತ್ರ, ವೈದ್ಯಕೀಯ ಸಲಹೆಯಲ್ಲ.",
              "व्यक्तिगत सारांश और पैटर्न — चिकित्सीय सलाह नहीं।"
            )}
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
              {tr("Weekly", "ವಾರದ", "साप्ताहिक")}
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
              {tr("Monthly", "ತಿಂಗಳ", "मासिक")}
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
          <Button
            size="sm"
            variant="secondary"
            disabled={!activeReport}
            onClick={() => window.print()}
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            {tr("Print / PDF", "ಪ್ರಿಂಟ್ / PDF", "प्रिंट / PDF")}
          </Button>
        </div>
      </div>

      {/* Period Navigator */}
      {activeReport && (
        <div className="flex items-center justify-between rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 print:hidden">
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
              {tr("Compared with", "ಇದರೊಂದಿಗೆ ಹೋಲಿಕೆ", "तुलना")} {activeReport.bounds.prevLabel}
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
            {reportError ?? tr("Could not load period report", "ವರದಿಯನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ", "रिपोर्ट लोड नहीं हो सकी")}
          </p>
          <Button className="mt-4" onClick={() => void loadReport()}>
            {tr("Try again", "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ", "फिर से कोशिश करें")}
          </Button>
        </Card>
      ) : (
        <div className="space-y-4">
          {!activeSummary.dataQuality.hasEnoughData && (
            <Card className="border-[var(--amber)]/40 bg-[var(--amber-soft)]">
              <p className="text-xs text-[var(--amber-ink)]">
                {tr(
                  `Sparse data notice: ${activeSummary.dataQuality.activeDays} active day(s) logged in this ${mode === "weekly" ? "week" : "month"} (recommended ≥ ${activeSummary.dataQuality.minDaysRequired} days for clearer patterns).`,
                  `ಕಡಿಮೆ ಡೇಟಾ ಸೂಚನೆ: ಈ ಅವಧಿಯಲ್ಲಿ ${activeSummary.dataQuality.activeDays} ಸಕ್ರಿಯ ದಿನಗಳನ್ನು ದಾಖಲಿಸಲಾಗಿದೆ (ಸ್ಪಷ್ಟ ಮಾದರಿಗಳಿಗೆ ಕನಿಷ್ಠ ${activeSummary.dataQuality.minDaysRequired} ದಿನಗಳು ಶಿಫಾರಸು).`,
                  `कम डेटा सूचना: इस अवधि में ${activeSummary.dataQuality.activeDays} सक्रिय दिन दर्ज हैं (स्पष्ट पैटर्न के लिए कम से कम ${activeSummary.dataQuality.minDaysRequired} दिन अनुशंसित हैं)।`
                )}
              </p>
            </Card>
          )}

          {/* Gentle Weekly Review & Reflection */}
          <WeeklyReflectionCard
            weekStart={mode === "weekly" ? weeklyReport?.bounds.startDate : undefined}
          />

          {/* 5 Separate Modular Summary Cards */}
          <div className="grid gap-4 md:grid-cols-2">
            {/* 1. Habits & Hydration */}
            <Card>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">
                  {tr("Habits & Hydration", "ಅಭ್ಯಾಸಗಳು ಮತ್ತು ನೀರು", "आदतें और पानी")}
                </h2>
                <Badge tone="neutral">
                  {activeSummary.habitsAndHydration.daysWithWaterLogged}/{activeSummary.totalDays}{" "}
                  {tr("water days", "ನೀರಿನ ದಿನಗಳು", "पानी के दिन")}
                </Badge>
              </div>
              <div className="mb-3 text-xs text-[var(--text-secondary)]">
                {tr("Avg daily water:", "ಸರಾಸರಿ ದೈನಂದಿನ ನೀರು:", "औसत दैनिक पानी:")}{" "}
                <span className="font-semibold text-[var(--text-primary)]">
                  {activeSummary.habitsAndHydration.avgDailyWaterMl !== null
                    ? `${activeSummary.habitsAndHydration.avgDailyWaterMl} ml`
                    : "—"}
                </span>
                {activeSummary.habitsAndHydration.waterTargetMl !== null &&
                  ` (${tr("target", "ಗುರಿ", "लक्ष्य")} ${activeSummary.habitsAndHydration.waterTargetMl} ml · ${tr("met", "ಪೂರ್ಣ", "पूरा")} ${activeSummary.habitsAndHydration.daysWaterTargetMet}d)`}
                {formatDelta(activeDelta.waterAvgDeltaMl, "ml") && (
                  <span className="ml-1.5 text-[var(--text-muted)]">
                    · {formatDelta(activeDelta.waterAvgDeltaMl, "ml")}
                  </span>
                )}
              </div>
              <div className="space-y-2">
                {activeSummary.habitsAndHydration.dailyHabits.slice(0, 6).map((h) => {
                  const localized = localizeHabit(h.key, h.label);
                  return (
                    <div key={h.key} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span>{localized}</span>
                        <span className="text-[var(--text-secondary)]">
                          {h.daysCompleted}/{h.totalDays}d ({h.consistencyPct}%)
                        </span>
                      </div>
                      <ProgressBar value={h.daysCompleted} max={h.totalDays} label={localized} />
                    </div>
                  );
                })}
              </div>
            </Card>

            {/* 2. Nutrition & Meals */}
            <Card>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">
                  {tr("Nutrition & Meals (approx.)", "ಪೋಷಣೆ ಮತ್ತು ಊಟಗಳು (ಅಂದಾಜು)", "पोषण और भोजन (लगभग)")}
                </h2>
                <Badge tone="neutral">
                  {activeSummary.nutritionAndMeals.daysWithMeals}d · {activeSummary.nutritionAndMeals.totalMeals}{" "}
                  {tr("meals", "ಊಟಗಳು", "भोजन")}
                </Badge>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <dt className="text-[var(--text-secondary)]">
                    {tr("Avg protein", "ಸರಾಸರಿ ಪ್ರೋಟೀನ್", "औसत प्रोटीन")}
                  </dt>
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
                  <dt className="text-[var(--text-secondary)]">
                    {tr("Avg fibre", "ಸರಾಸರಿ ನಾರು", "औसत फाइबर")}
                  </dt>
                  <dd className="mt-0.5 text-sm font-semibold">
                    {activeSummary.nutritionAndMeals.avgDailyFibreG !== null
                      ? `${activeSummary.nutritionAndMeals.avgDailyFibreG} g`
                      : "—"}
                  </dd>
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <dt className="text-[var(--text-secondary)]">
                    {tr("Avg energy", "ಸರಾಸರಿ ಶಕ್ತಿ", "औसत ऊर्जा")}
                  </dt>
                  <dd className="mt-0.5 text-sm font-semibold">
                    {activeSummary.nutritionAndMeals.avgDailyKcal !== null
                      ? `${activeSummary.nutritionAndMeals.avgDailyKcal} kcal`
                      : "—"}
                  </dd>
                </div>
              </dl>
              <div className="mt-3 flex flex-wrap gap-3 text-xs text-[var(--text-secondary)]">
                <span>
                  {tr("Avg satisfaction:", "ಸರಾಸರಿ ತೃಪ್ತಿ:", "औसत संतुष्टि:")}{" "}
                  <strong className="text-[var(--text-primary)]">
                    {activeSummary.nutritionAndMeals.avgSatisfaction !== null
                      ? `${activeSummary.nutritionAndMeals.avgSatisfaction}/5`
                      : "—"}
                  </strong>
                </span>
                <span>
                  {tr("Avg fullness:", "ಸರಾಸರಿ ಹೊಟ್ಟೆ ತುಂಬಿರುವಿಕೆ:", "औसत पूर्णता:")}{" "}
                  <strong className="text-[var(--text-primary)]">
                    {activeSummary.nutritionAndMeals.avgFullness !== null
                      ? `${activeSummary.nutritionAndMeals.avgFullness}/5`
                      : "—"}
                  </strong>
                </span>
              </div>
              {activeSummary.nutritionAndMeals.missingDataItemCount > 0 && (
                <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                  {tr(
                    `Estimated totals: ${activeSummary.nutritionAndMeals.missingDataItemCount} logged item(s) had missing nutrient fields.`,
                    `ಅಂದಾಜು ಒಟ್ಟು: ${activeSummary.nutritionAndMeals.missingDataItemCount} ಪದಾರ್ಥಗಳ ಪೋಷಕಾಂಶ ಮಾಹಿತಿ ಅಪೂರ್ಣವಾಗಿದೆ.`,
                    `अनुमानित कुल: ${activeSummary.nutritionAndMeals.missingDataItemCount} दर्ज खाद्य पदार्थों में कुछ पोषक मान उपलब्ध नहीं थे।`
                  )}
                </p>
              )}
            </Card>

            {/* 3. Body, Sleep, Outdoor & Check-ins */}
            <Card>
              <h2 className="mb-2 text-base font-semibold">
                {tr("Body, Sleep & Check-ins", "ದೇಹ, ನಿದ್ರೆ ಮತ್ತು ಚೆಕ್-ಇನ್", "शरीर, नींद और चेक-इन")}
              </h2>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <dt className="text-[var(--text-secondary)]">
                    {tr("Avg weight", "ಸರಾಸರಿ ತೂಕ", "औसत वजन")}
                  </dt>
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
                  <dt className="text-[var(--text-secondary)]">
                    {tr("Avg sleep", "ಸರಾಸರಿ ನಿದ್ರೆ", "औसत नींद")}
                  </dt>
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
                  <dt className="text-[var(--text-secondary)]">
                    {tr("Outdoor total", "ಒಟ್ಟು ಹೊರಾಂಗಣ", "कुल बाहरी समय")}
                  </dt>
                  <dd className="mt-0.5 text-sm font-semibold">
                    {activeSummary.health.outdoor.totalMinutes} {tr("min", "ನಿಮಿಷ", "मिनट")}
                  </dd>
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <dt className="text-[var(--text-secondary)]">
                    {tr("Check-in avgs (1–5)", "ಚೆಕ್-ಇನ್ ಸರಾಸರಿ (1–5)", "चेक-इन औसत (1–5)")}
                  </dt>
                  <dd className="mt-0.5 text-xs font-medium">
                    E: {activeSummary.health.checkins.avgEnergy ?? "—"} · A:{" "}
                    {activeSummary.health.checkins.avgAppetite ?? "—"} · W:{" "}
                    {activeSummary.health.checkins.avgWellness ?? "—"}
                  </dd>
                </div>
                {activeSummary.health.activity && activeSummary.health.activity.daysLogged > 0 && (
                  <div className="col-span-2 rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                    <dt className="text-[var(--text-secondary)]">
                      {tr("Daily activity", "ದೈನಂದಿನ ಚಟುವಟಿಕೆ", "दैनिक गतिविधि")} ({activeSummary.health.activity.daysLogged}d)
                    </dt>
                    <dd className="mt-0.5 flex flex-wrap gap-3 text-xs font-medium">
                      {activeSummary.health.activity.avgSteps !== null && (
                        <span>
                          {tr("Avg steps:", "ಸರಾಸರಿ ಹೆಜ್ಜೆಗಳು:", "औसत कदम:")}{" "}
                          <strong className="text-[var(--text-primary)]">
                            {activeSummary.health.activity.avgSteps.toLocaleString()}
                          </strong>
                        </span>
                      )}
                      {activeSummary.health.activity.avgDistanceMeters !== null && (
                        <span>
                          {tr("Avg distance:", "ಸರಾಸರಿ ದೂರ:", "औसत दूरी:")}{" "}
                          <strong className="text-[var(--text-primary)]">
                            {(activeSummary.health.activity.avgDistanceMeters / 1000).toFixed(1)} km
                          </strong>
                        </span>
                      )}
                      {activeSummary.health.activity.avgRestingHrBpm !== null && (
                        <span>
                          {tr("Avg resting HR:", "ಸರಾಸರಿ ಹೃದಯ ಬಡಿತ:", "औसत रेस्टिंग HR:")}{" "}
                          <strong className="text-[var(--text-primary)]">
                            {activeSummary.health.activity.avgRestingHrBpm} bpm
                          </strong>
                        </span>
                      )}
                    </dd>
                  </div>
                )}
              </dl>
            </Card>

            {/* 4. Supplements & Workouts */}
            <Card>
              <h2 className="mb-2 text-base font-semibold">
                {tr("Supplements & Workouts", "ಸಪ್ಲಿಮೆಂಟ್‌ಗಳು ಮತ್ತು ವ್ಯಾಯಾಮ", "सप्लीमेंट्स और वर्कआउट")}
              </h2>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <div className="text-[var(--text-secondary)]">
                    {tr("Supplements", "ಸಪ್ಲಿಮೆಂಟ್‌ಗಳು", "सप्लीमेंट्स")}
                  </div>
                  <div className="mt-0.5 text-sm font-semibold">
                    {activeSummary.supplementsAndWorkouts.supplements.adherencePct !== null
                      ? `${activeSummary.supplementsAndWorkouts.supplements.adherencePct}% ${tr("taken", "ತೆಗೆದುಕೊಂಡಿದೆ", "लिया गया")}`
                      : "—"}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {tr("Taken", "ತೆಗೆದುಕೊಂಡಿದೆ", "लिया")}: {activeSummary.supplementsAndWorkouts.supplements.takenCount} ·{" "}
                    {tr("Skipped", "ಬಿಟ್ಟಿದೆ", "छोड़ा")}: {activeSummary.supplementsAndWorkouts.supplements.skippedCount}
                  </div>
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5">
                  <div className="text-[var(--text-secondary)]">
                    {tr("Workouts", "ವ್ಯಾಯಾಮಗಳು", "वर्कआउट")}
                  </div>
                  <div className="mt-0.5 text-sm font-semibold">
                    {activeSummary.supplementsAndWorkouts.workouts.totalSessions}{" "}
                    {tr("sessions", "ಅವಧಿಗಳು", "सत्र")} (
                    {activeSummary.supplementsAndWorkouts.workouts.totalMinutes} {tr("min", "ನಿಮಿಷ", "मिनट")})
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {tr("Strength", "ಬಲ ತರಬೇತಿ", "स्ट्रेंथ")}: {activeSummary.supplementsAndWorkouts.workouts.strengthSessions}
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
              <h2 className="text-base font-semibold">
                {tr("Food Expenses & Pantry Waste", "ಆಹಾರ ವೆಚ್ಚ ಮತ್ತು ವ್ಯರ್ಥ", "भोजन खर्च और पैंट्री व्यर्थ")}
              </h2>
              <span className="font-metric text-base font-semibold">
                ₹{activeSummary.expensesAndInventory.totalSpentInr}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap gap-3 text-xs text-[var(--text-secondary)]">
              {activeSummary.expensesAndInventory.monthlyBudgetInr !== null && (
                <span>
                  {tr("Monthly budget", "ತಿಂಗಳ ಬಜೆಟ್", "मासिक बजट")}: ₹{activeSummary.expensesAndInventory.monthlyBudgetInr} (
                  {activeSummary.expensesAndInventory.remainingInr! >= 0
                    ? `₹${activeSummary.expensesAndInventory.remainingInr} ${tr("remaining", "ಉಳಿದಿದೆ", "शेष")}`
                    : `₹${Math.abs(activeSummary.expensesAndInventory.remainingInr!)} ${tr("over", "ಹೆಚ್ಚು", "अधिक")}`}
                  )
                </span>
              )}
              <span>
                {tr("Expired/waste entries:", "ಅವಧಿ ಮೀರಿದ / ವ್ಯರ್ಥ:", "व्यर्थ प्रविष्टियाँ:")} {activeSummary.expensesAndInventory.wasteEntryCount} (qty{" "}
                {activeSummary.expensesAndInventory.wasteTotalQty})
              </span>
              {activeSummary.expensesAndInventory.byCategory[0] && (
                <span>
                  {tr("Top category:", "ಮುಖ್ಯ ವಿಭಾಗ:", "प्रमुख श्रेणी:")}{" "}
                  {EXPENSE_CATEGORY_LABELS[activeSummary.expensesAndInventory.byCategory[0].category]} (₹
                  {activeSummary.expensesAndInventory.byCategory[0].amountInr})
                </span>
              )}
            </div>
          </Card>

          {/* 6. P25 — Descriptive Routine Pattern Explorer */}
          {activeSummary.patterns && (
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Compass className="h-4 w-4 text-[var(--accent-ink)]" aria-hidden="true" />
                  <h2 className="font-display text-base font-semibold">
                    {tr("Routine Pattern Explorer", "ದಿನಚರಿ ಮಾದರಿ ಪರಿಶೋಧಕ", "रूटीन पैटर्न एक्सप्लोरर")}
                  </h2>
                </div>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {tr("Descriptive observations only", "ವಿವರಣಾತ್ಮಕ ಅವಲೋಕನಗಳು ಮಾತ್ರ", "केवल वर्णनात्मक अवलोकन")}
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {tr(
                  "Compares your own logged days side by side — observational patterns, not causation or medical advice.",
                  "ನಿಮ್ಮ ಸ್ವಂತ ದಾಖಲಿಸಿದ ದಿನಗಳನ್ನು ಪಕ್ಕಪಕ್ಕದಲ್ಲಿ ಹೋಲಿಸುತ್ತದೆ — ವೈದ್ಯಕೀಯ ಸಲಹೆಯಲ್ಲ.",
                  "आपके दर्ज किए गए दिनों की तुलना करता है — यह केवल अवलोकन है, चिकित्सीय सलाह नहीं।"
                )}
              </p>

              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {/* Pattern 1: Breakfast vs Protein */}
                <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3 text-xs">
                  <div className="font-semibold text-[var(--text-primary)]">
                    {tr("Breakfast vs Daily Protein", "ತಿಂಡಿ ಮತ್ತು ದೈನಂದಿನ ಪ್ರೋಟೀನ್", "नाश्ता बनाम दैनिक प्रोटीन")}
                  </div>
                  <div className="mt-2 space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">
                        {tr("With breakfast", "ತಿಂಡಿ ಇರುವ ದಿನ", "नाश्ते वाले दिन")} ({activeSummary.patterns.breakfastVsProtein.breakfastDays}d)
                      </span>
                      <span className="font-metric font-semibold text-[var(--text-primary)]">
                        {activeSummary.patterns.breakfastVsProtein.avgProteinWithBreakfastG !== null
                          ? `${activeSummary.patterns.breakfastVsProtein.avgProteinWithBreakfastG} g`
                          : "—"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">
                        {tr("Without breakfast", "ತಿಂಡಿ ಇಲ್ಲದ ದಿನ", "बिना नाश्ते के दिन")} ({activeSummary.patterns.breakfastVsProtein.nonBreakfastDays}d)
                      </span>
                      <span className="font-metric font-semibold text-[var(--text-primary)]">
                        {activeSummary.patterns.breakfastVsProtein.avgProteinWithoutBreakfastG !== null
                          ? `${activeSummary.patterns.breakfastVsProtein.avgProteinWithoutBreakfastG} g`
                          : "—"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Pattern 2: Workout Days vs Hydration & Energy */}
                <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3 text-xs">
                  <div className="font-semibold text-[var(--text-primary)]">
                    {tr("Workout vs Rest Days", "ವ್ಯಾಯಾಮ ಮತ್ತು ವಿಶ್ರಾಂತಿ ದಿನಗಳು", "वर्कआउट बनाम विश्राम दिन")}
                  </div>
                  <div className="mt-2 space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">
                        {tr("Workout days", "ವ್ಯಾಯಾಮ ದಿನ", "वर्कआउट दिन")} ({activeSummary.patterns.workoutVsHydrationAndEnergy.workoutDays}d)
                      </span>
                      <span className="font-metric font-semibold text-[var(--text-primary)]">
                        {activeSummary.patterns.workoutVsHydrationAndEnergy.avgWaterOnWorkoutDaysMl !== null
                          ? `${activeSummary.patterns.workoutVsHydrationAndEnergy.avgWaterOnWorkoutDaysMl} ml`
                          : "—"}
                        {activeSummary.patterns.workoutVsHydrationAndEnergy.avgEnergyOnWorkoutDays !== null
                          ? ` · E ${activeSummary.patterns.workoutVsHydrationAndEnergy.avgEnergyOnWorkoutDays}/5`
                          : ""}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--text-secondary)]">
                        {tr("Rest days", "ವಿಶ್ರಾಂತಿ ದಿನ", "विश्राम दिन")} ({activeSummary.patterns.workoutVsHydrationAndEnergy.restDays}d)
                      </span>
                      <span className="font-metric font-semibold text-[var(--text-primary)]">
                        {activeSummary.patterns.workoutVsHydrationAndEnergy.avgWaterOnRestDaysMl !== null
                          ? `${activeSummary.patterns.workoutVsHydrationAndEnergy.avgWaterOnRestDaysMl} ml`
                          : "—"}
                        {activeSummary.patterns.workoutVsHydrationAndEnergy.avgEnergyOnRestDays !== null
                          ? ` · E ${activeSummary.patterns.workoutVsHydrationAndEnergy.avgEnergyOnRestDays}/5`
                          : ""}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Pattern 3: Outside Food Spend Share */}
                <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3 text-xs">
                  <div className="font-semibold text-[var(--text-primary)]">
                    {tr("Outside Food Spend Share", "ಹೊರಗಿನ ಆಹಾರ ವೆಚ್ಚದ ಪಾಲು", "बाहरी भोजन खर्च का हिस्सा")}
                  </div>
                  <div className="mt-2">
                    <div className="font-metric text-lg font-semibold text-[var(--text-primary)]">
                      {activeSummary.patterns.outsideFoodSpendShare.outsideFoodPct !== null
                        ? `${activeSummary.patterns.outsideFoodSpendShare.outsideFoodPct}%`
                        : "—"}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {activeSummary.patterns.outsideFoodSpendShare.totalSpentInr > 0
                        ? `₹${activeSummary.patterns.outsideFoodSpendShare.outsideFoodInr} / ₹${activeSummary.patterns.outsideFoodSpendShare.totalSpentInr}`
                        : tr("Log food expenses to compare.", "ಹೋಲಿಸಲು ಆಹಾರ ವೆಚ್ಚ ದಾಖಲಿಸಿ.", "तुलना के लिए भोजन खर्च दर्ज करें।")}
                    </p>
                  </div>
                </div>
              </div>
            </Card>
          )}

          {/* Lazy-loaded Period Charts */}
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <LazyAnalyticsReportCharts summary={activeSummary} />
          </Suspense>
        </div>
      )}

      {/* Existing Phase 2B / 3A 7-day charts (lazy-loaded) */}
      {!loading && !error && data && (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <LazyInsightsLegacyCharts data={data} healthData={healthData} />
        </Suspense>
      )}
    </div>
  );
}

export default InsightsPage;
