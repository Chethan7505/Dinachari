import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";
import { formatReadableDate } from "../../lib/format";
import { Button } from "./Button";

export interface DateNavigatorProps {
  date: string;
  today: string;
  canGoNext: boolean;
  onChange: (nextDate: string) => void;
  minDate?: string;
}

function shiftIsoDate(isoDate: string, delta: number): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function formatNavLabel(date: string, today: string): string {
  if (date === today) return `Today · ${formatReadableDate(date)}`;
  if (date === shiftIsoDate(today, -1)) return `Yesterday · ${formatReadableDate(date)}`;
  return formatReadableDate(date) || date;
}

export function DateNavigator({
  date,
  today,
  canGoNext,
  onChange,
  minDate = "2020-01-01",
}: DateNavigatorProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1">
        <Button
          variant="secondary"
          size="sm"
          aria-label="Previous day"
          disabled={date <= minDate}
          onClick={() => onChange(shiftIsoDate(date, -1))}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Button>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              const el = inputRef.current;
              if (!el) return;
              if (typeof el.showPicker === "function") {
                el.showPicker();
              } else {
                el.focus();
                el.click();
              }
            }}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <Calendar className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>{formatNavLabel(date, today)}</span>
          </button>
          <input
            ref={inputRef}
            type="date"
            aria-label="Pick a date"
            value={date}
            min={minDate}
            max={today}
            onChange={(e) => {
              const val = e.target.value;
              if (val && val <= today && val >= minDate) {
                onChange(val);
              }
            }}
            className="sr-only"
          />
        </div>

        <Button
          variant="secondary"
          size="sm"
          aria-label="Next day"
          disabled={!canGoNext || date >= today}
          onClick={() => onChange(shiftIsoDate(date, 1))}
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      {date !== today && (
        <Button variant="ghost" size="sm" onClick={() => onChange(today)}>
          Today
        </Button>
      )}
    </div>
  );
}
