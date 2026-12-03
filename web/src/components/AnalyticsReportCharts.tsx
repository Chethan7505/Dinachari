import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { EXPENSE_CATEGORY_LABELS, type PeriodAnalyticsSummary } from "../lib/api";
import {
  CHART_TOOLTIP_CONTENT_STYLE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
} from "./charts/ChartTooltip";
import { Card, EmptyState } from "./ui";

function shortDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(d);
}

export function AnalyticsReportCharts({ summary }: { summary: PeriodAnalyticsSummary }) {
  const proteinData = summary.dailySeries
    .filter((d) => d.proteinG !== null)
    .map((d) => ({ date: shortDate(d.date), proteinG: d.proteinG }));

  const weightData = summary.dailySeries
    .filter((d) => d.weightKg !== null)
    .map((d) => ({ date: shortDate(d.date), weightKg: d.weightKg }));

  const habitData = summary.habitsAndHydration.dailyHabits.map((h) => ({
    name: h.label.length > 14 ? `${h.label.slice(0, 12)}…` : h.label,
    pct: h.consistencyPct,
  }));

  const expenseData = summary.expensesAndInventory.byCategory.map((c) => ({
    category: EXPENSE_CATEGORY_LABELS[c.category],
    amountInr: c.amountInr,
  }));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <div className="mb-3">
          <h3 className="text-base font-semibold">Protein intake vs target (approx.)</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Patterns, not causes ·{" "}
            {summary.nutritionAndMeals.proteinTargetG !== null
              ? `Target: ${summary.nutritionAndMeals.proteinTargetG} g/day`
              : "No protein target set"}
          </p>
        </div>
        {proteinData.length === 0 ? (
          <EmptyState
            title="Not enough meal entries"
            description="Log meals during this period to view daily protein patterns."
          />
        ) : (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={proteinData} margin={{ top: 8, right: 10, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                <YAxis unit=" g" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
                  labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                />
                {summary.nutritionAndMeals.proteinTargetG !== null && (
                  <ReferenceLine
                    y={summary.nutritionAndMeals.proteinTargetG}
                    stroke="var(--amber)"
                    strokeDasharray="4 4"
                  />
                )}
                <Bar dataKey="proteinG" name="Protein (g)" fill="var(--accent)" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card>
        <div className="mb-3">
          <h3 className="text-base font-semibold">Weight vs target</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Patterns, not causes ·{" "}
            {summary.health.weight.targetKg !== null
              ? `Target: ${summary.health.weight.targetKg} kg`
              : "No weight target set"}
          </p>
        </div>
        {weightData.length < 2 ? (
          <EmptyState
            title="Need at least 2 weight logs"
            description="Log weight on the Health page to see a period trend."
          />
        ) : (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weightData} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                <YAxis domain={["auto", "auto"]} unit=" kg" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
                  labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                />
                {summary.health.weight.targetKg !== null && (
                  <ReferenceLine
                    y={summary.health.weight.targetKg}
                    stroke="var(--amber)"
                    strokeDasharray="4 4"
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="weightKg"
                  name="Weight (kg)"
                  stroke="var(--accent)"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card>
        <div className="mb-3">
          <h3 className="text-base font-semibold">Daily habit consistency (%)</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Patterns, not causes · Percentage of days ticked in this period.
          </p>
        </div>
        {habitData.length === 0 ? (
          <EmptyState title="No active daily habits" description="Configure habits to see consistency." />
        ) : (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={habitData} margin={{ top: 8, right: 10, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
                  labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                />
                <Bar dataKey="pct" name="Consistency (%)" fill="var(--accent)" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card>
        <div className="mb-3">
          <h3 className="text-base font-semibold">Food expenses by category (INR)</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Patterns, not causes · Total: ₹{summary.expensesAndInventory.totalSpentInr}
          </p>
        </div>
        {expenseData.length === 0 ? (
          <EmptyState
            title="No food expenses logged"
            description="Log expenses in Pantry & Budget to see your category breakdown."
          />
        ) : (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={expenseData} margin={{ top: 8, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                <XAxis dataKey="category" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                <YAxis unit=" ₹" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
                  labelStyle={CHART_TOOLTIP_LABEL_STYLE}
                  itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                />
                <Bar dataKey="amountInr" name="Spent (INR)" fill="var(--amber)" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}

export default AnalyticsReportCharts;
