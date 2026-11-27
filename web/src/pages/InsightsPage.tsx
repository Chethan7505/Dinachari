import { useCallback, useEffect, useState } from "react";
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
import { Button, Card, EmptyState, Skeleton } from "../components/ui";
import {
  fetchHealthInsights,
  fetchMealsInsights,
  MEAL_TYPE_LABELS,
  type HealthInsightsResponse,
  type MealsInsightsResponse,
} from "../lib/api";

function shortDayLabel(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(d);
}

export function InsightsPage() {
  const [data, setData] = useState<MealsInsightsResponse | null>(null);
  const [healthData, setHealthData] = useState<HealthInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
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

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card className="text-center">
        <p role="alert" className="text-sm text-[var(--danger)]">
          {error ?? "Could not load insights"}
        </p>
        <Button className="mt-4" onClick={() => void load()}>
          Try again
        </Button>
      </Card>
    );
  }

  const hasAnyProtein = data.dailyProtein.some((d) => d.proteinG > 0);
  const proteinChartData = data.dailyProtein.map((d) => ({
    day: shortDayLabel(d.date),
    proteinG: d.proteinG,
  }));

  const ratingsChartData = data.ratingsByMealType.map((r) => ({
    mealType: MEAL_TYPE_LABELS[r.mealType],
    satisfaction: r.avgSatisfaction ?? 0,
    fullness: r.avgFullness ?? 0,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Insights</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          7-day descriptive summary of your logged meals ({data.startDate} to {data.endDate}).
        </p>
      </div>

      {/* 7-day Protein vs Target */}
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">7-day protein intake (approx.)</h2>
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

      {/* Satisfaction vs Fullness by meal type (two separate bars) */}
      <Card>
        <div className="mb-3">
          <h2 className="text-base font-semibold">Satisfaction and fullness by meal type</h2>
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

      {/* Descriptive health patterns (shown only with >= 7 data points) */}
      {healthData && healthData.sleepVsEnergy.length >= 7 && (
        <Card>
          <div className="mb-3">
            <h2 className="text-base font-semibold">Sleep duration vs next-day energy</h2>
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
            <h2 className="text-base font-semibold">Weekly average weight over time</h2>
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
  );
}

export default InsightsPage;
