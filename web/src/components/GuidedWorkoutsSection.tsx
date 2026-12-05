import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Clock,
  Dumbbell,
  Edit3,
  Flame,
  Home,
  Play,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Wind,
} from "lucide-react";
import {
  estimateClientRoutineMinutes,
  fetchGuidedWorkoutCatalog,
  fetchUserWorkoutPlan,
  generateUserWorkoutPlan,
  previewPublicWorkoutPlan,
  saveUserWorkoutPlan,
  type EquipmentAccess,
  type ExperienceLevel,
  type GuidedExerciseSpec,
  type PlannedExerciseItem,
  type TrainerWorkoutRoutine,
  type UserWorkoutPlan,
  type WorkoutCategory,
  type WorkoutGoalFocus,
  type WorkoutPlanPreferences,
  type WorkoutStyle,
} from "../lib/api";
import { useI18n } from "../lib/i18n";
import { ExerciseAnimationSvg } from "./ExerciseAnimationSvg";
import { GuidedWorkoutPlayer } from "./GuidedWorkoutPlayer";
import { WorkoutPlanEditorSheet } from "./WorkoutPlanEditorSheet";
import { Button, Card, HelpGuideButton, Skeleton } from "./ui";

interface GuidedWorkoutsSectionProps {
  activeSubTab: "plan" | "library";
  guestMode?: boolean;
  onManualLogClick: () => void;
  onWorkoutAutoLogged?: () => void;
  onRequireAuth?: (actionLabel: string) => void;
}

function getTodayMondayIndex(): number {
  const jsDay = new Date().getDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 6 : jsDay - 1; // 0=Mon..6=Sun
}

