import { ArrowLeft, Award, BookmarkPlus, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
  createCustomExercise,
  createWorkout,
  createWorkoutTemplate,
  fetchExercises,
  fetchWorkoutExerciseHints,
  fetchWorkoutTemplates,
  updateWorkout,
  WORKOUT_CATEGORY_LABELS,
  WORKOUT_STATUS_LABELS,
  type ExerciseMetricType,
  type ExercisePrHintRecord,
  type ExerciseRecord,
  type WorkoutCategoryType,
  type WorkoutSessionRecord,
  type WorkoutStatusType,
  type WorkoutTemplateRecord,
} from "../lib/api";
import { parseDecimalInput } from "../lib/format";
import { enqueueOfflineAction } from "../lib/offlineQueue";
import { RestTimerBar } from "./RestTimerBar";
import { Button, NumberField, SelectField, Sheet, TextField } from "./ui";

interface SetDraft {
  localId: string;
  repsRaw: string;
  weightRaw: string;
  durationSecRaw: string;
  distanceMetersRaw: string;
  isWarmup: boolean;
}

interface ExerciseDraft {
  localId: string;
  exercise: ExerciseRecord;
  sets: SetDraft[];
}

export interface LogWorkoutSheetProps {
  open: boolean;
  onClose: () => void;
  date: string;
  initialWorkout?: WorkoutSessionRecord | null;
  initialTemplate?: WorkoutTemplateRecord | null;
  onSaved: (queuedOffline?: boolean) => void;
}

