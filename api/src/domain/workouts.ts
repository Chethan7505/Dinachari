/**
 * Pure domain logic for Workout & Fitness Tracking:
 * - Initial reusable exercise library
 * - Strength habit qualification rules (Walking / Incomplete / Cancelled never count as Strength)
 * - Weekly workout summary & configurable target progress
 * - Exercise progression history (reps, weight, duration, distance, volume)
 */

export type WorkoutCategoryKey =
  | "STRENGTH"
  | "CARDIO"
  | "WALKING"
  | "RUNNING"
  | "CYCLING"
  | "MOBILITY"
  | "SPORTS"
  | "OTHER";

export type ExerciseMetricTypeKey = "REPS" | "DURATION" | "DISTANCE";
export type WorkoutStatusKey = "COMPLETED" | "INCOMPLETE" | "CANCELLED";

export interface DefaultExerciseSeed {
  name: string;
  category: WorkoutCategoryKey;
  muscleGroup: string | null;
  equipment: string | null;
  metricType: ExerciseMetricTypeKey;
  description: string;
}

export const DEFAULT_EXERCISES: readonly DefaultExerciseSeed[] = [
  {
    name: "Push-ups",
    category: "STRENGTH",
    muscleGroup: "Chest & Triceps",
    equipment: "Bodyweight",
    metricType: "REPS",
    description: "Classic upper-body push exercise.",
  },
  {
    name: "Squats",
    category: "STRENGTH",
    muscleGroup: "Legs & Glutes",
    equipment: "Bodyweight",
    metricType: "REPS",
    description: "Lower-body compound movement.",
  },
  {
    name: "Lunges",
    category: "STRENGTH",
    muscleGroup: "Legs & Glutes",
    equipment: "Bodyweight",
    metricType: "REPS",
    description: "Unilateral lower-body strength exercise.",
  },
  {
    name: "Plank",
    category: "STRENGTH",
    muscleGroup: "Core",
    equipment: "Bodyweight",
    metricType: "DURATION",
    description: "Isometric core stability hold.",
  },
  {
    name: "Dumbbell rows",
    category: "STRENGTH",
    muscleGroup: "Back",
    equipment: "Dumbbells",
    metricType: "REPS",
    description: "Upper-back pulling movement with dumbbells.",
  },
  {
    name: "Dumbbell curls",
    category: "STRENGTH",
    muscleGroup: "Biceps",
    equipment: "Dumbbells",
    metricType: "REPS",
    description: "Bicep isolation curl with dumbbells.",
  },
  {
    name: "Walking",
    category: "WALKING",
    muscleGroup: "Full body",
    equipment: "None",
    metricType: "DURATION",
    description: "Steady-pace walking session.",
  },
  {
    name: "Running",
    category: "RUNNING",
    muscleGroup: "Full body",
    equipment: "None",
    metricType: "DISTANCE",
    description: "Outdoor or treadmill running.",
  },
  {
    name: "Cycling",
    category: "CYCLING",
    muscleGroup: "Legs & Cardio",
    equipment: "Bicycle",
    metricType: "DISTANCE",
    description: "Outdoor or stationary cycling.",
  },
];

/**
 * Only COMPLETED workouts in the STRENGTH category qualify for the
 * weekly `strength_training` habit. Walking, Cardio, Incomplete, and
 * Cancelled sessions never count as strength training.
 */
export function qualifiesForStrengthHabit(
  category: WorkoutCategoryKey,
  status: WorkoutStatusKey
): boolean {
  return category === "STRENGTH" && status === "COMPLETED";
}

export interface WorkoutSessionSummaryInput {
  id: string;
  logDate: string; // YYYY-MM-DD
  category: WorkoutCategoryKey;
  status: WorkoutStatusKey;
  durationMinutes: number | null;
}

export interface WeeklyWorkoutSummary {
  weekStart: string;
  weekEnd: string;
  totalSessions: number;
  strengthSessions: number;
  cardioSessions: number;
  walkingSessions: number;
  totalDurationMinutes: number;
  strengthTarget: number;
}

