import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  Wind,
  X,
} from "lucide-react";
import {
  completeGuidedWorkout,
  type PlannedExerciseItem,
  type WorkoutCategory,
} from "../lib/api";
import { useI18n } from "../lib/i18n";
import {
  buildBreathingCueSpeech,
  buildCountdownSpeech,
  buildExerciseIntroSpeech,
  buildRestSpeech,
  isSpeechSupported,
  playCountdownTick,
  playGoChime,
  playRestCompleteChime,
  playWorkoutCompleteChime,
  speakCoachCue,
  stopCoachSpeech,
} from "../lib/workoutAudio";
import { ExerciseAnimationSvg } from "./ExerciseAnimationSvg";
import { Button, Card } from "./ui";

interface CompletedSetRecord {
  setNumber: number;
  reps: number | null;
  weightKg: number | null;
  durationSeconds: number | null;
}

interface CompletedExerciseRecord {
  exerciseSlug: string;
  name: string;
  category: WorkoutCategory;
  muscleGroup: string;
  equipmentLabel: string;
  metricType: "REPS" | "DURATION" | "DISTANCE";
  sets: CompletedSetRecord[];
}

export interface GuidedWorkoutPlayerProps {
  title: string;
  category: WorkoutCategory;
  exercises: PlannedExerciseItem[];
  guestMode?: boolean;
  onClose: () => void;
  onAutoLogged?: () => void;
  onRequireAuth?: (actionLabel: string) => void;
}

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function GuidedWorkoutPlayer({
  title,
  category,
  exercises,
  guestMode = false,
  onClose,
  onAutoLogged,
  onRequireAuth,
}: GuidedWorkoutPlayerProps) {
  const { lang, t } = useI18n();

  const [exIdx, setExIdx] = useState(0);
  const [setIdx, setSetIdx] = useState(0);
  const [phase, setPhase] = useState<"WORK" | "REST" | "SUMMARY">("WORK");
  const [isPaused, setIsPaused] = useState(false);

  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [beepsEnabled, setBeepsEnabled] = useState(true);

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [phaseRemainingSec, setPhaseRemainingSec] = useState<number>(() => {
    const first = exercises[0];
    return first?.metricType === "DURATION" ? (first.durationSeconds ?? 35) : 0;
  });
  const [phaseTotalSec, setPhaseTotalSec] = useState<number>(() => {
    const first = exercises[0];
    return first?.metricType === "DURATION" ? (first.durationSeconds ?? 35) : 0;
  });

  // Quick on-the-fly rep / weight adjustment for current rep-based set
  const [currentReps, setCurrentReps] = useState<number>(exercises[0]?.reps ?? 12);
  const [currentWeightKg, setCurrentWeightKg] = useState<string>(
    exercises[0]?.weightKg != null ? String(exercises[0].weightKg) : ""
  );

  // Completed log buffer for automatic logging on finish
  const [completedMap, setCompletedMap] = useState<Map<number, CompletedExerciseRecord>>(
    () => new Map()
  );
  const [perceivedEffort, setPerceivedEffort] = useState<number | null>(null);
  const [savingLog, setSavingLog] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedSuccessfully, setSavedSuccessfully] = useState(false);

  const startedAtRef = useRef<string>(new Date().toISOString());
  const clientRequestIdRef = useRef<string>(
    `guided-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const autoSaveTriggeredRef = useRef(false);

  const currentExercise = exercises[exIdx];
  const nextExercise = exercises[exIdx + 1] ?? null;

  const totalSteps = useMemo(
    () => exercises.reduce((acc, ex) => acc + Math.max(1, ex.sets), 0),
    [exercises]
  );
  const completedSteps = useMemo(() => {
    let done = 0;
    for (let i = 0; i < exIdx; i++) {
      done += Math.max(1, exercises[i]?.sets ?? 1);
    }
    done += setIdx;
    return phase === "SUMMARY" ? totalSteps : Math.min(done, totalSteps);
  }, [exercises, exIdx, setIdx, phase, totalSteps]);

  // Stop speech cleanly on unmount
  useEffect(() => {
    return () => stopCoachSpeech();
  }, []);

  // Live session elapsed clock
  useEffect(() => {
    if (isPaused || phase === "SUMMARY") return;
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isPaused, phase]);

  // Sync current exercise defaults + announce voice guidance whenever exercise/set enters WORK
  useEffect(() => {
    if (phase !== "WORK" || !currentExercise) return;
    setCurrentReps(currentExercise.reps ?? 12);
    setCurrentWeightKg(
      currentExercise.weightKg != null ? String(currentExercise.weightKg) : ""
    );

    if (currentExercise.metricType === "DURATION") {
      const dur = Math.max(10, currentExercise.durationSeconds ?? 35);
      setPhaseRemainingSec(dur);
      setPhaseTotalSec(dur);
    } else {
      setPhaseRemainingSec(0);
      setPhaseTotalSec(0);
    }

    playGoChime(beepsEnabled);
    const intro = buildExerciseIntroSpeech(
      currentExercise,
      setIdx + 1,
      currentExercise.sets,
      lang
    );
    speakCoachCue(intro, voiceEnabled, lang, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exIdx, setIdx, phase]);

  function recordCompletedSet(
    idx: number,
    ex: PlannedExerciseItem,
    setNumber: number,
    record: { reps: number | null; weightKg: number | null; durationSeconds: number | null }
  ) {
    setCompletedMap((prev) => {
      const next = new Map(prev);
      const existing = next.get(idx) ?? {
        exerciseSlug: ex.exerciseSlug,
        name: ex.name,
        category: ex.category,
        muscleGroup: ex.muscleGroup,
        equipmentLabel: ex.equipmentLabel,
        metricType: ex.metricType,
        sets: [],
      };
      next.set(idx, {
        ...existing,
        sets: [
          ...existing.sets,
          {
            setNumber,
            reps: record.reps,
            weightKg: record.weightKg,
            durationSeconds: record.durationSeconds,
          },
        ],
      });
      return next;
    });
  }

  function advanceAfterSet(ex: PlannedExerciseItem) {
    const hasMoreSets = setIdx + 1 < ex.sets;
    const hasMoreExercises = exIdx + 1 < exercises.length;

    if (!hasMoreSets && !hasMoreExercises) {
      playWorkoutCompleteChime(beepsEnabled);
      speakCoachCue(
        lang === "kn"
          ? "ಅಭಿನಂದನೆಗಳು! ಇಂದಿನ ವ್ಯಾಯಾಮ ಪೂರ್ಣಗೊಂಡಿದೆ."
          : lang === "hi"
            ? "बधाई हो! आज का वर्कआउट पूरा हो गया।"
            : "Awesome work! You completed today's guided workout.",
        voiceEnabled,
        lang,
        true
      );
      setPhase("SUMMARY");
      return;
    }

    const restSec = Math.max(10, ex.restSeconds || 30);
    setPhase("REST");
    setPhaseRemainingSec(restSec);
    setPhaseTotalSec(restSec);

    const upcomingName = hasMoreSets ? `${ex.name} (Set ${setIdx + 2})` : nextExercise?.name ?? null;
    speakCoachCue(buildRestSpeech(restSec, upcomingName, lang), voiceEnabled, lang, true);
  }

  function moveFromRestToNextWork() {
    if (!currentExercise) {
      setPhase("SUMMARY");
      return;
    }
    playRestCompleteChime(beepsEnabled);
    if (setIdx + 1 < currentExercise.sets) {
      setSetIdx((s) => s + 1);
      setPhase("WORK");
    } else if (exIdx + 1 < exercises.length) {
      setExIdx((e) => e + 1);
      setSetIdx(0);
      setPhase("WORK");
    } else {
      setPhase("SUMMARY");
    }
  }

  // Countdown tick engine for DURATION exercises and REST breaks
  useEffect(() => {
    if (isPaused || phase === "SUMMARY") return;
    const isTimedWork = phase === "WORK" && currentExercise?.metricType === "DURATION";
    const isRest = phase === "REST";
    if (!isTimedWork && !isRest) return;

    const id = window.setInterval(() => {
      setPhaseRemainingSec((prev) => {
        const next = prev - 1;

        if (next === 3 || next === 2 || next === 1) {
          playCountdownTick(beepsEnabled);
          speakCoachCue(buildCountdownSpeech(next, lang), voiceEnabled, lang, true);
        } else if (
          isTimedWork &&
          currentExercise &&
          phaseTotalSec >= 24 &&
          next === Math.floor(phaseTotalSec / 2)
        ) {
          speakCoachCue(
            buildBreathingCueSpeech(
              currentExercise.inhalePhase,
              currentExercise.exhalePhase,
              lang
            ),
            voiceEnabled,
            lang,
            false
          );
        }

        if (next <= 0) {
          window.setTimeout(() => {
            if (isTimedWork && currentExercise) {
              recordCompletedSet(exIdx, currentExercise, setIdx + 1, {
                reps: null,
                weightKg: null,
                durationSeconds: currentExercise.durationSeconds ?? phaseTotalSec,
              });
              advanceAfterSet(currentExercise);
            } else if (isRest) {
              moveFromRestToNextWork();
            }
          }, 0);
          return 0;
        }
        return next;
      });
    }, 1000);

    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPaused, phase, exIdx, setIdx, currentExercise, phaseTotalSec, beepsEnabled, voiceEnabled, lang]);

  function handleCompleteRepSet() {
    if (!currentExercise) return;
    const parsedWeight =
      currentWeightKg.trim() !== "" && !Number.isNaN(Number(currentWeightKg))
        ? Number(currentWeightKg)
        : null;
    recordCompletedSet(exIdx, currentExercise, setIdx + 1, {
      reps: Math.max(1, currentReps),
      weightKg: parsedWeight,
      durationSeconds: null,
    });
    advanceAfterSet(currentExercise);
  }

  function handleSkipExercise() {
    stopCoachSpeech();
    if (exIdx + 1 < exercises.length) {
      setExIdx((e) => e + 1);
      setSetIdx(0);
      setPhase("WORK");
    } else {
      setPhase("SUMMARY");
    }
  }

  function handleReplayRulesAloud() {
    if (!currentExercise) return;
    const text = buildExerciseIntroSpeech(currentExercise, 1, currentExercise.sets, lang);
    speakCoachCue(text, true, lang, true);
  }

  async function saveGuidedSession(effortOverride?: number | null) {
    if (guestMode) {
      onRequireAuth?.("save this guided workout to your log");
      return;
    }
    if (savingLog || savedSuccessfully) return;

    setSavingLog(true);
    setSaveError(null);
    try {
      const loggedExercises = Array.from(completedMap.values());
      const durationMinutes = Math.max(1, Math.round(elapsedSeconds / 60) || 1);
      await completeGuidedWorkout({
        title,
        category,
        startedAt: startedAtRef.current,
        endedAt: new Date().toISOString(),
        durationMinutes,
        perceivedEffort: effortOverride ?? perceivedEffort,
        notes:
          loggedExercises.length > 0
            ? `Completed ${loggedExercises.length} guided exercises with live audio coach`
            : "Completed guided workout session",
        clientRequestId: clientRequestIdRef.current,
        exercises: loggedExercises,
      });
      setSavedSuccessfully(true);
      onAutoLogged?.();
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Could not automatically save workout"
      );
    } finally {
      setSavingLog(false);
    }
  }

  // Automatically log finished workouts for signed-in users so zero manual logging is required!
  useEffect(() => {
    if (phase === "SUMMARY" && !guestMode && !autoSaveTriggeredRef.current) {
      autoSaveTriggeredRef.current = true;
      void saveGuidedSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, guestMode]);

  const progressPct = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;
  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    phaseTotalSec > 0
      ? ringCircumference * (1 - Math.max(0, phaseRemainingSec) / phaseTotalSec)
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
      role="dialog"
      aria-modal="true"
      aria-label={`Guided workout: ${title}`}
    >
      {/* Compact Sticky Top Bar */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{title}</p>
          <p className="text-xs text-[var(--text-secondary)] font-metric tabular-nums">
            {phase === "SUMMARY"
              ? "Session complete"
              : `Exercise ${exIdx + 1} of ${exercises.length} · ${formatClock(elapsedSeconds)}`}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {isSpeechSupported() && (
            <button
              type="button"
              onClick={() => {
                const next = !voiceEnabled;
                setVoiceEnabled(next);
                if (!next) stopCoachSpeech();
              }}
              aria-pressed={voiceEnabled}
              title={voiceEnabled ? t("workouts.coachVoiceOn") : t("workouts.coachVoiceOff")}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors ${
                voiceEnabled
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-secondary)]"
              }`}
            >
              {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              <span className="hidden sm:inline">
                {voiceEnabled ? t("workouts.coachVoiceOn") : t("workouts.coachVoiceOff")}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setBeepsEnabled((b) => !b)}
            aria-pressed={beepsEnabled}
            className={`min-h-[40px] rounded-xl border px-2.5 text-xs font-medium transition-colors ${
              beepsEnabled
                ? "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-muted)] text-[var(--text-tertiary)]"
            }`}
          >
            {beepsEnabled ? t("workouts.coachBeepsOn") : t("workouts.coachBeepsOff")}
          </button>

          <button
            type="button"
            onClick={() => {
              stopCoachSpeech();
              onClose();
            }}
            aria-label="Close guided workout"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Thin Overall Progress Strip */}
      <div className="h-1.5 w-full shrink-0 bg-[var(--bg-muted)]">
        <div
          className="h-full bg-[var(--accent)] transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Main Scrollable Stage */}
      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className="mx-auto w-full max-w-3xl space-y-5">
          {phase === "SUMMARY" ? (
            <Card padding="lg" className="space-y-5 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-ink)]">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-semibold">Workout complete!</h2>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  {title} · {formatClock(elapsedSeconds)} elapsed · {completedMap.size} exercises logged
                </p>
              </div>

              {guestMode ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4 text-sm text-[var(--text-secondary)]">
                  <p>
                    You tried the guided player in Guest Mode. Sign in with Google to automatically
                    save sessions, track weekly strength targets, and view progression PRs.
                  </p>
                  <div className="mt-3 flex justify-center">
                    <Button
                      variant="primary"
                      onClick={() => onRequireAuth?.("save this completed workout")}
                    >
                      {t("auth.signInGoogle")}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4 text-sm">
                  {savingLog && (
                    <p className="text-[var(--text-secondary)]">
                      Automatically saving workout to your log…
                    </p>
                  )}
                  {savedSuccessfully && (
                    <p className="font-medium text-[var(--accent-ink)]">
                      {t("workouts.autoLogged")}
                    </p>
                  )}
                  {saveError && (
                    <div className="space-y-2">
                      <p className="text-[var(--danger-ink)]">{saveError}</p>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void saveGuidedSession()}
                      >
                        Retry auto-save
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* Optional RPE rating before closing if not yet saved or for reflection */}
              {!savedSuccessfully && !guestMode && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Effort rating (optional, 1 easy – 10 max)
                  </p>
                  <div className="flex flex-wrap justify-center gap-1.5">
                    {[3, 5, 6, 7, 8, 9].map((rpe) => (
                      <button
                        key={rpe}
                        type="button"
                        onClick={() => setPerceivedEffort(rpe)}
                        className={`h-9 w-9 rounded-xl border text-xs font-semibold ${
                          perceivedEffort === rpe
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {rpe}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-center pt-2">
                <Button variant="primary" size="lg" onClick={onClose}>
                  Done
                </Button>
              </div>
            </Card>
          ) : phase === "REST" && currentExercise ? (
            <Card padding="lg" className="space-y-6 text-center">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--accent-ink)]">
                  {t("workouts.restTitle")}
                </p>
                <h2 className="mt-1 font-display text-2xl font-semibold">
                  Catch your breath
                </h2>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  Up next:{" "}
                  <span className="font-medium text-[var(--text-primary)]">
                    {setIdx + 1 < currentExercise.sets
                      ? `${currentExercise.name} — Set ${setIdx + 2} of ${currentExercise.sets}`
                      : nextExercise
                        ? `${nextExercise.name} (${nextExercise.muscleGroup})`
                        : "Finish"}
                  </span>
                </p>
              </div>

              {/* Circular Rest Countdown Ring */}
              <div className="relative mx-auto flex h-36 w-36 items-center justify-center">
                <svg className="h-36 w-36 -rotate-90" viewBox="0 0 112 112">
                  <circle
                    cx="56"
                    cy="56"
                    r={ringRadius}
                    fill="none"
                    stroke="var(--border-subtle)"
                    strokeWidth="8"
                  />
                  <circle
                    cx="56"
                    cy="56"
                    r={ringRadius}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    style={{ transition: "stroke-dashoffset 300ms linear" }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-metric text-3xl font-bold tabular-nums">
                    {phaseRemainingSec}s
                  </span>
                  <span className="text-[11px] text-[var(--text-tertiary)]">
                    {isPaused ? "Paused" : "Rest"}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setPhaseRemainingSec((s) => s + 15);
                    setPhaseTotalSec((s) => s + 15);
                  }}
                >
                  {t("workouts.addRest15")}
                </Button>
                <Button variant="primary" onClick={moveFromRestToNextWork}>
                  {t("workouts.skipRest")}
                  <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              </div>
            </Card>
          ) : currentExercise ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left Column: Exercise Stage + Animation + Active Timer / Rep Control */}
              <div className="space-y-4 lg:col-span-7">
                <Card padding="lg" className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-[var(--text-secondary)]">
                        {currentExercise.muscleGroup} · {currentExercise.equipmentLabel} · Set{" "}
                        {setIdx + 1} of {currentExercise.sets}
                      </p>
                      <h1 className="mt-0.5 font-display text-2xl font-semibold tracking-tight">
                        {currentExercise.name}
                      </h1>
                    </div>
                    <button
                      type="button"
                      onClick={handleReplayRulesAloud}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-[var(--accent-ink)]" />
                      {t("workouts.replayVoice")}
                    </button>
                  </div>

                  {/* Animated Biomechanical Form Visual */}
                  <ExerciseAnimationSvg
                    animationKey={currentExercise.animationKey}
                    isPlaying={!isPaused}
                    inhalePhase={currentExercise.inhalePhase}
                    exhalePhase={currentExercise.exhalePhase}
                  />

                  {/* Timer (for DURATION/HIIT/Yoga) OR Interactive Set/Rep Control (for REPS) */}
                  {currentExercise.metricType === "DURATION" ? (
                    <div className="flex flex-col items-center gap-3 pt-1">
                      <div className="relative flex h-32 w-32 items-center justify-center">
                        <svg className="h-32 w-32 -rotate-90" viewBox="0 0 112 112">
                          <circle
                            cx="56"
                            cy="56"
                            r={ringRadius}
                            fill="none"
                            stroke="var(--border-subtle)"
                            strokeWidth="8"
                          />
                          <circle
                            cx="56"
                            cy="56"
                            r={ringRadius}
                            fill="none"
                            stroke="var(--accent)"
                            strokeWidth="8"
                            strokeLinecap="round"
                            strokeDasharray={ringCircumference}
                            strokeDashoffset={ringOffset}
                            style={{ transition: "stroke-dashoffset 300ms linear" }}
                          />
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                          <span className="font-metric text-3xl font-bold tabular-nums">
                            {phaseRemainingSec}s
                          </span>
                          <span className="text-[11px] text-[var(--text-tertiary)]">
                            {isPaused ? "Paused" : "Hold / Go"}
                          </span>
                        </div>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          recordCompletedSet(exIdx, currentExercise, setIdx + 1, {
                            reps: null,
                            weightKg: null,
                            durationSeconds: Math.max(
                              5,
                              phaseTotalSec - phaseRemainingSec || phaseTotalSec
                            ),
                          });
                          advanceAfterSet(currentExercise);
                        }}
                      >
                        Finish timed set early
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-xs text-[var(--text-secondary)]">Target reps</p>
                          <div className="mt-1 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setCurrentReps((r) => Math.max(1, r - 1))}
                              aria-label="Decrease reps"
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-base font-semibold"
                            >
                              −
                            </button>
                            <span className="min-w-[3.5rem] text-center font-metric text-2xl font-bold tabular-nums">
                              {currentReps}
                            </span>
                            <button
                              type="button"
                              onClick={() => setCurrentReps((r) => Math.min(200, r + 1))}
                              aria-label="Increase reps"
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-base font-semibold"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        {currentExercise.equipmentTier !== "HOME_NO_EQUIPMENT" && (
                          <div className="w-28">
                            <label
                              htmlFor="live-set-weight"
                              className="block text-xs text-[var(--text-secondary)]"
                            >
                              Weight (kg)
                            </label>
                            <input
                              id="live-set-weight"
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="0.5"
                              value={currentWeightKg}
                              onChange={(e) => setCurrentWeightKg(e.target.value)}
                              placeholder="e.g. 10"
                              className="mt-1 h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm font-metric placeholder:italic placeholder:text-[var(--text-tertiary)]"
                            />
                          </div>
                        )}
                      </div>

                      <Button
                        variant="primary"
                        size="lg"
                        className="w-full"
                        onClick={handleCompleteRepSet}
                      >
                        <CheckCircle2 className="mr-2 h-5 w-5" />
                        {t("workouts.completeSet")} ({setIdx + 1}/{currentExercise.sets})
                      </Button>
                    </div>
                  )}
                </Card>
              </div>

              {/* Right Column: Benefits, Form Rules & Safety, Breathing Guide */}
              <div className="space-y-4 lg:col-span-5">
                <Card className="space-y-4">
                  {/* Breathing Guide */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--info-ink)]">
                      <Wind className="h-4 w-4" />
                      <span>{t("workouts.breathingTitle")}</span>
                    </div>
                    <p className="text-sm leading-relaxed text-[var(--text-primary)]">
                      {currentExercise.breathingCue}
                    </p>
                  </div>

                  <hr className="border-[var(--border-subtle)]" />

                  {/* Benefits */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--accent-ink)]">
                      <Sparkles className="h-4 w-4" />
                      <span>{t("workouts.benefitsTitle")}</span>
                    </div>
                    <ul className="space-y-1.5 text-sm text-[var(--text-secondary)]">
                      {currentExercise.benefits.map((b, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <hr className="border-[var(--border-subtle)]" />

                  {/* Form Rules & Regulations */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-primary)]">
                      <ShieldCheck className="h-4 w-4 text-[var(--accent-ink)]" />
                      <span>{t("workouts.rulesTitle")}</span>
                    </div>
                    <ol className="space-y-1.5 text-sm text-[var(--text-secondary)]">
                      {currentExercise.formRules.map((rule, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="font-metric text-xs font-semibold text-[var(--accent-ink)]">
                            {i + 1}.
                          </span>
                          <span>{rule}</span>
                        </li>
                      ))}
                    </ol>
                    <p className="pt-1 text-xs text-[var(--text-tertiary)]">
                      Safety: {currentExercise.safetyNote}
                    </p>
                  </div>
                </Card>

                {/* Up Next Preview */}
                {nextExercise && (
                  <Card padding="sm" className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-tertiary)]">
                        Up next
                      </p>
                      <p className="truncate text-sm font-medium">{nextExercise.name}</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {nextExercise.sets} sets ·{" "}
                        {nextExercise.metricType === "DURATION"
                          ? `${nextExercise.durationSeconds ?? 35}s`
                          : `${nextExercise.reps ?? 12} reps`}
                      </p>
                    </div>
                    <Clock className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" />
                  </Card>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Thumb-Friendly Bottom Action Controls */}
      {phase !== "SUMMARY" && (
        <footer className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
          <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const next = !isPaused;
                  setIsPaused(next);
                  if (next) stopCoachSpeech();
                }}
              >
                {isPaused ? (
                  <>
                    <Play className="mr-1.5 h-4 w-4" />
                    {t("workouts.resume")}
                  </>
                ) : (
                  <>
                    <Pause className="mr-1.5 h-4 w-4" />
                    {t("workouts.pause")}
                  </>
                )}
              </Button>
              <Button variant="ghost" size="sm" onClick={handleSkipExercise}>
                <SkipForward className="mr-1.5 h-4 w-4" />
                {t("workouts.skipExercise")}
              </Button>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                stopCoachSpeech();
                setPhase("SUMMARY");
              }}
            >
              {t("workouts.endAndSave")}
            </Button>
          </div>
        </footer>
      )}
    </div>
  );
}
