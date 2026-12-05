import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CHART_TOOLTIP_CONTENT_STYLE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
} from "./ChartTooltip";

export function WeightTrendChart({
  data,
  targetWeightKg,
}: {
  data: Array<{ date: string; weightKg: number; weeklyAvgKg: number | null }>;
  targetWeightKg: number | null;
}) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
          <XAxis dataKey="date" tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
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
          {targetWeightKg !== null && (
            <ReferenceLine
              y={targetWeightKg}
              stroke="var(--amber)"
              strokeDasharray="4 4"
              label={{ value: "Target", position: "right", fill: "var(--amber-ink)", fontSize: 11 }}
            />
          )}
          <Line
            type="monotone"
            dataKey="weightKg"
            name="Reading (kg)"
            stroke="var(--text-muted)"
            dot={{ r: 3 }}
            strokeWidth={1.5}
          />
          <Line
            type="monotone"
            dataKey="weeklyAvgKg"
            name="Weekly avg (kg)"
            stroke="var(--accent)"
            dot={false}
            strokeWidth={2.5}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SleepDurationChart({
  data,
  sleepTargetMinutes,
}: {
  data: Array<{ date: string; hours: number }>;
  sleepTargetMinutes: number | null;
}) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
          <XAxis dataKey="date" tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
          <YAxis unit=" h" tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
          <Tooltip
            contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
            labelStyle={CHART_TOOLTIP_LABEL_STYLE}
            itemStyle={CHART_TOOLTIP_ITEM_STYLE}
          />
          {sleepTargetMinutes !== null && (
            <ReferenceLine
              y={Number((sleepTargetMinutes / 60).toFixed(2))}
              stroke="var(--amber)"
              strokeDasharray="4 4"
            />
          )}
          <Bar dataKey="hours" name="Sleep (hrs)" fill="var(--accent)" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export type MeasurementMetricKey = "waistCm" | "chestCm" | "armCm" | "thighCm";

export const MEASUREMENT_METRIC_LABELS: Record<MeasurementMetricKey, string> = {
  waistCm: "Waist",
  chestCm: "Chest",
  armCm: "Arm",
  thighCm: "Thigh",
};

export function MeasurementTrendChart({
  data,
  metric,
}: {
  data: Array<{
    date: string;
    waistCm: number | null;
    chestCm: number | null;
    armCm: number | null;
    thighCm: number | null;
  }>;
  metric: MeasurementMetricKey;
}) {
  const filtered = data.filter((d) => d[metric] !== null);
  return (
    <div className="h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={filtered} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
          <XAxis dataKey="date" tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
          <YAxis
            domain={["auto", "auto"]}
            unit=" cm"
            tick={{ fontSize: 12, fill: "var(--text-secondary)" }}
          />
          <Tooltip
            contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
            labelStyle={CHART_TOOLTIP_LABEL_STYLE}
            itemStyle={CHART_TOOLTIP_ITEM_STYLE}
          />
          <Line
            type="monotone"
            dataKey={metric}
            name={`${MEASUREMENT_METRIC_LABELS[metric]} (cm)`}
            stroke="var(--accent)"
            dot={{ r: 3.5 }}
            strokeWidth={2.2}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

