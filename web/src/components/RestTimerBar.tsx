import { Pause, Play, Plus, RotateCcw, Timer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "./ui";

const PRESETS = [60, 90, 120] as const;

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.ceil(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function RestTimerBar() {
  const [totalSec, setTotalSec] = useState<number>(90);
  const [remainingSec, setRemainingSec] = useState<number>(90);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const endTimeRef = useRef<number | null>(null);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      if (endTimeRef.current === null) return;
      const left = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0) {
        setRunning(false);
        setFinished(true);
        endTimeRef.current = null;
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          try {
            navigator.vibrate([120, 60, 120]);
          } catch {
            // ignore unsupported vibration environments
          }
        }
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [running]);

  function startWith(seconds: number) {
    setTotalSec(seconds);
    setRemainingSec(seconds);
    setFinished(false);
    endTimeRef.current = Date.now() + seconds * 1000;
    setRunning(true);
  }

  function handleToggle() {
    if (running) {
      setRunning(false);
      endTimeRef.current = null;
      return;
    }
    const startFrom = remainingSec > 0 ? remainingSec : totalSec;
    setFinished(false);
    setRemainingSec(startFrom);
    endTimeRef.current = Date.now() + startFrom * 1000;
    setRunning(true);
  }

  function handleAdd15() {
    const nextRem = remainingSec + 15;
    const nextTotal = Math.max(totalSec, nextRem);
    setTotalSec(nextTotal);
    setRemainingSec(nextRem);
    setFinished(false);
    if (running) {
      endTimeRef.current = Date.now() + nextRem * 1000;
    }
  }

  function handleReset() {
    setRunning(false);
    setFinished(false);
    endTimeRef.current = null;
    setRemainingSec(totalSec);
  }

  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const ratio = totalSec > 0 ? Math.min(1, Math.max(0, remainingSec / totalSec)) : 0;
  const dashOffset = circumference * (1 - ratio);

  return (
    <div
      className={`rounded-[var(--radius-control)] border p-3 transition-colors ${
        finished
          ? "border-[var(--accent)] bg-[var(--accent-soft)]"
          : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center">
            <svg viewBox="0 0 40 40" className="h-10 w-10 -rotate-90" aria-hidden="true">
              <circle
                cx="20"
                cy="20"
                r={radius}
                fill="none"
                stroke="var(--bg-surface-muted)"
                strokeWidth="3.5"
              />
              <circle
                cx="20"
                cy="20"
                r={radius}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-[stroke-dashoffset] duration-200"
              />
            </svg>
            <Timer className="absolute h-3.5 w-3.5 text-[var(--accent-ink)]" aria-hidden="true" />
          </div>

          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Rest timer
              </span>
              <span
                className="font-metric text-base font-semibold text-[var(--text-primary)]"
                aria-live="polite"
              >
                {formatClock(remainingSec)}
              </span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {finished
                ? "Rest done — ready for your next set"
                : running
                  ? "Counting down between sets"
                  : "Tap a preset or Play between sets"}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {PRESETS.map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => startWith(sec)}
              className={`rounded-lg border px-2 py-1 font-metric text-xs font-medium transition ${
                totalSec === sec && running
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              }`}
            >
              {sec}s
            </button>
          ))}
          <button
            type="button"
            onClick={handleAdd15}
            aria-label="Add 15 seconds"
            className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 font-metric text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            15s
          </button>
          <Button
            size="sm"
            variant={running ? "secondary" : "primary"}
            onClick={handleToggle}
            aria-label={running ? "Pause rest timer" : "Start rest timer"}
          >
            {running ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {running ? "Pause" : "Start"}
          </Button>
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset rest timer"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
