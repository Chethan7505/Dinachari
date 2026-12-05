import { Award, Bookmark, Dumbbell, Edit2, Plus, Trash2 } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { GuidedWorkoutsSection } from "../components/GuidedWorkoutsSection";
import { LogWorkoutSheet } from "../components/LogWorkoutSheet";
import { useI18n } from "../lib/i18n";
import {
  Badge,
  Button,
  Card,
  ConfirmSheet,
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
import { flushOfflineQueue, getOfflineQueueAsync } from "../lib/offlineQueue";

const LazyWorkoutProgressChart = lazy(
  () => import("../components/charts/WorkoutProgressChart")
);

export function WorkoutsPage() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<"plan" | "library" | "history">(() => {
    const qTab = searchParams.get("tab");
    if (qTab === "library" || qTab === "history") return qTab;
    return "plan";
  });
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

  const [pendingQueueCount, setPendingQueueCount] = useState(0);
  const [pendingDelete, setPendingDelete] = useState<{
    title: string;
    description: string;
    action: () => Promise<void>;
  } | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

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
      if (eRes.exercises.length > 0) {
        setSelectedExerciseId((prev) => prev || eRes.exercises[0]!.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load workouts");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(selectedDate);
  }, [loadAll, selectedDate]);

  useEffect(() => {
    if (searchParams.get("action") === "log") {
      setEditingWorkout(null);
      setTemplateToStart(null);
      setSheetOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete("action");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!selectedExerciseId) return;
    void fetchExerciseProgression(selectedExerciseId)
      .then((res) => setProgression(res.points))
      .catch(() => setProgression([]));
  }, [selectedExerciseId, dash]);

  useEffect(() => {
    function syncQueueState() {
      void getOfflineQueueAsync().then((items) => {
        setPendingQueueCount(items.filter((q) => q.endpoint === "/api/workouts").length);
      });
    }
    syncQueueState();
    window.addEventListener("dinachari:offline-queue-changed", syncQueueState);
    return () => window.removeEventListener("dinachari:offline-queue-changed", syncQueueState);
  }, []);

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    setDeletingItem(true);
    setDeleteError(null);
    try {
      await pendingDelete.action();
      setPendingDelete(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete item");
    } finally {
      setDeletingItem(false);
    }
  }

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
          <h1 className="text-2xl font-semibold">{t("workouts.title")}</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {t("workouts.subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === "history" && (
            <DateNavigator
              date={dash.date}
              today={dash.today}
              canGoNext={dash.date < dash.today}
              onChange={(next) => setSelectedDate(next)}
            />
          )}
          {dash.isEditable && (
            <Button
              variant="secondary"
              onClick={() => {
                setEditingWorkout(null);
                setTemplateToStart(null);
                setSheetOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("workouts.logManualBtn")}
            </Button>
          )}
        </div>
      </div>

      {/* Primary Segmented Navigation: My Plan & Guided | Trainer Library | History & Progress */}
      <div
        role="tablist"
        aria-label="Workout workspace sections"
        className="flex flex-wrap gap-2"
      >
        {(
          [
            { id: "plan", label: t("workouts.tabPlan") },
            { id: "library", label: t("workouts.tabLibrary") },
            { id: "history", label: `${t("workouts.tabHistory")} (${w.totalSessions})` },
          ] as const
        ).map((tabItem) => {
          const active = activeTab === tabItem.id;
          return (
            <button
              key={tabItem.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tabItem.id)}
              className={`min-h-[42px] rounded-xl border px-4 text-sm font-medium transition-colors ${
                active
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
              }`}
            >
              {tabItem.label}
            </button>
          );
        })}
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

      {(activeTab === "plan" || activeTab === "library") && (
        <GuidedWorkoutsSection
          activeSubTab={activeTab}
          onManualLogClick={() => {
            setEditingWorkout(null);
            setTemplateToStart(null);
            setSheetOpen(true);
          }}
          onWorkoutAutoLogged={() => {
            void loadAll(dash.date);
          }}
        />
      )}

      {/* Weekly Fitness Summary, Templates, PRs, Progression & History */}
      {activeTab === "history" && (
        <>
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
                  onClick={() => {
                    setDeleteError(null);
                    setPendingDelete({
                      title: "Delete routine template?",
                      description: `Remove template "${tpl.name}"? Logged workouts will not be affected.`,
                      action: async () => {
                        await deleteWorkoutTemplate(tpl.id);
                        await loadAll(dash.date);
                      },
                    });
                  }}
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

      {/* Personal Records & Last-Session Highlights */}
      {dash.exercisePrs && dash.exercisePrs.length > 0 && (
        <Card>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Award className="h-4.5 w-4.5 text-[var(--accent-ink)]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold">Personal records</h2>
            </div>
            <span className="text-xs text-[var(--text-muted)]">Tap to view progression</span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {dash.exercisePrs.slice(0, 6).map((pr) => (
              <button
                key={pr.exerciseId}
                type="button"
                onClick={() => setSelectedExerciseId(pr.exerciseId)}
                className={`rounded-[var(--radius-control)] border p-3 text-left transition ${
                  selectedExerciseId === pr.exerciseId
                    ? "border-[var(--accent)] bg-[var(--accent-soft)]/60"
                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                    {pr.exerciseName}
                  </span>
                  {pr.prSummary && (
                    <Badge tone="accent">{pr.prSummary}</Badge>
                  )}
                </div>
                <div className="mt-1 font-metric text-xs text-[var(--text-secondary)]">
                  {pr.lastSessionSummary ? `Last: ${pr.lastSessionSummary}` : `${pr.sessionsLogged} sessions`}
                </div>
                {pr.lastSessionDate && (
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {pr.sessionsLogged} {pr.sessionsLogged === 1 ? "session" : "sessions"} ·{" "}
                    {pr.lastSessionDate}
                  </div>
                )}
              </button>
            ))}
          </div>
        </Card>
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
            <Suspense fallback={<Skeleton className="mt-4 h-56 w-full" />}>
              <LazyWorkoutProgressChart data={progression} />
            </Suspense>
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
                        onClick={() => {
                          setDeleteError(null);
                          setPendingDelete({
                            title: "Delete workout?",
                            description: `Remove ${session.title || WORKOUT_CATEGORY_LABELS[session.category]} on ${session.logDate}?`,
                            action: async () => {
                              await deleteWorkout(session.id);
                              await loadAll(dash.date);
                            },
                          });
                        }}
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
        </>
      )}

      <LogWorkoutSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        date={dash.date}
        initialWorkout={editingWorkout}
        initialTemplate={templateToStart}
        onSaved={() => void loadAll(dash.date)}
      />

      <ConfirmSheet
        open={Boolean(pendingDelete)}
        onClose={() => {
          setPendingDelete(null);
          setDeleteError(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
        title={pendingDelete?.title ?? "Delete item?"}
        description={pendingDelete?.description ?? ""}
        busy={deletingItem}
        error={deleteError}
      />
    </div>
  );
}

export default WorkoutsPage;
