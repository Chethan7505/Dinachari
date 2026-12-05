import { HelpCircle } from "lucide-react";
import { useState } from "react";
import { Button } from "./Button";
import { Sheet } from "./Overlays";

export interface HelpGuideSection {
  heading: string;
  steps: string[];
  note?: string;
}

export interface HelpGuideButtonProps {
  /** Short accessible label, e.g. "How to connect your smartwatch" */
  ariaLabel: string;
  /** Sheet heading shown when opened */
  title: string;
  /** Brief intro line above the steps */
  intro?: string;
  /** Numbered step-by-step sections */
  sections: HelpGuideSection[];
  /** Optional compact text label next to the ? icon */
  label?: string;
}

/**
 * Compact "?" help button that opens a clear, mobile-friendly step-by-step guide sheet.
 * Keeps primary UI uncluttered while guiding users through connecting watches,
 * downloading JSON/CSV exports, logging meals, or setting nutrition targets.
 */
export function HelpGuideButton({
  ariaLabel,
  title,
  intro,
  sections,
  label,
}: HelpGuideButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={ariaLabel}
        title={ariaLabel}
        className={`inline-flex items-center justify-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/80 text-[var(--text-secondary)] transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
          label ? "min-h-[32px] px-2.5 text-xs font-medium" : "h-7 w-7 shrink-0"
        }`}
      >
        <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        {label && <span>{label}</span>}
      </button>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        footer={
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setOpen(false)}>
              Got it
            </Button>
          </div>
        }
      >
        <div className="max-h-[70dvh] space-y-4 overflow-y-auto pr-1 text-sm">
          {intro && <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{intro}</p>}

          {sections.map((section) => (
            <div
              key={section.heading}
              className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/55 p-3.5"
            >
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
                {section.heading}
              </h3>
              <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-[var(--text-secondary)]">
                {section.steps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
              {section.note && (
                <p className="mt-2 border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-muted)]">
                  {section.note}
                </p>
              )}
            </div>
          ))}
        </div>
      </Sheet>
    </>
  );
}
