import {
  Apple,
  Archive,
  Bean,
  Check,
  Dumbbell,
  Egg,
  Leaf,
  Milk,
  Nut,
  Plus,
  RotateCcw,
  Salad,
  Scale,
  Sparkles,
  Utensils,
} from "lucide-react";
import { useState } from "react";
import {
  applyDietHabitPack,
  createCustomHabit,
  updateHabitDefinition,
  type HabitDefinitionSummary,
} from "../lib/api";
import { Button, NumberField, Sheet, TextField } from "./ui";

const ICON_OPTIONS = [
  { id: "leaf", label: "Leaf", Icon: Leaf },
  { id: "dumbbell", label: "Strength", Icon: Dumbbell },
  { id: "apple", label: "Fruit", Icon: Apple },
  { id: "milk", label: "Dairy", Icon: Milk },
  { id: "egg", label: "Protein", Icon: Egg },
  { id: "salad", label: "Veg", Icon: Salad },
  { id: "bean", label: "Pulses", Icon: Bean },
  { id: "nut", label: "Nuts", Icon: Nut },
  { id: "utensils", label: "Meal", Icon: Utensils },
  { id: "scale", label: "Check", Icon: Scale },
] as const;

export function ManageHabitsSheet({
  open,
  onClose,
  allHabits,
  onChanged,
  onNotify,
}: {
  open: boolean;
  onClose: () => void;
  allHabits: HabitDefinitionSummary[];
  onChanged: () => Promise<void>;
  onNotify: (msg: string, tone?: "neutral" | "danger") => void;
}) {
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<"DAILY" | "WEEKLY">("DAILY");
  const [targetCount, setTargetCount] = useState("1");
  const [icon, setIcon] = useState<string>("leaf");
  const [creating, setCreating] = useState(false);
  const [applyingPack, setApplyingPack] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  async function handleCreate() {
    const trimmed = label.trim();
    if (!trimmed) {
      onNotify("Give your custom habit a short name", "danger");
      return;
    }
    const parsedTarget = Math.max(1, Math.min(14, Math.round(Number(targetCount) || 1)));
    setCreating(true);
    try {
      await createCustomHabit({
        label: trimmed,
        kind,
        targetCount: parsedTarget,
        icon,
      });
      setLabel("");
      setTargetCount(kind === "WEEKLY" ? "3" : "1");
      await onChanged();
      onNotify(`Added "${trimmed}" to your ${kind.toLowerCase()} habits`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not add habit", "danger");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(habit: HabitDefinitionSummary) {
    setBusyKey(habit.key);
    try {
      await updateHabitDefinition(habit.key, { isActive: !habit.isActive });
      await onChanged();
      onNotify(
        habit.isActive
          ? `Paused "${habit.label}" (history preserved)`
          : `Restored "${habit.label}"`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not update habit", "danger");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDietPack() {
    setApplyingPack(true);
    try {
      const res = await applyDietHabitPack();
      await onChanged();
      if (res.updatedKeys.length === 0) {
        onNotify("Your default checklist already matches your diet profile");
      } else {
        onNotify("Tailored default habits to your diet profile");
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not apply diet pack", "danger");
    } finally {
      setApplyingPack(false);
    }
  }

  const activeHabits = allHabits.filter((h) => h.isActive);
  const archivedHabits = allHabits.filter((h) => !h.isActive);

  return (
    <Sheet open={open} onClose={onClose} title="Customize habits">
      <div className="space-y-5">
        {/* Create Custom Habit */}
        <div className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold">Add a custom habit</h3>
            <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-xs">
              {(["DAILY", "WEEKLY"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setKind(k);
                    setTargetCount(k === "WEEKLY" ? "3" : "1");
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    kind === k
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {k === "DAILY" ? "Daily" : "Weekly"}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <TextField
                id="custom-habit-label"
                label="Habit name"
                placeholder="e.g. 10 min stretch or Evening walk"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={60}
              />
            </div>
            <NumberField
              id="custom-habit-target"
              label={kind === "DAILY" ? "Per day" : "Days / week"}
              value={targetCount}
              onValueChange={setTargetCount}
              integerOnly
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Icon
            </span>
            <div className="flex flex-wrap gap-1.5">
              {ICON_OPTIONS.map((opt) => {
                const Icon = opt.Icon;
                const active = icon === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setIcon(opt.id)}
                    aria-label={opt.label}
                    aria-pressed={active}
                    className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${
                      active
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>

          <Button size="sm" onClick={() => void handleCreate()} loading={creating}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add habit
          </Button>
        </div>

        {/* Diet-aware pack */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--accent-soft)]/35 px-3.5 py-2.5">
          <div className="min-w-0 text-xs">
            <div className="font-medium text-[var(--text-primary)]">Diet-aware starter pack</div>
            <div className="text-[var(--text-secondary)]">
              Automatically hide defaults that don&apos;t match your diet profile (reversible).
            </div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            loading={applyingPack}
            onClick={() => void handleDietPack()}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Tailor defaults
          </Button>
        </div>

        {/* Active habits list */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Active ({activeHabits.length})
          </h3>
          <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-control)] border border-[var(--border-subtle)]">
            {activeHabits.map((h) => (
              <div
                key={h.key}
                className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {h.label}
                    </span>
                    {h.isCustom && (
                      <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-ink)]">
                        Custom
                      </span>
                    )}
                  </div>
                  <div className="font-metric text-xs text-[var(--text-muted)]">
                    {h.kind === "DAILY"
                      ? `Daily · ${h.targetCount ?? 1}/day`
                      : `Weekly · ${h.targetCount ?? 1} days/wk`}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busyKey === h.key}
                  onClick={() => void handleToggleActive(h)}
                >
                  <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                  Pause
                </Button>
              </div>
            ))}
          </div>
        </div>

        {/* Archived habits */}
        {archivedHabits.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Paused ({archivedHabits.length})
            </h3>
            <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/40">
              {archivedHabits.map((h) => (
                <div
                  key={h.key}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[var(--text-secondary)]">
                      {h.label}
                    </div>
                    <div className="text-xs text-[var(--text-muted)]">
                      History kept · {h.kind.toLowerCase()}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyKey === h.key}
                    onClick={() => void handleToggleActive(h)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Restore
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Done
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
