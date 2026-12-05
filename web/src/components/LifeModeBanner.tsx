import {
  BellOff,
  BookOpen,
  Compass,
  HeartHandshake,
  Home,
  Plane,
  Sparkles,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  activateLifeMode,
  endLifeMode,
  type ActiveLifeModeRecord,
  type LifeModeType,
} from "../lib/api";
import { formatReadableDate } from "../lib/format";
import { Button, Sheet, TextField } from "./ui";

const LIFE_MODE_OPTIONS: Array<{
  mode: LifeModeType;
  label: string;
  summary: string;
  defaultPauseReminders: boolean;
  defaultSoftenTargets: boolean;
  icon: typeof HeartHandshake;
}> = [
  {
    mode: "SICK_REST",
    label: "Sick / Rest day",
    summary: "Prioritise fluids, rest, and gentle meals. Pauses reminders by default.",
    defaultPauseReminders: true,
    defaultSoftenTargets: true,
    icon: HeartHandshake,
  },
  {
    mode: "EXAM_WEEK",
    label: "Exam / Busy week",
    summary: "Softens routine targets so quick, simple meals still count without pressure.",
    defaultPauseReminders: false,
    defaultSoftenTargets: true,
    icon: BookOpen,
  },
  {
    mode: "TRAVEL",
    label: "Travelling",
    summary: "Keeps logging light while away from your usual mess or kitchen.",
    defaultPauseReminders: true,
    defaultSoftenTargets: true,
    icon: Plane,
  },
  {
    mode: "FESTIVAL_HOME",
    label: "Home / Festival",
    summary: "Enjoy home-cooked food and family time without stressing over numbers.",
    defaultPauseReminders: true,
    defaultSoftenTargets: true,
    icon: Home,
  },
];

const MODE_ICON: Record<LifeModeType, typeof HeartHandshake> = {
  SICK_REST: HeartHandshake,
  EXAM_WEEK: BookOpen,
  TRAVEL: Plane,
  FESTIVAL_HOME: Home,
};