/**
 * Summarizes completed workouts within [weekStart, weekEnd].
 * Incomplete and cancelled workouts are excluded from session counts.
 */
export function computeWeeklyWorkoutSummary(
  sessions: ReadonlyArray<WorkoutSessionSummaryInput>,
  weekStart: string,
  weekEnd: string,
  strengthTarget: number = 3
): WeeklyWorkoutSummary {
  const completedInWeek = sessions.filter(
    (s) =>
      s.status === "COMPLETED" &&
      s.logDate >= weekStart &&
      s.logDate <= weekEnd
  );

  let strengthSessions = 0;
  let cardioSessions = 0;
  let walkingSessions = 0;
  let totalDurationMinutes = 0;

  for (const s of completedInWeek) {
    if (s.category === "STRENGTH") strengthSessions += 1;
    else if (s.category === "WALKING") walkingSessions += 1;
    else if (s.category === "CARDIO" || s.category === "RUNNING" || s.category === "CYCLING") {
      cardioSessions += 1;
    }
    totalDurationMinutes += s.durationMinutes ?? 0;
  }

  return {
    weekStart,
    weekEnd,
    totalSessions: completedInWeek.length,
    strengthSessions,
    cardioSessions,
    walkingSessions,
    totalDurationMinutes,
    strengthTarget,
  };
}

export interface ExerciseProgressionPoint {
  sessionId: string;
  logDate: string;
  setsCount: number;
  totalReps: number;
  maxReps: number | null;
  maxWeightKg: number | null;
  totalDurationSeconds: number;
  totalDistanceMeters: number;
  totalVolumeKg: number;
}

/**
 * Computes chronological progression points for a single exercise across completed sessions.
 */
export function computeExerciseProgression(
  sessions: ReadonlyArray<{
    id: string;
    logDate: string;
    status: WorkoutStatusKey;
    exercises: ReadonlyArray<{
      exerciseId: string;
      sets: ReadonlyArray<{
        reps: number | null;
        weightKg: number | null;
        durationSeconds: number | null;
        distanceMeters: number | null;
        isWarmup: boolean;
      }>;
    }>;
  }>,
  exerciseId: string
): ExerciseProgressionPoint[] {
  const points: ExerciseProgressionPoint[] = [];

  for (const s of sessions) {
    if (s.status !== "COMPLETED") continue;
    const matchingExercises = s.exercises.filter((e) => e.exerciseId === exerciseId);
    if (matchingExercises.length === 0) continue;

    const allSets = matchingExercises.flatMap((e) => e.sets);
    const workingSets = allSets.filter((st) => !st.isWarmup);
    const setsToMeasure = workingSets.length > 0 ? workingSets : allSets;

    let totalReps = 0;
    let maxReps: number | null = null;
    let maxWeightKg: number | null = null;
    let totalDurationSeconds = 0;
    let totalDistanceMeters = 0;
    let totalVolumeKg = 0;

    for (const st of setsToMeasure) {
      if (st.reps !== null) {
        totalReps += st.reps;
        maxReps = maxReps === null ? st.reps : Math.max(maxReps, st.reps);
      }
      if (st.weightKg !== null) {
        maxWeightKg = maxWeightKg === null ? st.weightKg : Math.max(maxWeightKg, st.weightKg);
      }
      if (st.reps !== null && st.weightKg !== null) {
        totalVolumeKg += st.reps * st.weightKg;
      }
      if (st.durationSeconds !== null) {
        totalDurationSeconds += st.durationSeconds;
      }
      if (st.distanceMeters !== null) {
        totalDistanceMeters += st.distanceMeters;
      }
    }

    points.push({
      sessionId: s.id,
      logDate: s.logDate,
      setsCount: setsToMeasure.length,
      totalReps,
      maxReps,
      maxWeightKg,
      totalDurationSeconds,
      totalDistanceMeters,
      totalVolumeKg: Number(totalVolumeKg.toFixed(1)),
    });
  }

  return points.sort((a, b) => a.logDate.localeCompare(b.logDate));
}
