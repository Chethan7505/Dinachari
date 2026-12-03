import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ExerciseProgressionPointRecord } from "../../lib/api";
import {
  CHART_TOOLTIP_CONTENT_STYLE,
  CHART_TOOLTIP_ITEM_STYLE,
  CHART_TOOLTIP_LABEL_STYLE,
} from "./ChartTooltip";

export function WorkoutProgressChart({
  data,
}: {
  data: ExerciseProgressionPointRecord[];
}) {
  return (
    <div className="mt-4 h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
          <XAxis dataKey="logDate" tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
          <YAxis tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
          <Tooltip
            contentStyle={CHART_TOOLTIP_CONTENT_STYLE}
            labelStyle={CHART_TOOLTIP_LABEL_STYLE}
            itemStyle={CHART_TOOLTIP_ITEM_STYLE}
          />
          <Line
            type="monotone"
            dataKey="totalReps"
            name="Total reps"
            stroke="var(--accent)"
            strokeWidth={2}
          />
          <Line
            type="monotone"
            dataKey="maxWeightKg"
            name="Max weight (kg)"
            stroke="var(--amber)"
            strokeWidth={2}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default WorkoutProgressChart;