export function LifeModeBanner({
  activeMode,
  date,
  isEditable,
  onChanged,
  onNotify,
}: {
  activeMode: ActiveLifeModeRecord | null;
  date: string;
  isEditable: boolean;
  onChanged: () => Promise<void>;
  onNotify: (msg: string, tone?: "neutral" | "danger") => void;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedMode, setSelectedMode] = useState<LifeModeType>("EXAM_WEEK");
  const [endDate, setEndDate] = useState("");
  const [softenTargets, setSoftenTargets] = useState(true);
  const [pauseReminders, setPauseReminders] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [ending, setEnding] = useState(false);

  function openSwitcher() {
    if (activeMode) {
      setSelectedMode(activeMode.mode);
      setEndDate(activeMode.endDate ?? "");
      setSoftenTargets(activeMode.softenTargets);
      setPauseReminders(activeMode.pauseReminders);
      setNote(activeMode.note ?? "");
    } else {
      const def = LIFE_MODE_OPTIONS[1]!;
      setSelectedMode(def.mode);
      setEndDate("");
      setSoftenTargets(def.defaultSoftenTargets);
      setPauseReminders(def.defaultPauseReminders);
      setNote("");
    }
    setSheetOpen(true);
  }

  function handleSelectOption(mode: LifeModeType) {
    setSelectedMode(mode);
    const opt = LIFE_MODE_OPTIONS.find((o) => o.mode === mode);
    if (opt) {
      setPauseReminders(opt.defaultPauseReminders);
      setSoftenTargets(opt.defaultSoftenTargets);
    }
  }

  async function handleActivate() {
    setSaving(true);
    try {
      const { activeMode: created } = await activateLifeMode({
        mode: selectedMode,
        startDate: date,
        endDate: endDate.trim() || null,
        pauseReminders,
        softenTargets,
        note: note.trim() || null,
      });
      await onChanged();
      setSheetOpen(false);
      onNotify(`${created.label} is now active`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not activate life mode", "danger");
    } finally {
      setSaving(false);
    }
  }

  async function handleEnd() {
    if (!activeMode) return;
    setEnding(true);
    try {
      await endLifeMode(activeMode.id);
      await onChanged();
      onNotify("Returned to normal rhythm");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not end life mode", "danger");
    } finally {
      setEnding(false);
    }
  }

  const ActiveIcon = activeMode ? MODE_ICON[activeMode.mode] : Compass;

  return (
    <>
      {activeMode ? (
        <div
          role="status"
          className="rounded-[var(--radius-card)] border border-[var(--amber)]/35 bg-[var(--amber-soft)]/70 p-4 transition-colors"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] text-[var(--amber-ink)] shadow-xs">
                <ActiveIcon className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    {activeMode.label}
                  </span>
                  <span className="font-metric text-[11px] text-[var(--text-secondary)]">
                    {activeMode.endDate
                      ? `${formatReadableDate(activeMode.startDate)} – ${formatReadableDate(activeMode.endDate)}`
                      : `Since ${formatReadableDate(activeMode.startDate)}`}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {activeMode.gentleNote}
                </p>
                {activeMode.note && (
                  <p className="text-xs italic text-[var(--text-primary)]">
                    &ldquo;{activeMode.note}&rdquo;
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-medium text-[var(--amber-ink)]">
                  {activeMode.softenTargets && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface)]/80 px-2.5 py-0.5">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      Softened targets
                    </span>
                  )}
                  {activeMode.pauseReminders && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface)]/80 px-2.5 py-0.5">
                      <BellOff className="h-3 w-3" aria-hidden="true" />
                      Reminders paused
                    </span>
                  )}
                </div>
              </div>
            </div>

            {isEditable && (
              <div className="flex shrink-0 items-center gap-1.5">
                <Button size="sm" variant="secondary" onClick={openSwitcher}>
                  Switch
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={ending}
                  onClick={() => void handleEnd()}
                  aria-label="End life mode"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  End
                </Button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <Compass className="h-4 w-4 text-[var(--accent-ink)]" aria-hidden="true" />
            <span>
              <strong className="font-medium text-[var(--text-primary)]">Normal rhythm</strong> ·
              Sick, exam week, or travelling? Switch to a gentler mode anytime.
            </span>
          </div>
          {isEditable && (
            <Button size="sm" variant="ghost" onClick={openSwitcher}>
              Life mode
            </Button>
          )}
        </div>
      )}

      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Life rhythm mode"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => setSheetOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void handleActivate()} loading={saving}>
              Activate mode
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Real life isn&apos;t always a regular week. Turning on a mode adjusts tone and
            optionally pauses reminder notifications until you&apos;re ready to resume.
          </p>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {LIFE_MODE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const selected = selectedMode === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => handleSelectOption(opt.mode)}
                  aria-pressed={selected}
                  className={`flex items-start gap-3 rounded-[var(--radius-control)] border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                    selected
                      ? "border-[var(--accent)] bg-[var(--accent-soft)]/70"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      selected
                        ? "bg-[var(--accent)] text-white"
                        : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text-primary)]">
                      {opt.label}
                    </div>
                    <p className="mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">
                      {opt.summary}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="life-mode-end-date"
                className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
              >
                End date (optional)
              </label>
              <input
                id="life-mode-end-date"
                type="date"
                min={date}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="min-h-[42px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
              />
            </div>

            <TextField
              id="life-mode-note"
              label="Optional note"
              placeholder="e.g. Semester finals until Friday"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={240}
            />
          </div>

          <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/55 p-3">
            <label className="flex cursor-pointer items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-medium text-[var(--text-primary)]">Soften daily rhythm</div>
                <div className="text-[var(--text-secondary)]">
                  Keep home messaging calm and focused on essentials.
                </div>
              </div>
              <input
                type="checkbox"
                checked={softenTargets}
                onChange={(e) => setSoftenTargets(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-2 text-xs">
              <div>
                <div className="font-medium text-[var(--text-primary)]">Pause reminder pings</div>
                <div className="text-[var(--text-secondary)]">
                  Skips push reminders automatically while this mode is active.
                </div>
              </div>
              <input
                type="checkbox"
                checked={pauseReminders}
                onChange={(e) => setPauseReminders(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
          </div>
        </div>
      </Sheet>
    </>
  );
}
