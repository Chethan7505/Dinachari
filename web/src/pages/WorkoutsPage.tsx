import { Award, Bookmark, Dumbbell, Edit2, Plus, Trash2 } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { GuidedWorkoutsSection } from "../components/GuidedWorkoutsSection";
import { LogWorkoutSheet } from "../components/LogWorkoutSheet";
import { MilestonesCard } from "../components/MilestonesCard";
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
  const { t, tr } = useI18n();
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
          <h2 className="text-base font-semibold">
            {tr("This week", "ಈ ವಾರ", "इस सप्ताह")}
          </h2>
          <span className="text-xs text-[var(--text-secondary)]">
            {w.weekStart} — {w.weekEnd}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">
              {tr("Strength", "ಬಲ ತರಬೇತಿ", "स्ट्रेंथ")}
            </div>
            <div className="mt-0.5 text-lg font-semibold">
              {w.strengthSessions} / {w.strengthTarget}
            </div>
          </div>
          <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">
              {tr("Walking", "ನಡಿಗೆ", "वॉकिंग")}
            </div>
            <div className="mt-0.5 text-lg font-semibold">{w.walkingSessions}</div>
          </div>
          <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">
              {tr("Total sessions", "ಒಟ್ಟು ಅವಧಿಗಳು", "कुल सत्र")}
            </div>
            <div className="mt-0.5 text-lg font-semibold">{w.totalSessions}</div>
          </div>
          <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">
              {tr("Duration", "ಅವಧಿ", "अवधि")}
            </div>
            <div className="mt-0.5 text-lg font-semibold">
              {w.totalDurationMinutes} {tr("min", "ನಿಮಿಷ", "मिनट")}
            </div>
          </div>
        </div>

        <div className="mt-3">
          <ProgressBar
            value={w.strengthSessions}
            max={w.strengthTarget}
            label={tr("Weekly strength training progress", "ವಾರದ ಬಲ ತರಬೇತಿ ಪ್ರಗತಿ", "साप्ताहिक स्ट्रेंथ प्रगति")}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div className="w-44">
            <NumberField
              id="strength-target-input"
              label={tr("Weekly strength target", "ವಾರದ ಬಲ ಗುರಿ", "साप्ताहिक स्ट्रेंथ लक्ष्य")}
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
            {savingTarget
              ? tr("Saving...", "ಉಳಿಸಲಾಗುತ್ತಿದೆ...", "सहेजा जा रहा है...")
              : tr("Update target", "ಗುರಿ ನವೀಕರಿಸಿ", "लक्ष्य अपडेट करें")}
          </Button>
        </div>
      </Card>

      {/* Workout Templates */}
      {templates.length > 0 && dash.isEditable && (
        <section className="space-y-2.5">
          <h2 className="text-base font-semibold">
            {tr("Routine templates", "ದಿನಚರಿ ಟೆಂಪ್ಲೇಟ್‌ಗಳು", "रूटीन टेम्पलेट")}
          </h2>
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
              <h2 className="font-display text-base font-semibold">
                {tr("Personal records", "ವೈಯಕ್ತಿಕ ದಾಖಲೆಗಳು", "व्यक्तिगत रिकॉर्ड")}
              </h2>
            </div>
            <span className="text-xs text-[var(--text-muted)]">
              {tr("Tap to view progression", "ಪ್ರಗತಿ ನೋಡಲು ಒತ್ತಿ", "प्रगति देखने के लिए टैप करें")}
            </span>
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
                  {pr.lastSessionSummary ? `${tr("Last", "ಕೊನೆಯದು", "पिछला")}: ${pr.lastSessionSummary}` : `${pr.sessionsLogged} ${tr("sessions", "ಅವಧಿಗಳು", "सत्र")}`}
                </div>
                {pr.lastSessionDate && (
                  <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {pr.sessionsLogged} {tr("sessions", "ಅವಧಿಗಳು", "सत्र")} ·{" "}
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
              <h2 className="text-base font-semibold">
                {tr("Exercise progression", "ವ್ಯಾಯಾಮ ಪ್ರಗತಿ", "व्यायाम प्रगति")}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {tr(
                  "Review reps, weight, or duration across sessions.",
                  "ಅವಧಿಗಳಲ್ಲಿ ರೆಪ್ಸ್, ತೂಕ ಅಥವಾ ಸಮಯದ ಪ್ರಗತಿ ನೋಡಿ.",
                  "सत्रों में रेप्स, वजन या अवधि की प्रगति देखें।"
                )}
              </p>
            </div>
            <div className="w-56">
              <SelectField
                id="prog-ex-select"
                label={tr("Exercise", "ವ್ಯಾಯಾಮ", "व्यायाम")}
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
              {tr(
                "Log at least 2 completed sessions with this exercise to view its progression chart.",
                "ಪ್ರಗತಿ ಚಾರ್ಟ್ ನೋಡಲು ಈ ವ್ಯಾಯಾಮದ ಕನಿಷ್ಠ 2 ಅವಧಿಗಳನ್ನು ದಾಖಲಿಸಿ.",
                "प्रगति चार्ट देखने के लिए इस व्यायाम के कम से कम 2 सत्र दर्ज करें।"
              )}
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
        <h2 className="text-base font-semibold">
          {tr("Recent workouts", "ಇತ್ತೀಚಿನ ವ್ಯಾಯಾಮಗಳು", "हालिया वर्कआउट")}
        </h2>
        {dash.recentWorkouts.length === 0 ? (
          <EmptyState
            title={tr("No workouts logged yet", "ಇನ್ನೂ ವ್ಯಾಯಾಮ ದಾಖಲಾಗಿಲ್ಲ", "अभी कोई वर्कआउट दर्ज नहीं है")}
            description={tr(
              "Log a quick session or detailed exercises to track your weekly progress.",
              "ನಿಮ್ಮ ವಾರದ ಪ್ರಗತಿಯನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ವ್ಯಾಯಾಮವನ್ನು ದಾಖಲಿಸಿ.",
              "अपनी साप्ताहिक प्रगति ट्रैक करने के लिए वर्कआउट दर्ज करें।"
            )}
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
                  {tr("Log your first workout", "ನಿಮ್ಮ ಮೊದಲ ವ್ಯಾಯಾಮ ದಾಖಲಿಸಿ", "अपना पहला वर्कआउट दर्ज करें")}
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

      <MilestonesCard defaultKind="STRENGTH" filterKind="STRENGTH" />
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
