import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "../lib/i18n";
import {
  applyThemePreference,
  getStoredTheme,
  type ThemePreference,
} from "../lib/theme";
import { Chip } from "./ui";

const CYCLE_ORDER: ThemePreference[] = ["system", "light", "dark"];

export function useThemePreference() {
  const [preference, setPreference] = useState<ThemePreference>(() => getStoredTheme());

  useEffect(() => {
    applyThemePreference(preference);
    if (preference !== "system" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => applyThemePreference("system");
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [preference]);

  return { preference, setPreference };
}

export function ThemeToggle() {
  const { tr } = useI18n();
  const { preference, setPreference } = useThemePreference();

  function handleCycle() {
    const idx = CYCLE_ORDER.indexOf(preference);
    const next = CYCLE_ORDER[(idx + 1) % CYCLE_ORDER.length]!;
    setPreference(next);
  }

  const shortLabel =
    preference === "light"
      ? tr("Light", "ಲೈಟ್", "लाइट")
      : preference === "dark"
        ? tr("Dark", "ಡಾರ್ಕ್", "डार्क")
        : tr("System", "ಸಿಸ್ಟಮ್", "सिस्टम");

  const label =
    preference === "light"
      ? "Theme: Light (switch to Dark)"
      : preference === "dark"
        ? "Theme: Dark (switch to System)"
        : "Theme: System (switch to Light)";

  return (
    <button
      type="button"
      onClick={handleCycle}
      aria-label={label}
      title={label}
      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
    >
      {preference === "light" && <Sun className="h-4 w-4" aria-hidden="true" />}
      {preference === "dark" && <Moon className="h-4 w-4" aria-hidden="true" />}
      {preference === "system" && <Monitor className="h-4 w-4" aria-hidden="true" />}
      <span className="hidden sm:inline">{shortLabel}</span>
    </button>
  );
}

export function ThemeSelector() {
  const { tr } = useI18n();
  const { preference, setPreference } = useThemePreference();

  const options: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
    { value: "light", label: tr("Light", "ಲೈಟ್", "लाइट"), icon: Sun },
    { value: "dark", label: tr("Dark", "ಡಾರ್ಕ್", "डार्क"), icon: Moon },
    { value: "system", label: tr("System", "ಸಿಸ್ಟಮ್", "सिस्टम"), icon: Monitor },
  ];

  return (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="Theme preference">
      {options.map((opt) => {
        const Icon = opt.icon;
        return (
          <Chip
            key={opt.value}
            selected={preference === opt.value}
            onClick={() => setPreference(opt.value)}
            className="flex items-center justify-center gap-1.5"
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span>{opt.label}</span>
          </Chip>
        );
      })}
    </div>
  );
}