export function LogWorkoutSheet({
  open,
  onClose,
  date,
  initialWorkout = null,
  initialTemplate = null,
  onSaved,
}: LogWorkoutSheetProps) {
  const isEditing = Boolean(initialWorkout);
  const [step, setStep] = useState<"form" | "pickExercise" | "newExercise">("form");

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<WorkoutCategoryType>("STRENGTH");
  const [durationRaw, setDurationRaw] = useState("");
  const [effortRaw, setEffortRaw] = useState("");
  const [status, setStatus] = useState<WorkoutStatusType>("COMPLETED");
  const [notes, setNotes] = useState("");
  const [exercises, setExercises] = useState<ExerciseDraft[]>([]);

  // Library, templates & PR hints
  const [library, setLibrary] = useState<ExerciseRecord[]>([]);
  const [templates, setTemplates] = useState<WorkoutTemplateRecord[]>([]);
  const [hintsByExId, setHintsByExId] = useState<Record<string, ExercisePrHintRecord>>({});
  const [exQuery, setExQuery] = useState("");

  // Custom exercise form
  const [customExName, setCustomExName] = useState("");
  const [customExCat, setCustomExCat] = useState<WorkoutCategoryType>("STRENGTH");
  const [customExMetric, setCustomExMetric] = useState<ExerciseMetricType>("REPS");
  const [creatingEx, setCreatingEx] = useState(false);

  // Save as template
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [templateName, setTemplateName] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep("form");
    setError(null);
    setSaveAsTemplate(false);
    setTemplateName("");

    void fetchExercises().then((res) => setLibrary(res.exercises)).catch(() => {});
    void fetchWorkoutTemplates().then((res) => setTemplates(res.templates)).catch(() => {});
    void fetchWorkoutExerciseHints()
      .then((res) => setHintsByExId(res.byExerciseId))
      .catch(() => {});

    if (initialWorkout) {
      setTitle(initialWorkout.title ?? "");
      setCategory(initialWorkout.category);
      setDurationRaw(initialWorkout.durationMinutes ? String(initialWorkout.durationMinutes) : "");
      setEffortRaw(initialWorkout.perceivedEffort ? String(initialWorkout.perceivedEffort) : "");
      setStatus(initialWorkout.status);
      setNotes(initialWorkout.notes ?? "");
      setExercises(
        initialWorkout.exercises.map((ex) => ({
          localId: crypto.randomUUID(),
          exercise: {
            id: ex.exerciseId,
            ownerUserId: null,
            name: ex.exercise.name,
            category: ex.exercise.category,
            muscleGroup: null,
            equipment: null,
            description: null,
            metricType: ex.exercise.metricType,
            isCustom: false,
          },
          sets: ex.sets.map((s) => ({
            localId: crypto.randomUUID(),
            repsRaw: s.reps !== null ? String(s.reps) : "",
            weightRaw: s.weightKg !== null ? String(s.weightKg) : "",
            durationSecRaw: s.durationSeconds !== null ? String(s.durationSeconds) : "",
            distanceMetersRaw: s.distanceMeters !== null ? String(s.distanceMeters) : "",
            isWarmup: s.isWarmup,
          })),
        }))
      );
    } else if (initialTemplate) {
      applyTemplate(initialTemplate);
    } else {
      setTitle("");
      setCategory("STRENGTH");
      setDurationRaw("");
      setEffortRaw("");
      setStatus("COMPLETED");
      setNotes("");
      setExercises([]);
    }
  }, [open, initialWorkout, initialTemplate]);

  function applyTemplate(tpl: WorkoutTemplateRecord) {
    setTitle(tpl.name);
    setCategory(tpl.category);
    setExercises(
      tpl.exercises.map((ex) => ({
        localId: crypto.randomUUID(),
        exercise: {
          id: ex.exerciseId,
          ownerUserId: null,
          name: ex.exercise.name,
          category: ex.exercise.category,
          muscleGroup: null,
          equipment: null,
          description: null,
          metricType: ex.exercise.metricType,
          isCustom: false,
        },
        sets: Array.from({ length: Math.max(1, ex.defaultSets) }, () => ({
          localId: crypto.randomUUID(),
          repsRaw: ex.defaultReps !== null ? String(ex.defaultReps) : "",
          weightRaw: ex.defaultWeightKg !== null ? String(ex.defaultWeightKg) : "",
          durationSecRaw: ex.defaultDurationSeconds !== null ? String(ex.defaultDurationSeconds) : "",
          distanceMetersRaw: ex.defaultDistanceMeters !== null ? String(ex.defaultDistanceMeters) : "",
          isWarmup: false,
        })),
      }))
    );
  }

  function addExerciseToWorkout(ex: ExerciseRecord) {
    const defaultSet: SetDraft = {
      localId: crypto.randomUUID(),
      repsRaw: ex.metricType === "REPS" ? "10" : "",
      weightRaw: "",
      durationSecRaw: ex.metricType === "DURATION" ? "30" : "",
      distanceMetersRaw: ex.metricType === "DISTANCE" ? "1000" : "",
      isWarmup: false,
    };
    setExercises((prev) => [
      ...prev,
      { localId: crypto.randomUUID(), exercise: ex, sets: [defaultSet] },
    ]);
    setStep("form");
  }

  function addSet(exLocalId: string) {
    setExercises((prev) =>
      prev.map((e) => {
        if (e.localId !== exLocalId) return e;
        const last = e.sets[e.sets.length - 1];
        return {
          ...e,
          sets: [
            ...e.sets,
            {
              localId: crypto.randomUUID(),
              repsRaw: last?.repsRaw ?? "",
              weightRaw: last?.weightRaw ?? "",
              durationSecRaw: last?.durationSecRaw ?? "",
              distanceMetersRaw: last?.distanceMetersRaw ?? "",
              isWarmup: false,
            },
          ],
        };
      })
    );
  }

  function updateSet(exLocalId: string, setLocalId: string, patch: Partial<SetDraft>) {
    setExercises((prev) =>
      prev.map((e) =>
        e.localId === exLocalId
          ? { ...e, sets: e.sets.map((s) => (s.localId === setLocalId ? { ...s, ...patch } : s)) }
          : e
      )
    );
  }

  function removeSet(exLocalId: string, setLocalId: string) {
    setExercises((prev) =>
      prev.map((e) =>
        e.localId === exLocalId
          ? { ...e, sets: e.sets.filter((s) => s.localId !== setLocalId) }
          : e
      )
    );
  }

  function removeExercise(exLocalId: string) {
    setExercises((prev) => prev.filter((e) => e.localId !== exLocalId));
  }

  async function handleCreateCustomExercise() {
    setError(null);
    if (!customExName.trim()) {
      setError("Exercise name is required.");
      return;
    }
    setCreatingEx(true);
    try {
      const { exercise } = await createCustomExercise({
        name: customExName.trim(),
        category: customExCat,
        metricType: customExMetric,
      });
      setLibrary((prev) => [...prev, exercise]);
      setCustomExName("");
      addExerciseToWorkout(exercise);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create exercise");
    } finally {
      setCreatingEx(false);
    }
  }

  async function handleSave() {
    setError(null);
    const dur = durationRaw.trim() ? parseDecimalInput(durationRaw) : null;
    if (dur !== null && (Number.isNaN(dur) || dur < 1 || dur > 1440)) {
      setError("Duration must be between 1 and 1440 minutes.");
      return;
    }
    const effort = effortRaw.trim() ? Number(effortRaw.trim()) : null;
    if (effort !== null && (!Number.isInteger(effort) || effort < 1 || effort > 10)) {
      setError("Perceived effort must be a whole number from 1 to 10.");
      return;
    }

    const mappedExercises = exercises.map((ex) => ({
      exerciseId: ex.exercise.id,
      sets: ex.sets.map((s, idx) => ({
        setNumber: idx + 1,
        reps: s.repsRaw.trim() ? Number(s.repsRaw) : null,
        weightKg: s.weightRaw.trim() ? parseDecimalInput(s.weightRaw) : null,
        durationSeconds: s.durationSecRaw.trim() ? Number(s.durationSecRaw) : null,
        distanceMeters: s.distanceMetersRaw.trim() ? parseDecimalInput(s.distanceMetersRaw) : null,
        isWarmup: s.isWarmup,
      })),
    }));

    const payload = {
      title: title.trim() || null,
      category,
      date,
      durationMinutes: dur ? Math.round(dur) : null,
      perceivedEffort: effort,
      status,
      notes: notes.trim() || null,
      clientRequestId: crypto.randomUUID(),
      exercises: mappedExercises,
    };

    setSaving(true);
    try {
      if (isEditing && initialWorkout) {
        await updateWorkout(initialWorkout.id, payload);
        onSaved(false);
        onClose();
        return;
      }

      try {
        await createWorkout(payload);
        if (saveAsTemplate && templateName.trim() && mappedExercises.length > 0) {
          await createWorkoutTemplate({
            name: templateName.trim(),
            category,
            exercises: mappedExercises.map((ex) => ({
              exerciseId: ex.exerciseId,
              defaultSets: ex.sets.length,
              defaultReps: ex.sets[0]?.reps ?? null,
              defaultWeightKg: ex.sets[0]?.weightKg ?? null,
              defaultDurationSeconds: ex.sets[0]?.durationSeconds ?? null,
              defaultDistanceMeters: ex.sets[0]?.distanceMeters ?? null,
            })),
          }).catch(() => {});
        }
        onSaved(false);
        onClose();
      } catch (err) {
        // Offline fallback: queue for automatic sync when online
        if (!navigator.onLine || err instanceof TypeError) {
          await enqueueOfflineAction(
            "/api/workouts",
            payload,
            `${WORKOUT_CATEGORY_LABELS[category]}${dur ? ` · ${Math.round(dur)} min` : ""}`
          );
          onSaved(true);
          onClose();
          return;
        }
        throw err;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save workout");
    } finally {
      setSaving(false);
    }
  }

  const filteredLibrary = exQuery.trim()
    ? library.filter((e) => e.name.toLowerCase().includes(exQuery.trim().toLowerCase()))
    : library;

  const sheetTitle =
    step === "pickExercise"
      ? "Add exercise"
      : step === "newExercise"
        ? "Create custom exercise"
        : isEditing
          ? "Edit workout"
          : "Log workout";

  const sheetFooter =
    step === "pickExercise" ? (
      <div className="flex justify-between gap-2">
        <Button variant="ghost" onClick={() => setStep("form")}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </Button>
        <Button variant="secondary" onClick={() => setStep("newExercise")}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New exercise
        </Button>
      </div>
    ) : step === "newExercise" ? (
      <div className="flex justify-between gap-2">
        <Button variant="ghost" onClick={() => setStep("pickExercise")}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </Button>
        <Button onClick={() => void handleCreateCustomExercise()} disabled={creatingEx}>
          {creatingEx ? "Creating..." : "Create & add"}
        </Button>
      </div>
    ) : (
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button onClick={() => void handleSave()} disabled={saving}>
          {saving ? "Saving..." : isEditing ? "Save changes" : "Save workout"}
        </Button>
      </div>
    );

  return (
    <Sheet open={open} onClose={onClose} title={sheetTitle} footer={sheetFooter}>
      {step === "pickExercise" ? (
        <div className="space-y-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={exQuery}
              onChange={(e) => setExQuery(e.target.value)}
              placeholder="Search exercises (push-ups, squats, plank...)"
              autoFocus
              className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] pr-3 pl-9 text-base"
            />
          </div>

          <div className="space-y-1.5">
            {filteredLibrary.map((ex) => {
              const hint = hintsByExId[ex.id];
              return (
                <div
                  key={ex.id}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-medium">{ex.name}</div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {WORKOUT_CATEGORY_LABELS[ex.category]}
                      {ex.equipment ? ` · ${ex.equipment}` : ""}
                      {hint?.prSummary ? ` · PR ${hint.prSummary}` : ""}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`Add ${ex.name}`}
                    onClick={() => addExerciseToWorkout(ex)}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      ) : step === "newExercise" ? (
        <div className="space-y-4">
          <TextField
            id="new-ex-name"
            label="Exercise name"
            value={customExName}
            onChange={(e) => setCustomExName(e.target.value)}
            placeholder="e.g. Kettlebell swings"
          />
          <SelectField
            id="new-ex-cat"
            label="Category"
            value={customExCat}
            onChange={(e) => setCustomExCat(e.target.value as WorkoutCategoryType)}
          >
            {(Object.keys(WORKOUT_CATEGORY_LABELS) as WorkoutCategoryType[]).map((c) => (
              <option key={c} value={c}>
                {WORKOUT_CATEGORY_LABELS[c]}
              </option>
            ))}
          </SelectField>
          <SelectField
            id="new-ex-metric"
            label="Primary measurement"
            value={customExMetric}
            onChange={(e) => setCustomExMetric(e.target.value as ExerciseMetricType)}
          >
            <option value="REPS">Repetitions</option>
            <option value="DURATION">Duration (seconds)</option>
            <option value="DISTANCE">Distance (metres)</option>
          </SelectField>
          {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
        </div>
      ) : (
        <div className="space-y-4">
          {!isEditing && templates.length > 0 && (
            <SelectField
              id="workout-tpl-select"
              label="Start from template"
              value=""
              onChange={(e) => {
                const found = templates.find((t) => t.id === e.target.value);
                if (found) applyTemplate(found);
              }}
            >
              <option value="">Choose a routine template...</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </SelectField>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField
              id="workout-category"
              label="Activity"
              value={category}
              onChange={(e) => setCategory(e.target.value as WorkoutCategoryType)}
            >
              {(Object.keys(WORKOUT_CATEGORY_LABELS) as WorkoutCategoryType[]).map((c) => (
                <option key={c} value={c}>
                  {WORKOUT_CATEGORY_LABELS[c]}
                </option>
              ))}
            </SelectField>

            <NumberField
              id="workout-duration"
              label="Duration"
              unit="min"
              integerOnly
              value={durationRaw}
              onValueChange={setDurationRaw}
              placeholder="e.g. 45"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField
              id="workout-title"
              label="Title"
              optional
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Home strength workout"
            />
            <SelectField
              id="workout-status"
              label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value as WorkoutStatusType)}
            >
              {(Object.keys(WORKOUT_STATUS_LABELS) as WorkoutStatusType[]).map((st) => (
                <option key={st} value={st}>
                  {WORKOUT_STATUS_LABELS[st]}
                </option>
              ))}
            </SelectField>
          </div>

          {/* Built-in Rest Timer */}
          <RestTimerBar />

          {/* Detailed exercises (optional — quick log works without adding any) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Exercises ({exercises.length})</h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Optional — leave empty for a quick workout log.
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setStep("pickExercise")}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add exercise
              </Button>
            </div>

            {exercises.map((ex) => {
              const hint = hintsByExId[ex.exercise.id];
              return (
                <div
                  key={ex.localId}
                  className="space-y-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-sm font-semibold">{ex.exercise.name}</span>
                      {hint && (hint.lastSessionSummary || hint.prSummary) && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                          {hint.lastSessionSummary && (
                            <span className="rounded-md bg-[var(--bg-surface-muted)] px-2 py-0.5 font-metric text-[var(--text-secondary)]">
                              Last: {hint.lastSessionSummary}
                            </span>
                          )}
                          {hint.prSummary && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-metric font-medium text-[var(--accent-ink)]">
                              <Award className="h-3 w-3" aria-hidden="true" />
                              PR: {hint.prSummary}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeExercise(ex.localId)}
                      aria-label={`Remove ${ex.exercise.name}`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                <div className="space-y-2">
                  {ex.sets.map((st, idx) => (
                    <div key={st.localId} className="grid grid-cols-3 items-end gap-2">
                      {ex.exercise.metricType === "REPS" && (
                        <>
                          <NumberField
                            id={`reps-${st.localId}`}
                            label={`Set ${idx + 1} reps`}
                            integerOnly
                            value={st.repsRaw}
                            onValueChange={(v) => updateSet(ex.localId, st.localId, { repsRaw: v })}
                          />
                          <NumberField
                            id={`wt-${st.localId}`}
                            label="Weight (kg)"
                            optional
                            value={st.weightRaw}
                            onValueChange={(v) => updateSet(ex.localId, st.localId, { weightRaw: v })}
                          />
                        </>
                      )}
                      {ex.exercise.metricType === "DURATION" && (
                        <NumberField
                          id={`dur-${st.localId}`}
                          label={`Set ${idx + 1} sec`}
                          integerOnly
                          value={st.durationSecRaw}
                          onValueChange={(v) => updateSet(ex.localId, st.localId, { durationSecRaw: v })}
                        />
                      )}
                      {ex.exercise.metricType === "DISTANCE" && (
                        <>
                          <NumberField
                            id={`dist-${st.localId}`}
                            label={`Set ${idx + 1} m`}
                            value={st.distanceMetersRaw}
                            onValueChange={(v) => updateSet(ex.localId, st.localId, { distanceMetersRaw: v })}
                          />
                          <NumberField
                            id={`dur-${st.localId}`}
                            label="Sec"
                            integerOnly
                            value={st.durationSecRaw}
                            onValueChange={(v) => updateSet(ex.localId, st.localId, { durationSecRaw: v })}
                          />
                        </>
                      )}
                      <div className="flex min-h-[44px] items-center justify-between gap-1">
                        <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                          <input
                            type="checkbox"
                            checked={st.isWarmup}
                            onChange={(e) =>
                              updateSet(ex.localId, st.localId, { isWarmup: e.target.checked })
                            }
                            className="h-4 w-4 accent-[var(--accent)]"
                          />
                          Warmup
                        </label>
                        {ex.sets.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSet(ex.localId, st.localId)}
                            aria-label={`Remove set ${idx + 1} for ${ex.exercise.name}`}
                            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <Button size="sm" variant="ghost" onClick={() => addSet(ex.localId)}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add set
                </Button>
              </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <NumberField
              id="workout-effort"
              label="Perceived effort (1–10)"
              optional
              integerOnly
              value={effortRaw}
              onValueChange={setEffortRaw}
              placeholder="e.g. 7"
            />
            <TextField
              id="workout-notes"
              label="Notes"
              optional
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Home workout..."
            />
          </div>

          {!isEditing && exercises.length > 0 && (
            <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-3">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={saveAsTemplate}
                  onChange={(e) => setSaveAsTemplate(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <BookmarkPlus className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                Save as reusable workout template
              </label>
              {saveAsTemplate && (
                <TextField
                  id="workout-tpl-name"
                  label="Template name"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="e.g. Home strength workout"
                />
              )}
            </div>
          )}

          {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
        </div>
      )}
    </Sheet>
  );
}
