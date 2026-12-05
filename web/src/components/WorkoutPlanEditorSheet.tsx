import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import {
  estimateClientRoutineMinutes,
  type GuidedExerciseSpec,
  type PlannedExerciseItem,
} from "../lib/api";
import { useI18n } from "../lib/i18n";
import { Button, Sheet } from "./ui";

interface WorkoutPlanEditorSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  initialExercises: PlannedExerciseItem[];
  catalog: GuidedExerciseSpec[];
  saving?: boolean;
  onSave: (exercises: PlannedExerciseItem[], startImmediately: boolean) => void;
}

function specToPlannedItem(spec: GuidedExerciseSpec): PlannedExerciseItem {
  return {
    id: `${spec.slug}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    exerciseSlug: spec.slug,
    name: spec.name,
    category: spec.category,
    style: spec.style,
    muscleGroup: spec.muscleGroup,
    equipmentTier: spec.equipmentTier,
    equipmentLabel: spec.equipmentLabel,
    metricType: spec.metricType,
    sets: spec.defaultSets,
    reps: spec.defaultReps,
    weightKg: null,
    durationSeconds: spec.defaultDurationSeconds,
    restSeconds: spec.defaultRestSeconds,
    animationKey: spec.animationKey,
    benefits: [...spec.benefits],
    formRules: [...spec.formRules],
    breathingCue: spec.breathingCue,
    inhalePhase: spec.inhalePhase,
    exhalePhase: spec.exhalePhase,
    safetyNote: spec.safetyNote,
  };
}

export function WorkoutPlanEditorSheet({
  open,
  onClose,
  title,
  initialExercises,
  catalog,
  saving = false,
  onSave,
}: WorkoutPlanEditorSheetProps) {
  const { t } = useI18n();
  const [items, setItems] = useState<PlannedExerciseItem[]>(initialExercises);
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [swapTargetIndex, setSwapTargetIndex] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [styleFilter, setStyleFilter] = useState<string>("ALL");

  // Keep local state in sync when sheet opens with a new day/routine
  useMemo(() => {
    if (open) {
      setItems(initialExercises);
      setShowAddPicker(false);
      setSwapTargetIndex(null);
      setSearchQuery("");
      setStyleFilter("ALL");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, title]);

  const estimatedMinutes = useMemo(() => estimateClientRoutineMinutes(items), [items]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((ex) => {
      if (styleFilter !== "ALL" && ex.style !== styleFilter) return false;
      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        ex.muscleGroup.toLowerCase().includes(q) ||
        ex.equipmentLabel.toLowerCase().includes(q)
      );
    });
  }, [catalog, searchQuery, styleFilter]);

  function updateItem(idx: number, patch: Partial<PlannedExerciseItem>) {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }

  function removeItem(idx: number) {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  }

  function moveItem(idx: number, delta: -1 | 1) {
    setItems((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      if (!moved) return prev;
      copy.splice(target, 0, moved);
      return copy;
    });
  }

  function handleSelectFromCatalog(spec: GuidedExerciseSpec) {
    const planned = specToPlannedItem(spec);
    if (swapTargetIndex !== null) {
      setItems((prev) => prev.map((it, i) => (i === swapTargetIndex ? planned : it)));
      setSwapTargetIndex(null);
    } else {
      setItems((prev) => [...prev, planned]);
      setShowAddPicker(false);
    }
    setSearchQuery("");
  }

  const pickerOpen = showAddPicker || swapTargetIndex !== null;

  return (
    <Sheet open={open} onClose={onClose} title={`${t("workouts.editorTitle")} — ${title}`}>
      <div className="space-y-4">
        {/* Live Estimated Time Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-4 py-3">
          <div className="flex items-center gap-2 text-sm">
            <Clock className="h-4 w-4 text-[var(--accent-ink)]" />
            <span className="text-[var(--text-secondary)]">{t("workouts.timeRequired")}:</span>
            <span className="font-metric font-semibold text-[var(--text-primary)] tabular-nums">
              ~{estimatedMinutes} {t("common.minutes")}
            </span>
            <span className="text-xs text-[var(--text-tertiary)]">
              · {items.length} exercises
            </span>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setSwapTargetIndex(null);
              setShowAddPicker((v) => !v);
            }}
          >
            <Plus className="mr-1 h-3.5 w-3.5" />
            {t("workouts.addExercise")}
          </Button>
        </div>

        {/* Add / Swap Exercise Picker */}
        {pickerOpen && (
          <div className="space-y-3 rounded-2xl border border-[var(--accent)] bg-[var(--bg-surface)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[var(--accent-ink)]">
                {swapTargetIndex !== null
                  ? `Swap "${items[swapTargetIndex]?.name ?? "exercise"}" with:`
                  : "Pick an exercise to add"}
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowAddPicker(false);
                  setSwapTargetIndex(null);
                }}
                className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {t("common.close")}
              </button>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search muscle group or exercise (e.g. chest, legs, yoga)..."
                className="h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] pl-9 pr-3 text-sm placeholder:italic placeholder:text-[var(--text-tertiary)]"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(["ALL", "STRENGTH", "HIIT", "YOGA", "MOBILITY"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStyleFilter(st)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    styleFilter === st
                      ? "bg-[var(--accent)] text-white"
                      : "bg-[var(--bg-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {st === "ALL" ? "All" : st}
                </button>
              ))}
            </div>

            <div className="max-h-56 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-xl border border-[var(--border-subtle)]">
              {filteredCatalog.map((ex) => (
                <button
                  key={ex.slug}
                  type="button"
                  onClick={() => handleSelectFromCatalog(ex)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-[var(--bg-muted)]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{ex.name}</p>
                    <p className="truncate text-xs text-[var(--text-secondary)]">
                      {ex.muscleGroup} · {ex.equipmentLabel} ·{" "}
                      {ex.metricType === "DURATION"
                        ? `${ex.defaultSets}×${ex.defaultDurationSeconds}s`
                        : `${ex.defaultSets}×${ex.defaultReps} reps`}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-[var(--accent-ink)]">
                    {swapTargetIndex !== null ? "Swap" : "Add"}
                  </span>
                </button>
              ))}
              {filteredCatalog.length === 0 && (
                <p className="p-4 text-center text-xs text-[var(--text-tertiary)]">
                  No exercises matched your filter.
                </p>
              )}
            </div>
          </div>
        )}

        {/* Editable Exercise List */}
        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] p-6 text-center text-sm text-[var(--text-secondary)]">
            No exercises in this session yet — add an exercise above or save as a rest day.
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map((ex, idx) => (
              <div
                key={ex.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{ex.name}</p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {ex.muscleGroup} · {ex.equipmentLabel}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveItem(idx, -1)}
                      disabled={idx === 0}
                      aria-label="Move exercise up"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] disabled:opacity-35"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveItem(idx, 1)}
                      disabled={idx === items.length - 1}
                      aria-label="Move exercise down"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] disabled:opacity-35"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddPicker(false);
                        setSwapTargetIndex(idx);
                      }}
                      title={t("workouts.swapExercise")}
                      className="flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-ink)]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      {t("workouts.swapExercise")}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      aria-label={`Remove ${ex.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--danger-ink)] hover:bg-[var(--danger-soft)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Sets / Reps or Duration / Rest Controls */}
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Sets
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={ex.sets}
                      onChange={(e) =>
                        updateItem(idx, {
                          sets: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                        })
                      }
                      className="mt-1 h-9 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-sm font-metric"
                    />
                  </div>

                  {ex.metricType === "DURATION" ? (
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                        Hold / Go (sec)
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={300}
                        step={5}
                        value={ex.durationSeconds ?? 35}
                        onChange={(e) =>
                          updateItem(idx, {
                            durationSeconds: Math.max(
                              10,
                              Math.min(300, Number(e.target.value) || 30)
                            ),
                          })
                        }
                        className="mt-1 h-9 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-sm font-metric"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                        Reps
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={ex.reps ?? 12}
                        onChange={(e) =>
                          updateItem(idx, {
                            reps: Math.max(1, Math.min(100, Number(e.target.value) || 10)),
                          })
                        }
                        className="mt-1 h-9 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-sm font-metric"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Rest (sec)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={240}
                      step={5}
                      value={ex.restSeconds}
                      onChange={(e) =>
                        updateItem(idx, {
                          restSeconds: Math.max(
                            10,
                            Math.min(240, Number(e.target.value) || 30)
                          ),
                        })
                      }
                      className="mt-1 h-9 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-sm font-metric"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="secondary"
            loading={saving}
            onClick={() => onSave(items, false)}
          >
            {t("workouts.saveChanges")}
          </Button>
          {items.length > 0 && (
            <Button
              variant="primary"
              loading={saving}
              onClick={() => onSave(items, true)}
            >
              <Play className="mr-1.5 h-4 w-4" />
              {t("workouts.saveAndStart")}
            </Button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