export function GuidedWorkoutsSection({
  activeSubTab,
  guestMode = false,
  onManualLogClick,
  onWorkoutAutoLogged,
  onRequireAuth,
}: GuidedWorkoutsSectionProps) {
  const { t } = useI18n();

  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState<GuidedExerciseSpec[]>([]);
  const [routines, setRoutines] = useState<TrainerWorkoutRoutine[]>([]);
  const [plan, setPlan] = useState<UserWorkoutPlan | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Equipment & Goal Setup Wizard State
  const [showSetupForm, setShowSetupForm] = useState(false);
  const [equipmentAccess, setEquipmentAccess] = useState<EquipmentAccess>("HOME_NO_EQUIPMENT");
  const [goalFocus, setGoalFocus] = useState<WorkoutGoalFocus>("BALANCED");
  const [preferredMinutes, setPreferredMinutes] = useState<number>(25);
  const [daysPerWeek, setDaysPerWeek] = useState<number>(4);
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>("BEGINNER");
  const [generating, setGenerating] = useState(false);

  // Selected weekday in user's weekly plan
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(getTodayMondayIndex);

  // Trainer Library Filters
  const [filterStyle, setFilterStyle] = useState<WorkoutStyle | "ALL">("ALL");
  const [filterDuration, setFilterDuration] = useState<"ANY" | "SHORT" | "MED" | "LONG">("ANY");
  const [filterEquipment, setFilterEquipment] = useState<EquipmentAccess | "ANY">("ANY");
  const [expandedRoutineId, setExpandedRoutineId] = useState<string | null>(null);

  // Editor Sheet State (supports editing either a day in user's plan OR a trainer routine before starting)
  const [editorTarget, setEditorTarget] = useState<{
    mode: "PLAN_DAY" | "ROUTINE";
    dayIndex?: number;
    title: string;
    category: WorkoutCategory;
    exercises: PlannedExerciseItem[];
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Active Live Guided Player Session
  const [activeSession, setActiveSession] = useState<{
    title: string;
    category: WorkoutCategory;
    exercises: PlannedExerciseItem[];
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [catRes, planRes] = await Promise.all([
          fetchGuidedWorkoutCatalog(),
          guestMode ? Promise.resolve({ plan: null }) : fetchUserWorkoutPlan(),
        ]);
        if (cancelled) return;
        setCatalog(catRes.exercises);
        setRoutines(catRes.routines);
        if (planRes.plan) {
          setPlan(planRes.plan);
          setEquipmentAccess(planRes.plan.preferences.equipmentAccess);
          setGoalFocus(planRes.plan.preferences.goalFocus);
          setPreferredMinutes(planRes.plan.preferences.preferredMinutes);
          setDaysPerWeek(planRes.plan.preferences.daysPerWeek);
          setExperienceLevel(planRes.plan.preferences.experienceLevel);
          setShowSetupForm(false);
        } else {
          setShowSetupForm(true);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load guided workouts");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [guestMode]);

  async function handleGeneratePlan() {
    setGenerating(true);
    setError(null);
    const prefs: WorkoutPlanPreferences = {
      equipmentAccess,
      goalFocus,
      daysPerWeek,
      preferredMinutes,
      experienceLevel,
    };
    try {
      const res = guestMode
        ? await previewPublicWorkoutPlan(prefs)
        : await generateUserWorkoutPlan(prefs);
      setPlan(res.plan);
      setShowSetupForm(false);
      setSelectedDayIdx(getTodayMondayIndex());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate workout plan");
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveEditedExercises(
    nextExercises: PlannedExerciseItem[],
    startImmediately: boolean
  ) {
    if (!editorTarget) return;

    if (editorTarget.mode === "PLAN_DAY" && plan && editorTarget.dayIndex !== undefined) {
      const dayIdx = editorTarget.dayIndex;
      const updatedPlan: UserWorkoutPlan = {
        ...plan,
        updatedAt: new Date().toISOString(),
        days: plan.days.map((d) =>
          d.dayIndex === dayIdx
            ? {
                ...d,
                isRestDay: nextExercises.length === 0,
                estimatedMinutes: estimateClientRoutineMinutes(nextExercises),
                exercises: nextExercises,
              }
            : d
        ),
      };

      if (guestMode) {
        setPlan(updatedPlan);
        setEditorTarget(null);
        if (startImmediately && nextExercises.length > 0) {
          setActiveSession({
            title: editorTarget.title,
            category: editorTarget.category,
            exercises: nextExercises,
          });
        }
        return;
      }

      setSavingEdit(true);
      try {
        const res = await saveUserWorkoutPlan(updatedPlan);
        setPlan(res.plan);
        setEditorTarget(null);
        if (startImmediately && nextExercises.length > 0) {
          setActiveSession({
            title: editorTarget.title,
            category: editorTarget.category,
            exercises: nextExercises,
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save workout edits");
      } finally {
        setSavingEdit(false);
      }
      return;
    }

    // Routine customization before starting
    const sessionTitle = editorTarget.title;
    const sessionCategory = editorTarget.category;
    setEditorTarget(null);
    if (startImmediately && nextExercises.length > 0) {
      setActiveSession({
        title: sessionTitle,
        category: sessionCategory,
        exercises: nextExercises,
      });
    }
  }

  const filteredRoutines = useMemo(() => {
    return routines.filter((r) => {
      if (filterStyle !== "ALL" && r.style !== filterStyle) return false;
      if (filterEquipment !== "ANY" && r.equipmentTier !== filterEquipment) return false;
      if (filterDuration === "SHORT" && r.estimatedMinutes > 15) return false;
      if (filterDuration === "MED" && (r.estimatedMinutes <= 15 || r.estimatedMinutes > 30)) {
        return false;
      }
      if (filterDuration === "LONG" && r.estimatedMinutes <= 30) return false;
      return true;
    });
  }, [routines, filterStyle, filterDuration, filterEquipment]);

  const todayIdx = getTodayMondayIndex();
  const selectedDay = plan?.days[selectedDayIdx] ?? null;

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40 w-full rounded-2xl" />
        <Skeleton className="h-56 w-full rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger-ink)]"
        >
          {error}
        </div>
      )}

      {/* ─── TAB 1: MY PERSONALIZED PLAN & GUIDED WORKOUT ─── */}
      {activeSubTab === "plan" && (
        <>
          {showSetupForm || !plan ? (
            <Card padding="lg" className="space-y-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold">
                    {t("workouts.setupTitle")}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    {t("workouts.setupSubtitle")}
                  </p>
                </div>
                <HelpGuideButton
                  ariaLabel="How personalized workout plans work"
                  title="How Personalized Workout Plans Work"
                  intro="Answer 4 quick questions about your equipment and schedule. Dinachari builds a flexible 7-day plan you can edit anytime."
                  sections={[
                    {
                      heading: "1. Pick Home or Gym equipment",
                      steps: [
                        "Choose No Equipment, Home Dumbbells/Bands, or Full Gym. Your plan only includes moves you can actually do.",
                      ],
                    },
                    {
                      heading: "2. Customize any day freely",
                      steps: [
                        "Don't want an exercise? Remove it, swap it for another muscle-group move, or adjust sets, reps, and rest timers — total time updates live.",
                      ],
                    },
                    {
                      heading: "3. Start Guided with Live Audio Coach",
                      steps: [
                        "Follow animated form visuals, countdown timers, benefits, safety rules, and Inhale/Exhale voice guidance. Finishing auto-logs the workout with zero manual entry.",
                      ],
                    },
                  ]}
                />
              </div>

              {/* Q1: Equipment Access */}
              <div className="space-y-2.5">
                <label className="block text-sm font-medium">{t("workouts.qEquipment")}</label>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(
                    [
                      {
                        value: "HOME_NO_EQUIPMENT",
                        title: t("workouts.eqHomeNone"),
                        desc: t("workouts.eqHomeNoneDesc"),
                        icon: Home,
                      },
                      {
                        value: "HOME_DUMBBELLS",
                        title: t("workouts.eqHomeDb"),
                        desc: t("workouts.eqHomeDbDesc"),
                        icon: Dumbbell,
                      },
                      {
                        value: "GYM",
                        title: t("workouts.eqGym"),
                        desc: t("workouts.eqGymDesc"),
                        icon: Flame,
                      },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = equipmentAccess === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setEquipmentAccess(opt.value)}
                        className={`flex min-h-[76px] flex-col items-start rounded-2xl border p-3.5 text-left transition-colors ${
                          active
                            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-muted)]"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Icon
                            className={`h-4 w-4 ${
                              active ? "text-[var(--accent-ink)]" : "text-[var(--text-secondary)]"
                            }`}
                          />
                          <span className="text-sm font-semibold">{opt.title}</span>
                        </div>
                        <span className="mt-1 text-xs text-[var(--text-secondary)]">
                          {opt.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Q2: Primary Focus */}
              <div className="space-y-2.5">
                <label className="block text-sm font-medium">{t("workouts.qGoal")}</label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      { value: "STRENGTH_MUSCLE", label: t("workouts.goalStrength") },
                      { value: "FAT_LOSS_HIIT", label: t("workouts.goalHiit") },
                      { value: "YOGA_MOBILITY", label: t("workouts.goalYoga") },
                      { value: "BALANCED", label: t("workouts.goalBalanced") },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={goalFocus === opt.value}
                      onClick={() => setGoalFocus(opt.value)}
                      className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        goalFocus === opt.value
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Q3, Q4, Q5: Duration, Days/Week, Experience Level */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    {t("workouts.qDuration")}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[15, 25, 40].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        aria-pressed={preferredMinutes === mins}
                        onClick={() => setPreferredMinutes(mins)}
                        className={`min-h-[42px] rounded-xl border text-xs font-semibold font-metric ${
                          preferredMinutes === mins
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {mins}m
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    {t("workouts.qDays")}
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[3, 4, 5, 6].map((d) => (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={daysPerWeek === d}
                        onClick={() => setDaysPerWeek(d)}
                        className={`min-h-[42px] rounded-xl border text-xs font-semibold font-metric ${
                          daysPerWeek === d
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {d}d
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    {t("workouts.qLevel")}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { value: "BEGINNER", label: t("workouts.levelBeginner") },
                        { value: "INTERMEDIATE", label: t("workouts.levelIntermediate") },
                        { value: "ADVANCED", label: t("workouts.levelAdvanced") },
                      ] as const
                    ).map((lvl) => (
                      <button
                        key={lvl.value}
                        type="button"
                        aria-pressed={experienceLevel === lvl.value}
                        onClick={() => setExperienceLevel(lvl.value)}
                        className={`min-h-[42px] rounded-xl border px-1 text-[11px] font-semibold ${
                          experienceLevel === lvl.value
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                {plan ? (
                  <Button variant="ghost" onClick={() => setShowSetupForm(false)}>
                    {t("common.cancel")}
                  </Button>
                ) : (
                  <Button variant="ghost" onClick={onManualLogClick}>
                    {t("workouts.logManualBtn")}
                  </Button>
                )}
                <Button variant="primary" size="lg" loading={generating} onClick={handleGeneratePlan}>
                  <Sparkles className="mr-2 h-4 w-4" />
                  {t("workouts.generateBtn")}
                </Button>
              </div>
            </Card>
          ) : (
            <div className="space-y-4">
              {/* Weekly Day Selector Strip (Mon–Sun) */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {plan.days.map((d) => {
                    const isSelected = d.dayIndex === selectedDayIdx;
                    const isToday = d.dayIndex === todayIdx;
                    return (
                      <button
                        key={d.dayIndex}
                        type="button"
                        onClick={() => setSelectedDayIdx(d.dayIndex)}
                        className={`flex min-h-[48px] min-w-[56px] flex-col items-center justify-center rounded-2xl border px-2.5 py-1.5 text-xs transition-colors ${
                          isSelected
                            ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                        }`}
                      >
                        <span className="font-semibold">{d.dayLabel.slice(0, 3)}</span>
                        <span
                          className={`mt-0.5 text-[10px] font-metric ${
                            isSelected ? "text-white/90" : "text-[var(--text-tertiary)]"
                          }`}
                        >
                          {d.isRestDay ? "Rest" : `${d.estimatedMinutes}m`}
                        </span>
                        {isToday && (
                          <span
                            className={`mt-0.5 h-1 w-1 rounded-full ${
                              isSelected ? "bg-white" : "bg-[var(--accent)]"
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowSetupForm(true)}
                  >
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                    {t("workouts.rebuildBtn")}
                  </Button>
                  <HelpGuideButton
                    ariaLabel="Guided workout and auto-log guide"
                    title="Guided Workout & Auto-Log Guide"
                    intro="Start any workout directly inside Dinachari with live audio instructions, or log an already-finished workout manually."
                    sections={[
                      {
                        heading: "Start Guided = Zero Manual Logging",
                        steps: [
                          "When you follow a guided workout, Dinachari guides your pace, form rules, breathing (inhale/exhale), and countdowns — then saves your completed sets and duration automatically.",
                        ],
                      },
                      {
                        heading: "Flexible & Editable Plan",
                        steps: [
                          "Tap 'Customize plan' on any day to remove exercises you skip, swap moves, add new exercises, or adjust sets, reps, and rest seconds.",
                        ],
                      },
                      {
                        heading: "Already worked out offline?",
                        steps: [
                          "Use 'Log finished workout' anytime to quickly record a gym, walk, or run session manually.",
                        ],
                      },
                    ]}
                  />
                </div>
              </div>

              {/* Selected Day Hero Routine Card */}
              {selectedDay && (
                <Card padding="lg" className="space-y-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-[var(--accent-ink)]">
                        {selectedDay.dayIndex === todayIdx
                          ? `Today · ${selectedDay.dayLabel}`
                          : selectedDay.dayLabel}{" "}
                        ·{" "}
                        {plan.preferences.equipmentAccess === "GYM"
                          ? t("workouts.eqGym")
                          : plan.preferences.equipmentAccess === "HOME_DUMBBELLS"
                            ? t("workouts.eqHomeDb")
                            : t("workouts.eqHomeNone")}
                      </p>
                      <h2 className="font-display text-xl font-semibold tracking-tight">
                        {selectedDay.isRestDay ? t("workouts.restDayTitle") : selectedDay.title}
                      </h2>
                      <p className="text-sm text-[var(--text-secondary)]">
                        {selectedDay.isRestDay
                          ? t("workouts.restDayDesc")
                          : `${selectedDay.focusMuscles} · ${selectedDay.exercises.length} exercises`}
                      </p>
                    </div>

                    {!selectedDay.isRestDay && (
                      <div className="flex items-center gap-2 self-start rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-3.5 py-2">
                        <Clock className="h-4 w-4 text-[var(--accent-ink)]" />
                        <div>
                          <p className="text-[11px] text-[var(--text-tertiary)]">
                            {t("workouts.timeRequired")}
                          </p>
                          <p className="font-metric text-base font-bold tabular-nums">
                            ~{selectedDay.estimatedMinutes} {t("common.minutes")}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Primary Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    {!selectedDay.isRestDay && selectedDay.exercises.length > 0 && (
                      <Button
                        variant="primary"
                        size="lg"
                        onClick={() =>
                          setActiveSession({
                            title: selectedDay.title,
                            category: selectedDay.category,
                            exercises: selectedDay.exercises,
                          })
                        }
                      >
                        <Play className="mr-2 h-4 w-4" />
                        {t("workouts.startGuidedBtn")}
                      </Button>
                    )}

                    <Button
                      variant="secondary"
                      onClick={() =>
                        setEditorTarget({
                          mode: "PLAN_DAY",
                          dayIndex: selectedDay.dayIndex,
                          title: `${selectedDay.dayLabel}: ${selectedDay.title}`,
                          category: selectedDay.category,
                          exercises: selectedDay.exercises,
                        })
                      }
                    >
                      <Edit3 className="mr-1.5 h-4 w-4" />
                      {t("workouts.customizePlanBtn")}
                    </Button>

                    <Button variant="ghost" onClick={onManualLogClick}>
                      <Plus className="mr-1.5 h-4 w-4" />
                      {t("workouts.logManualBtn")}
                    </Button>
                  </div>

                  {/* Preview List of Today's Exercises */}
                  {!selectedDay.isRestDay && selectedDay.exercises.length > 0 && (
                    <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-2">
                      {selectedDay.exercises.map((ex, idx) => (
                        <div
                          key={ex.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-muted)] font-metric text-xs font-semibold text-[var(--text-secondary)]">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold">{ex.name}</p>
                              <p className="truncate text-xs text-[var(--text-secondary)]">
                                {ex.muscleGroup} · {ex.equipmentLabel}
                              </p>
                            </div>
                          </div>
                          <div className="text-right font-metric text-xs text-[var(--text-secondary)] tabular-nums">
                            <p className="font-semibold text-[var(--text-primary)]">
                              {ex.metricType === "DURATION"
                                ? `${ex.sets} × ${ex.durationSeconds ?? 35}s`
                                : `${ex.sets} × ${ex.reps ?? 12} reps`}
                            </p>
                            <p className="text-[11px] text-[var(--text-tertiary)]">
                              Rest {ex.restSeconds}s
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {guestMode && (
                    <p className="text-xs text-[var(--text-tertiary)]">
                      Guest preview mode — you can try editing and running the guided workout coach right now.{" "}
                      <button
                        type="button"
                        onClick={() => onRequireAuth?.("save your personalized weekly workout plan")}
                        className="font-semibold text-[var(--accent-ink)] underline"
                      >
                        {t("auth.signInGoogle")}
                      </button>{" "}
                      to save your plan and auto-log workouts.
                    </p>
                  )}
                </Card>
              )}
            </div>
          )}
        </>
      )}

      {/* ─── TAB 2: TRAINER-LED WORKOUTS LIBRARY (FILTERABLE) ─── */}
      {activeSubTab === "library" && (
        <div className="space-y-4">
          <Card className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filter trainer-led workouts</span>
            </div>

            {/* Style Filter Row */}
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { value: "ALL", label: t("workouts.filterAll") },
                  { value: "STRENGTH", label: t("workouts.filterStrength") },
                  { value: "HIIT", label: t("workouts.filterHiit") },
                  { value: "YOGA", label: t("workouts.filterYoga") },
                  { value: "MOBILITY", label: t("workouts.filterMobility") },
                ] as const
              ).map((st) => (
                <button
                  key={st.value}
                  type="button"
                  aria-pressed={filterStyle === st.value}
                  onClick={() => setFilterStyle(st.value)}
                  className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                    filterStyle === st.value
                      ? "bg-[var(--accent)] text-white"
                      : "bg-[var(--bg-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {/* Duration & Equipment Filters */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                {(
                  [
                    { value: "ANY", label: t("workouts.filterDurationAny") },
                    { value: "SHORT", label: t("workouts.filterDurationShort") },
                    { value: "MED", label: t("workouts.filterDurationMed") },
                    { value: "LONG", label: t("workouts.filterDurationLong") },
                  ] as const
                ).map((dur) => (
                  <button
                    key={dur.value}
                    type="button"
                    aria-pressed={filterDuration === dur.value}
                    onClick={() => setFilterDuration(dur.value)}
                    className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-medium ${
                      filterDuration === dur.value
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {dur.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Dumbbell className="h-3.5 w-3.5 text-[var(--text-tertiary)]" />
                {(
                  [
                    { value: "ANY", label: t("workouts.filterEquipAny") },
                    { value: "HOME_NO_EQUIPMENT", label: "No equipment" },
                    { value: "HOME_DUMBBELLS", label: "Home dumbbells" },
                    { value: "GYM", label: "Full gym" },
                  ] as const
                ).map((eq) => (
                  <button
                    key={eq.value}
                    type="button"
                    aria-pressed={filterEquipment === eq.value}
                    onClick={() => setFilterEquipment(eq.value)}
                    className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-medium ${
                      filterEquipment === eq.value
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {eq.label}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {/* Filtered Routine Cards Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredRoutines.map((routine) => {
              const expanded = expandedRoutineId === routine.id;
              const previewEx = routine.exercises[0];
              return (
                <Card key={routine.id} className="flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium text-[var(--accent-ink)]">
                          {routine.style} · {routine.equipmentLabel} · {routine.level.toLowerCase()}
                        </p>
                        <h3 className="mt-0.5 text-base font-semibold">{routine.title}</h3>
                      </div>
                      <span className="shrink-0 font-metric text-sm font-bold text-[var(--text-primary)] tabular-nums">
                        ~{routine.estimatedMinutes}m
                      </span>
                    </div>

                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {routine.subtitle}
                    </p>

                    <p className="text-xs text-[var(--text-tertiary)]">
                      {routine.focusMuscles} · {routine.exercises.length} exercises
                    </p>

                    {expanded && previewEx && (
                      <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
                        <ExerciseAnimationSvg
                          animationKey={previewEx.animationKey}
                          isPlaying={true}
                          inhalePhase={previewEx.inhalePhase}
                          exhalePhase={previewEx.exhalePhase}
                          compact
                        />
                        <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                          {routine.exercises.map((ex, i) => (
                            <li key={ex.id} className="flex items-center justify-between gap-2">
                              <span className="truncate">
                                {i + 1}. {ex.name}
                              </span>
                              <span className="shrink-0 font-metric tabular-nums">
                                {ex.metricType === "DURATION"
                                  ? `${ex.sets}×${ex.durationSeconds}s`
                                  : `${ex.sets}×${ex.reps}`}
                              </span>
                            </li>
                          ))}
                        </ul>
                        <p className="flex items-center gap-1.5 text-[11px] text-[var(--info-ink)]">
                          <Wind className="h-3.5 w-3.5 shrink-0" />
                          <span>Includes live voice countdown, form rules &amp; inhale/exhale coaching.</span>
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setExpandedRoutineId(expanded ? null : routine.id)}
                      >
                        <Calendar className="mr-1 h-3.5 w-3.5" />
                        {expanded ? "Hide preview" : "Preview"}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          setEditorTarget({
                            mode: "ROUTINE",
                            title: routine.title,
                            category: routine.category,
                            exercises: routine.exercises,
                          })
                        }
                      >
                        <Edit3 className="mr-1 h-3.5 w-3.5" />
                        Customize
                      </Button>
                    </div>

                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() =>
                        setActiveSession({
                          title: routine.title,
                          category: routine.category,
                          exercises: routine.exercises,
                        })
                      }
                    >
                      <Play className="mr-1.5 h-3.5 w-3.5" />
                      Start
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          {filteredRoutines.length === 0 && (
            <Card className="py-8 text-center text-sm text-[var(--text-secondary)]">
              No trainer routines match those filters. Try widening the duration or equipment filter.
            </Card>
          )}
        </div>
      )}

      {/* Flexible Plan / Routine Editor Sheet */}
      {editorTarget && (
        <WorkoutPlanEditorSheet
          open={Boolean(editorTarget)}
          onClose={() => setEditorTarget(null)}
          title={editorTarget.title}
          initialExercises={editorTarget.exercises}
          catalog={catalog}
          saving={savingEdit}
          onSave={(items, startNow) => void handleSaveEditedExercises(items, startNow)}
        />
      )}

      {/* Full-Screen Live Guided Workout Player */}
      {activeSession && (
        <GuidedWorkoutPlayer
          title={activeSession.title}
          category={activeSession.category}
          exercises={activeSession.exercises}
          guestMode={guestMode}
          onClose={() => setActiveSession(null)}
          onAutoLogged={onWorkoutAutoLogged}
          onRequireAuth={onRequireAuth}
        />
      )}
    </div>
  );
}
