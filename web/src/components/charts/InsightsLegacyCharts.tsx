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
import {
  MEAL_TYPE_LABELS,
  type HealthInsightsResponse,
  type MealsInsightsResponse,
} from "../../lib/api";
import { Card, EmptyState } from "../ui";
import {
  CHART_TOOLTIP_CONTENT_STYLE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
} from "./ChartTooltip";

function shortDayLabel(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(d);
}

export function InsightsLegacyCharts({
  data,
  healthData,
}: {
  data: MealsInsightsResponse;
  healthData: HealthInsightsResponse | null;
}) {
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
              <BarChart
                data={proteinChartData}
                margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
                <YAxis tick={{ fontSize: 12, fill: "var(--text-secondary)" }} unit=" g" />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
                  labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                />
                {data.proteinTarget !== null && (
                  <ReferenceLine
                    y={data.proteinTarget}
                    stroke="var(--amber)"
                    strokeDasharray="4 4"
                    label={{
                      value: "Target",
                      position: "right",
                      fill: "var(--amber-ink)",
                      fontSize: 11,
                    }}
                  />
                )}
                <Bar
                  dataKey="proteinG"
                  name="Protein (g)"
                  fill="var(--accent)"
                  radius={[6, 6, 0, 0]}
                />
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
              <BarChart
                data={ratingsChartData}
                margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis
                  dataKey="mealType"
                  tick={{ fontSize: 12, fill: "var(--text-secondary)" }}
                />
                <YAxis
                  domain={[0, 5]}
                  ticks={[1, 2, 3, 4, 5]}
                  tick={{ fontSize: 12, fill: "var(--text-secondary)" }}
                />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
                  labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                />
                <Legend />
                <Bar
                  dataKey="satisfaction"
                  name="Avg Satisfaction"
                  fill="var(--accent)"
                  radius={[6, 6, 0, 0]}
                />
                <Bar
                  dataKey="fullness"
                  name="Avg Fullness"
                  fill="var(--amber)"
                  radius={[6, 6, 0, 0]}
                />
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
                <XAxis
                  type="number"
                  dataKey="sleepHours"
                  name="Sleep"
                  unit=" h"
                  tick={{ fontSize: 12, fill: "var(--text-secondary)" }}
                />
                <YAxis
                  type="number"
                  dataKey="energy"
                  name="Energy"
                  domain={[1, 5]}
                  ticks={[1, 2, 3, 4, 5]}
                  tick={{ fontSize: 12, fill: "var(--text-secondary)" }}
                />
                <Tooltip
                  cursor={{ strokeDasharray: "3 3" }}
                  contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
                  labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                />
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
              <LineChart
                data={healthData.weeklyAverageWeight}
                margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis
                  dataKey="weekStart"
                  tick={{ fontSize: 12, fill: "var(--text-secondary)" }}
                />
                <YAxis
                  domain={["auto", "auto"]}
                  unit=" kg"
                  tick={{ fontSize: 12, fill: "var(--text-secondary)" }}
                />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
                  labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                />
                <Line
                  type="monotone"
                  dataKey="avgKg"
                  name="Weekly avg (kg)"
                  stroke="var(--accent)"
                  strokeWidth={2.5}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}
    </div>
  );
}

export default InsightsLegacyCharts;
