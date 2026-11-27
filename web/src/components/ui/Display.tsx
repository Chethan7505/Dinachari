import type { ReactNode } from "react";

export interface ProgressBarProps {
  value: number;
  max: number;
  label?: string;
}

export function ProgressBar({ value, max, label }: ProgressBarProps) {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div
      className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]"
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
    >
      <div
        className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export interface BadgeProps {
  tone?: "neutral" | "accent" | "amber" | "danger";
  children: ReactNode;
}

const TONE_CLASSES: Record<NonNullable<BadgeProps["tone"]>, string> = {
  neutral: "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]",
  accent: "bg-[var(--accent-soft)] text-[var(--accent-ink)]",
  amber: "bg-[var(--secondary-soft)] text-[var(--secondary-ink)]",
  danger: "bg-[var(--danger-soft)] text-[var(--danger)]",
};

export function Badge({ tone = "neutral", children }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}
