import { Bookmark, Dumbbell, Edit2, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { LogWorkoutSheet } from "../components/LogWorkoutSheet";
import {
  Badge,
  Button,
  Card,
  DateNavigator,
  EmptyState,
  NumberField,
  ProgressBar,
  SelectField,
  Skeleton,
} from "../components/ui";
import {
  deleteWorkout,
  deleteWorkoutTemplate,
  fetchExerciseProgression,
  fetchExercises,
  fetchWorkoutsDashboard,
  fetchWorkoutTemplates,
  updateStrengthTarget,
  WORKOUT_CATEGORY_LABELS,
  WORKOUT_STATUS_LABELS,
  type ExerciseProgressionPointRecord,
  type ExerciseRecord,
  type WorkoutSessionRecord,
  type WorkoutsDashboardResponse,
  type WorkoutTemplateRecord,
} from "../lib/api";
import { flushOfflineQueue, getOfflineQueue } from "../lib/offlineQueue";

export function WorkoutsPage() {
  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [dash, setDash] = useState<WorkoutsDashboardResponse | null>(null);
  const [templates, setTemplates] = useState<WorkoutTemplateRecord[]>([]);
  const [exercises, setExercises] = useState<ExerciseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingWorkout, setEditingWorkout] = useState<WorkoutSessionRecord | null>(null);
  const [templateToStart, setTemplateToStart] = useState<WorkoutTemplateRecord | null>(null);

  const [strengthTargetInput, setStrengthTargetInput] = useState("3");
  const [savingTarget, setSavingTarget] = useState(false);

  const [selectedExerciseId, setSelectedExerciseId] = useState("");
  const [progression, setProgression] = useState<ExerciseProgressionPointRecord[]>([]);

  const [pendingQueueCount, setPendingQueueCount] = useState(() =>
    getOfflineQueue().filter((q) => q.endpoint === "/api/workouts").length
  );

  const loadAll = useCallback(async (date?: string) => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, tRes, eRes] = await Promise.all([
        fetchWorkoutsDashboard(date),
        fetchWorkoutTemplates(),
        fetchExercises(),
      ]);
      setDash(dRes);
      setStrengthTargetInput(String(dRes.weeklySummary.strengthTarget));
      setTemplates(tRes.templates);
      setExercises(eRes.exercises);
      if (eRes.exercises.length > 0 && !selectedExerciseId) {
        setSelectedExerciseId(eRes.exercises[0]!.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load workouts");
    } finally {
      setLoading(false);
    }
  }, [selectedExerciseId]);

  useEffect(() => {
    void loadAll(selectedDate);
  }, [loadAll, selectedDate]);

  useEffect(() => {
    if (!selectedExerciseId) return;
    void fetchExerciseProgression(selectedExerciseId)
      .then((res) => setProgression(res.points))
      .catch(() => setProgression([]));
  }, [selectedExerciseId, dash]);

  useEffect(() => {
    function syncQueueState() {
      setPendingQueueCount(
        getOfflineQueue().filter((q) => q.endpoint === "/api/workouts").length
      );
    }
    window.addEventListener("dinachari:offline-queue-changed", syncQueueState);
    return () => window.removeEventListener("dinachari:offline-queue-changed", syncQueueState);
  }, []);

  async function handleSaveStrengthTarget() {
    const val = Number(strengthTargetInput);
    if (!Number.isInteger(val) || val < 1 || val > 14) {
      setError("Weekly strength target must be between 1 and 14 sessions.");
      return;
    }
    setSavingTarget(true);
    try {
      await updateStrengthTarget(val);
      await loadAll(dash?.date);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update target");
    } finally {
      setSavingTarget(false);
    }
  }

  if (loading && !dash) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (error && !dash) {
    return (
      <Card className="text-center">
        <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>
        <Button className="mt-4" onClick={() => void loadAll(selectedDate)}>Try again</Button>
      </Card>
    );
  }

  if (!dash) return null;

  const w = dash.weeklySummary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Workouts</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Log quick sessions or detailed sets and track strength progress.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DateNavigator
            date={dash.date}
            today={dash.today}
            canGoNext={dash.date < dash.today}
            onChange={(next) => setSelectedDate(next)}
          />
          {dash.isEditable && (
            <Button
              onClick={() => {
                setEditingWorkout(null);
                setTemplateToStart(null);
                setSheetOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Log workout
            </Button>
          )}
        </div>
      </div>

      {pendingQueueCount > 0 && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-3.5 py-2.5 text-xs text-[var(--amber-ink)]"
        >
          <span>{pendingQueueCount} workout(s) waiting to sync when online.</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void flushOfflineQueue().then(() => loadAll(dash.date))}
          >
            Sync now
          </Button>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}

      {/* Weekly Fitness Summary */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">This week</h2>
          <span className="text-xs text-[var(--text-secondary)]">
            {w.weekStart} to {w.weekEnd}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Strength</div>
            <div className="mt-0.5 text-lg font-semibold">
              {w.strengthSessions} / {w.strengthTarget}
            </div>
          </div>
          <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Walking</div>
            <div className="mt-0.5 text-lg font-semibold">{w.walkingSessions}</div>
          </div>
          <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Total sessions</div>
            <div className="mt-0.5 text-lg font-semibold">{w.totalSessions}</div>
          </div>
          <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Duration</div>
            <div className="mt-0.5 text-lg font-semibold">{w.totalDurationMinutes} min</div>
          </div>
        </div>

        <div className="mt-3">
          <ProgressBar
            value={w.strengthSessions}
            max={w.strengthTarget}
            label="Weekly strength training progress"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div className="w-44">
            <NumberField
              id="strength-target-input"
              label="Weekly strength target"
              integerOnly
              value={strengthTargetInput}
              onValueChange={setStrengthTargetInput}
            />
          </div>
          <Button
            size="sm"
            variant="secondary"
            disabled={savingTarget}
            onClick={() => void handleSaveStrengthTarget()}
          >
            {savingTarget ? "Saving..." : "Update target"}
          </Button>
        </div>
      </Card>

      {/* Workout Templates */}
      {templates.length > 0 && dash.isEditable && (
        <section className="space-y-2.5">
          <h2 className="text-base font-semibold">Routine templates</h2>
          <div className="flex flex-wrap gap-2">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm"
              >
                <button
                  type="button"
                  onClick={() => {
                    setEditingWorkout(null);
                    setTemplateToStart(tpl);
                    setSheetOpen(true);
                  }}
                  className="flex items-center gap-1.5 font-medium hover:text-[var(--accent-ink)]"
                >
                  <Bookmark className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                  {tpl.name}
                </button>
                <button
                  type="button"
                  onClick={() => void deleteWorkoutTemplate(tpl.id).then(() => loadAll(dash.date))}
                  aria-label={`Delete template ${tpl.name}`}
                  className="ml-1 rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Exercise Progression */}
      {exercises.length > 0 && (
        <Card>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Exercise progression</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Review reps, weight, or duration across sessions.
              </p>
            </div>
            <div className="w-56">
              <SelectField
                id="prog-ex-select"
                label="Exercise"
                value={selectedExerciseId}
                onChange={(e) => setSelectedExerciseId(e.target.value)}
              >
                {exercises.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name}
                  </option>
                ))}
              </SelectField>
            </div>
          </div>

          {progression.length < 2 ? (
            <p className="mt-3 text-xs text-[var(--text-muted)]">
              Log at least 2 completed sessions with this exercise to view its progression chart.
            </p>
          ) : (
            <div className="mt-4 h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={progression} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                  <XAxis dataKey="logDate" tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
                  <YAxis tick={{ fontSize: 12, fill: "var(--text-secondary)" }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="totalReps" name="Total reps" stroke="var(--accent)" strokeWidth={2} />
                  <Line type="monotone" dataKey="maxWeightKg" name="Max weight (kg)" stroke="var(--amber)" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      )}

      {/* Workout History */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold">Recent workouts</h2>
        {dash.recentWorkouts.length === 0 ? (
          <EmptyState
            title="No workouts logged yet"
            description="Log a quick session or detailed exercises to track your weekly progress."
            action={
              dash.isEditable ? (
                <Button
                  onClick={() => {
                    setEditingWorkout(null);
                    setTemplateToStart(null);
                    setSheetOpen(true);
                  }}
                >
                  <Dumbbell className="h-4 w-4" aria-hidden="true" />
                  Log your first workout
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-3">
            {dash.recentWorkouts.map((session) => (
              <Card key={session.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={session.status === "COMPLETED" ? "accent" : "neutral"}>
                        {WORKOUT_CATEGORY_LABELS[session.category]}
                      </Badge>
                      <span className="text-xs text-[var(--text-secondary)]">
                        {session.logDate}
                        {session.durationMinutes ? ` · ${session.durationMinutes} min` : ""}
                        {session.status !== "COMPLETED"
                          ? ` · ${WORKOUT_STATUS_LABELS[session.status]}`
                          : ""}
                      </span>
                    </div>
                    {session.title && (
                      <div className="mt-1 text-sm font-semibold">{session.title}</div>
                    )}
                  </div>

                  {dash.isEditable && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingWorkout(session);
                          setTemplateToStart(null);
                          setSheetOpen(true);
                        }}
                        aria-label="Edit workout"
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                      >
                        <Edit2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void deleteWorkout(session.id).then(() => loadAll(dash.date))
                        }
                        aria-label="Delete workout"
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {session.exercises.length > 0 && (
                  <ul className="mt-2.5 divide-y divide-[var(--border-subtle)] text-xs">
                    {session.exercises.map((ex) => (
                      <li key={ex.id} className="flex items-center justify-between gap-2 py-1.5">
                        <span className="font-medium text-[var(--text-primary)]">
                          {ex.exercise.name}
                        </span>
                        <span className="text-[var(--text-secondary)]">
                          {ex.sets.length} {ex.sets.length === 1 ? "set" : "sets"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {session.notes && (
                  <p className="mt-2 text-xs text-[var(--text-secondary)]">{session.notes}</p>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>

      <LogWorkoutSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        date={dash.date}
        initialWorkout={editingWorkout}
        initialTemplate={templateToStart}
        onSaved={() => void loadAll(dash.date)}
      />
    </div>
  );
}

export default WorkoutsPage;
