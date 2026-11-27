import type { ButtonHTMLAttributes, ReactNode } from "react";

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected: boolean;
  pill?: boolean;
  children: ReactNode;
}

export function Chip({
  selected,
  pill = false,
  className = "",
  children,
  ...rest
}: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`min-h-[44px] border px-3.5 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
        pill ? "rounded-full" : "rounded-[var(--radius-control)]"
      } ${
        selected
          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
          : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
