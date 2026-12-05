/**
 * Pure domain logic for Dinachari's Personalized Guided Workout Planner & Trainer Library.
 * Zero external paid APIs — deterministic, fully customizable, and unit-testable.
 */

import { z } from "zod";
import type { ExerciseMetricTypeKey, WorkoutCategoryKey } from "./workouts.js";

export type EquipmentAccess = "HOME_NO_EQUIPMENT" | "HOME_DUMBBELLS" | "GYM";
export type WorkoutGoalFocus =
  | "STRENGTH_MUSCLE"
  | "FAT_LOSS_HIIT"
  | "YOGA_MOBILITY"
  | "BALANCED";
export type WorkoutStyle = "STRENGTH" | "HIIT" | "YOGA" | "MOBILITY";
export type ExperienceLevel = "BEGINNER" | "INTERMEDIATE" | "ADVANCED";

export type ExerciseAnimationKey =
  | "pushup"
  | "squat"
  | "lunge"
  | "plank"
  | "row"
  | "curl"
  | "press"
  | "hinge"
  | "bridge"
  | "jumping_jack"
  | "mountain_climber"
  | "burpee"
  | "yoga_down_dog"
  | "yoga_cobra"
  | "yoga_warrior"
  | "mobility_cat_cow"
  | "mobility_stretch";

export interface GuidedExerciseSpec {
  slug: string;
  name: string;
  category: WorkoutCategoryKey;
  style: WorkoutStyle;
  muscleGroup: string;
  equipmentTier: EquipmentAccess;
  equipmentLabel: string;
  metricType: ExerciseMetricTypeKey;
  defaultSets: number;
  defaultReps: number | null;
  defaultDurationSeconds: number | null;
  defaultRestSeconds: number;
  secondsPerRep: number;
  animationKey: ExerciseAnimationKey;
  benefits: readonly string[];
  formRules: readonly string[];
  breathingCue: string;
  inhalePhase: string;
  exhalePhase: string;
  safetyNote: string;
}

export interface PlannedExerciseItem {
  id: string;
  exerciseSlug: string;
  name: string;
  category: WorkoutCategoryKey;
  style: WorkoutStyle;
  muscleGroup: string;
  equipmentTier: EquipmentAccess;
  equipmentLabel: string;
  metricType: ExerciseMetricTypeKey;
  sets: number;
  reps: number | null;
  weightKg: number | null;
  durationSeconds: number | null;
  restSeconds: number;
  animationKey: ExerciseAnimationKey;
  benefits: string[];
  formRules: string[];
  breathingCue: string;
  inhalePhase: string;
  exhalePhase: string;
  safetyNote: string;
}

export interface WorkoutPlanDay {
  dayIndex: number; // 0 = Monday .. 6 = Sunday
  dayLabel: string;
  isRestDay: boolean;
  title: string;
  focusMuscles: string;
  style: WorkoutStyle;
  category: WorkoutCategoryKey;
  estimatedMinutes: number;
  exercises: PlannedExerciseItem[];
}

export interface WorkoutPlanPreferences {
  equipmentAccess: EquipmentAccess;
  goalFocus: WorkoutGoalFocus;
  daysPerWeek: number; // 3..6
  preferredMinutes: number; // 15..60
  experienceLevel: ExperienceLevel;
}

export interface UserWorkoutPlan {
  version: 1;
  updatedAt: string;
  preferences: WorkoutPlanPreferences;
  days: WorkoutPlanDay[];
}

export interface TrainerWorkoutRoutine {
  id: string;
  title: string;
  subtitle: string;
  style: WorkoutStyle;
  category: WorkoutCategoryKey;
  equipmentTier: EquipmentAccess;
  equipmentLabel: string;
  focusMuscles: string;
  level: ExperienceLevel;
  estimatedMinutes: number;
  coachIntro: string;
  exercises: PlannedExerciseItem[];
}

export const DAY_LABELS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

export const EQUIPMENT_TIER_RANK: Record<EquipmentAccess, number> = {
  HOME_NO_EQUIPMENT: 0,
  HOME_DUMBBELLS: 1,
  GYM: 2,
};

export function isEquipmentCompatible(
  exerciseTier: EquipmentAccess,
  userAccess: EquipmentAccess
): boolean {
  return EQUIPMENT_TIER_RANK[exerciseTier] <= EQUIPMENT_TIER_RANK[userAccess];
}

// ── Rich 30-Exercise Guided Catalog ──────────────────────────────────────────

export const GUIDED_EXERCISE_CATALOG: readonly GuidedExerciseSpec[] = [
  // ── HOME NO EQUIPMENT — STRENGTH ───────────────────────────────────────────
  {
    slug: "push-ups",
    name: "Push-ups",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Chest & Triceps",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 12,
    defaultDurationSeconds: null,
    defaultRestSeconds: 45,
    secondsPerRep: 3,
    animationKey: "pushup",
    benefits: [
      "Builds upper-body pushing strength across chest, shoulders, and triceps.",
      "Engages core stabilizers to protect the lower back.",
    ],
    formRules: [
      "Place hands slightly wider than shoulders, fingers spread firmly on the floor.",
      "Keep a straight plank line from head to heels — avoid sagging hips.",
      "Lower your chest smoothly until elbows reach about 45 degrees from your torso.",
      "Drop to knees anytime to keep clean form instead of straining your lower back.",
    ],
    breathingCue: "Inhale steadily as you lower your chest; exhale firmly as you press back up.",
    inhalePhase: "Lower down",
    exhalePhase: "Push up",
    safetyNote: "Stop if you feel sharp wrist or front-shoulder pain; elevate hands on a sturdy bench if needed.",
  },
  {
    slug: "incline-push-ups",
    name: "Incline Push-ups",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Chest & Shoulders",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment (wall/desk)",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 14,
    defaultDurationSeconds: null,
    defaultRestSeconds: 40,
    secondsPerRep: 3,
    animationKey: "pushup",
    benefits: [
      "Targets lower chest and triceps with gentler joint load than floor push-ups.",
      "Ideal for mastering clean scapular control and building rep volume.",
    ],
    formRules: [
      "Rest hands securely on an elevated sturdy surface like a bed frame or table edge.",
      "Brace your core and squeeze glutes so your body stays in one straight line.",
      "Bring your chest toward the edge with elbows angled 45 degrees back.",
    ],
    breathingCue: "Inhale on the way down toward the surface; exhale as you push away.",
    inhalePhase: "Lower chest",
    exhalePhase: "Press away",
    safetyNote: "Ensure the elevated surface cannot slide on the floor before starting.",
  },
  {
    slug: "pike-push-ups",
    name: "Pike Push-ups",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Shoulders & Triceps",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 10,
    defaultDurationSeconds: null,
    defaultRestSeconds: 50,
    secondsPerRep: 3.5,
    animationKey: "pushup",
    benefits: [
      "Builds overhead shoulder strength using only bodyweight.",
      "Strengthens upper back stability and triceps lockout.",
    ],
    formRules: [
      "Start in an inverted V (hips raised high, soft bend in knees if hamstrings are tight).",
      "Lower the crown of your head forward between your hands, not straight down between wrists.",
      "Keep elbows tracking slightly inward rather than flaring straight sideways.",
    ],
    breathingCue: "Inhale as you bend elbows to lower; exhale strongly as you press overhead.",
    inhalePhase: "Lower crown",
    exhalePhase: "Press up",
    safetyNote: "Use controlled tempo — never bounce your head toward the floor.",
  },
  {
    slug: "tricep-chair-dips",
    name: "Bench / Chair Dips",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Triceps & Shoulders",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "Sturdy chair / bed",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 12,
    defaultDurationSeconds: null,
    defaultRestSeconds: 45,
    secondsPerRep: 3,
    animationKey: "pushup",
    benefits: [
      "Isolates the triceps for stronger pressing and arm definition.",
      "Requires only a sturdy chair, bed edge, or gym bench.",
    ],
    formRules: [
      "Keep hips close to the bench edge as you lower down.",
      "Point elbows straight behind you rather than flaring outward.",
      "Stop lowering once upper arms are parallel to the floor to protect shoulders.",
    ],
    breathingCue: "Inhale as you bend elbows down; exhale as you straighten arms up.",
    inhalePhase: "Lower slowly",
    exhalePhase: "Extend arms",
    safetyNote: "Avoid rolling shoulders forward; keep chest lifted throughout.",
  },
  {
    slug: "bodyweight-squats",
    name: "Squats",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Legs & Glutes",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 15,
    defaultDurationSeconds: null,
    defaultRestSeconds: 45,
    secondsPerRep: 3,
    animationKey: "squat",
    benefits: [
      "Strengthens quads, glutes, hamstrings, and hip mobility in one compound pattern.",
      "Boosts daily lower-body stamina and calorie expenditure.",
    ],
    formRules: [
      "Stand with feet shoulder-width apart and toes turned slightly outward (10–15°).",
      "Sit hips back and down while keeping knees tracking in line with your toes.",
      "Keep your chest proud and heels planted firmly on the floor.",
      "Drive through the middle of your feet and squeeze glutes gently at the top.",
    ],
    breathingCue: "Inhale as you sit back into the squat; exhale as you stand tall.",
    inhalePhase: "Sit back & down",
    exhalePhase: "Stand up strong",
    safetyNote: "Only squat as deep as your heels stay flat and lower back stays neutral.",
  },
  {
    slug: "reverse-lunges",
    name: "Lunges",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Legs & Glutes",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 12,
    defaultDurationSeconds: null,
    defaultRestSeconds: 45,
    secondsPerRep: 3.5,
    animationKey: "lunge",
    benefits: [
      "Corrects left-to-right leg strength imbalances and trains balance.",
      "Reverse stepping is gentler on knee joints while deeply engaging glutes.",
    ],
    formRules: [
      "Step one foot backward cleanly and lower until both knees form roughly 90-degree angles.",
      "Keep your front shin fairly vertical and torso tall.",
      "Push through your front heel to return to standing; alternate legs smoothly.",
    ],
    breathingCue: "Inhale as you step back and lower; exhale as you drive through the front heel.",
    inhalePhase: "Step back & lower",
    exhalePhase: "Drive up",
    safetyNote: "Hold a wall or chair lightly with one hand if you need balance support.",
  },
  {
    slug: "glute-bridges",
    name: "Glute Bridges",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Glutes & Hamstrings",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 15,
    defaultDurationSeconds: null,
    defaultRestSeconds: 40,
    secondsPerRep: 3,
    animationKey: "bridge",
    benefits: [
      "Activates glutes and posterior chain — great antidote to long desk sitting.",
      "Supports hip extension and reduces lower-back tightness.",
    ],
    formRules: [
      "Lie on your back with knees bent and feet flat, hip-width apart.",
      "Press through heels to lift hips until shoulders, hips, and knees form a straight line.",
      "Pause for 1 second at the top squeezing glutes without hyperextending your lower back.",
    ],
    breathingCue: "Exhale as you lift hips and squeeze glutes; inhale as you lower with control.",
    inhalePhase: "Lower hips slowly",
    exhalePhase: "Lift & squeeze",
    safetyNote: "Keep ribs tucked down at the top so the work stays in glutes, not lumbar spine.",
  },
  {
    slug: "superman-back-extensions",
    name: "Superman Back Extensions",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Upper & Lower Back",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 12,
    defaultDurationSeconds: null,
    defaultRestSeconds: 40,
    secondsPerRep: 3.5,
    animationKey: "yoga_cobra",
    benefits: [
      "Strengthens the posterior back chain without needing pull-up bars or weights.",
      "Improves upright posture and upper-back endurance.",
    ],
    formRules: [
      "Lie face down with arms extended forward or bent in a W shape by your sides.",
      "Gently lift chest and legs a few inches off the mat, squeezing shoulder blades together.",
      "Keep your gaze down at the mat so your neck stays long and neutral.",
    ],
    breathingCue: "Exhale as you lift and squeeze your back; inhale as you gently lower down.",
    inhalePhase: "Lower to mat",
    exhalePhase: "Lift & hold 1s",
    safetyNote: "Lift gently within comfortable range — never jerk your lower back.",
  },
  {
    slug: "forearm-plank",
    name: "Plank",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Core",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "DURATION",
    defaultSets: 3,
    defaultReps: null,
    defaultDurationSeconds: 40,
    defaultRestSeconds: 40,
    secondsPerRep: 1,
    animationKey: "plank",
    benefits: [
      "Builds deep isometric core endurance and spinal stability.",
      "Strengthens shoulders and glutes simultaneously.",
    ],
    formRules: [
      "Stack elbows directly under shoulders and clasp or flatten forearms.",
      "Tuck your pelvis slightly and tighten abs as if bracing for a light tap.",
      "Keep hips level with shoulders — neither drooping down nor piking high.",
    ],
    breathingCue: "Never hold your breath: inhale slowly through your nose for 3s, exhale evenly for 3s.",
    inhalePhase: "Steady nose inhale",
    exhalePhase: "Slow braced exhale",
    safetyNote: "Drop to knees or end the hold early if your lower back starts arching.",
  },
  {
    slug: "dead-bug-core",
    name: "Dead Bug Core Hold",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Core & Lower Back",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 12,
    defaultDurationSeconds: null,
    defaultRestSeconds: 35,
    secondsPerRep: 4,
    animationKey: "bridge",
    benefits: [
      "Trains deep transverse abdominals while keeping the lower back completely safe.",
      "Improves core-to-limb coordination for lifting and running.",
    ],
    formRules: [
      "Lie on your back with knees bent at 90 degrees over hips and arms reaching straight up.",
      "Press your lower back gently into the floor throughout the entire set.",
      "Slowly extend opposite arm and leg out, hover briefly, then return cleanly.",
    ],
    breathingCue: "Exhale steadily as you extend arm and leg; inhale as you return to center.",
    inhalePhase: "Return to center",
    exhalePhase: "Extend slowly",
    safetyNote: "If your lower back lifts off the mat, shorten how far you extend your leg.",
  },

  // ── HOME DUMBBELLS / BANDS — STRENGTH ──────────────────────────────────────
  {
    slug: "dumbbell-rows",
    name: "Dumbbell rows",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Back & Lats",
    equipmentTier: "HOME_DUMBBELLS",
    equipmentLabel: "Dumbbells",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 12,
    defaultDurationSeconds: null,
    defaultRestSeconds: 55,
    secondsPerRep: 3.5,
    animationKey: "row",
    benefits: [
      "Thickens and strengthens lats, rhomboids, and mid-back muscles.",
      "Counters rounded desk posture by pulling shoulders back.",
    ],
    formRules: [
      "Hinge forward at the hips with a flat back — avoid rounding your spine.",
      "Pull the dumbbells toward your hip pockets, leading with your elbows.",
      "Squeeze shoulder blades together for a beat at the top, then lower with control.",
    ],
    breathingCue: "Exhale as you row the weights toward your hips; inhale as you lower slowly.",
    inhalePhase: "Lower weights slowly",
    exhalePhase: "Row & squeeze back",
    safetyNote: "Use a weight you can pull smoothly without jerking your torso upright.",
  },
  {
    slug: "dumbbell-goblet-squats",
    name: "Dumbbell Goblet Squats",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Legs & Glutes",
    equipmentTier: "HOME_DUMBBELLS",
    equipmentLabel: "Dumbbells",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 12,
    defaultDurationSeconds: null,
    defaultRestSeconds: 60,
    secondsPerRep: 3.5,
    animationKey: "squat",
    benefits: [
      "Front-loaded weight naturally encourages an upright torso and deep squat.",
      "Builds strong quads, glutes, and upper-back posture together.",
    ],
    formRules: [
      "Cup one dumbbell vertically right against your chest with elbows tucked down.",
      "Squat smoothly between your knees, keeping heels grounded.",
      "Drive upward smoothly while keeping chest tall and core braced.",
    ],
    breathingCue: "Inhale deeply before and during the descent; exhale powerfully as you stand.",
    inhalePhase: "Descend controlled",
    exhalePhase: "Drive up tall",
    safetyNote: "Keep the weight tight against your chest so your lower back stays comfortable.",
  },
  {
    slug: "dumbbell-shoulder-press",
    name: "Dumbbell Overhead Press",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Shoulders & Triceps",
    equipmentTier: "HOME_DUMBBELLS",
    equipmentLabel: "Dumbbells",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 10,
    defaultDurationSeconds: null,
    defaultRestSeconds: 60,
    secondsPerRep: 3.5,
    animationKey: "press",
    benefits: [
      "Develops strong deltoids, triceps, and overhead core stability.",
      "Improves functional overhead lifting strength.",
    ],
    formRules: [
      "Hold dumbbells at shoulder height with palms forward and elbows angled slightly in front of ribs.",
      "Brace your core and squeeze glutes so your lower back does not arch.",
      "Press straight overhead until arms are extended, then lower with 2-second control.",
    ],
    breathingCue: "Inhale at shoulder level; exhale firmly as you press dumbbells overhead.",
    inhalePhase: "Lower to shoulders",
    exhalePhase: "Press overhead",
    safetyNote: "If your lower back leans backward, reduce the weight or perform seated.",
  },
  {
    slug: "dumbbell-romanian-deadlift",
    name: "Dumbbell Romanian Deadlift",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Hamstrings & Glutes",
    equipmentTier: "HOME_DUMBBELLS",
    equipmentLabel: "Dumbbells",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 12,
    defaultDurationSeconds: null,
    defaultRestSeconds: 60,
    secondsPerRep: 4,
    animationKey: "hinge",
    benefits: [
      "Targets hamstrings, glutes, and spinal erectors for posterior-chain strength.",
      "Teaches a safe hip-hinge pattern that protects your back in daily lifting.",
    ],
    formRules: [
      "Stand tall with a soft unlock in your knees and dumbbells close to your thighs.",
      "Push your hips straight back as weights glide down your legs — stop around mid-shin.",
      "Keep your spine completely flat and shoulders packed down.",
    ],
    breathingCue: "Inhale as you hinge hips backward; exhale as you drive hips forward to stand.",
    inhalePhase: "Hinge hips back",
    exhalePhase: "Drive hips forward",
    safetyNote: "Never round your lower back to reach lower — hamstring stretch is your stopping cue.",
  },
  {
    slug: "dumbbell-curls",
    name: "Dumbbell curls",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Biceps & Forearms",
    equipmentTier: "HOME_DUMBBELLS",
    equipmentLabel: "Dumbbells",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 12,
    defaultDurationSeconds: null,
    defaultRestSeconds: 45,
    secondsPerRep: 3,
    animationKey: "curl",
    benefits: [
      "Builds bicep strength, elbow stability, and grip endurance.",
      "Balances pushing routines for healthy shoulder and arm mechanics.",
    ],
    formRules: [
      "Pin elbows gently near your ribs — avoid swinging your torso for momentum.",
      "Curl smoothly up toward shoulders with wrists straight and neutral.",
      "Lower slowly over 2 seconds to maximize muscle tension.",
    ],
    breathingCue: "Exhale as you curl up; inhale smoothly as you lower the dumbbells down.",
    inhalePhase: "Lower with control",
    exhalePhase: "Curl & squeeze",
    safetyNote: "Keep wrists straight; drop weight slightly if your back begins rocking.",
  },
  {
    slug: "dumbbell-floor-press",
    name: "Dumbbell Floor Press",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Chest & Triceps",
    equipmentTier: "HOME_DUMBBELLS",
    equipmentLabel: "Dumbbells",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 12,
    defaultDurationSeconds: null,
    defaultRestSeconds: 55,
    secondsPerRep: 3.5,
    animationKey: "press",
    benefits: [
      "Builds pressing strength in chest and triceps without needing a gym bench.",
      "Floor stop naturally protects the front of the shoulder joint.",
    ],
    formRules: [
      "Lie on your back with knees bent and feet flat on the floor.",
      "Lower upper arms at a 45-degree angle until triceps lightly touch the floor.",
      "Pause softly, then press dumbbells straight up above mid-chest.",
    ],
    breathingCue: "Inhale as elbows lower to the floor; exhale as you press dumbbells up.",
    inhalePhase: "Lower to floor",
    exhalePhase: "Press up",
    safetyNote: "Avoid slamming elbows into the floor; touch down gently.",
  },

  // ── FULL GYM — STRENGTH ────────────────────────────────────────────────────
  {
    slug: "barbell-bench-press",
    name: "Barbell Bench Press",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Chest & Triceps",
    equipmentTier: "GYM",
    equipmentLabel: "Gym (Barbell & Bench)",
    metricType: "REPS",
    defaultSets: 4,
    defaultReps: 8,
    defaultDurationSeconds: null,
    defaultRestSeconds: 90,
    secondsPerRep: 4,
    animationKey: "press",
    benefits: [
      "Premier compound lift for progressive upper-body chest, front-delt, and triceps strength.",
      "Easy to load incrementally week by week for measurable progression.",
    ],
    formRules: [
      "Plant feet flat on the floor, pull shoulder blades gently back into the bench.",
      "Lower the bar under control to mid-lower chest with elbows roughly 45 degrees from torso.",
      "Keep wrists stacked directly over forearms and press smoothly back up.",
    ],
    breathingCue: "Inhale and brace at the top before lowering; exhale steadily through the press up.",
    inhalePhase: "Brace & lower bar",
    exhalePhase: "Press up steady",
    safetyNote: "Use safety pins or a spotter on heavy sets; never bounce the bar off your chest.",
  },
  {
    slug: "lat-pulldown",
    name: "Lat Pulldown",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Back & Lats",
    equipmentTier: "GYM",
    equipmentLabel: "Gym (Cable Machine)",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 10,
    defaultDurationSeconds: null,
    defaultRestSeconds: 75,
    secondsPerRep: 3.5,
    animationKey: "row",
    benefits: [
      "Builds wide, strong lats and upper-back pulling power safely at any strength level.",
      "Great progression stepping stone toward full bodyweight pull-ups.",
    ],
    formRules: [
      "Grip the bar slightly wider than shoulder width and secure thighs under the pad.",
      "Pull elbows down toward your sides until the bar reaches upper chest level.",
      "Keep a slight proud chest lean — avoid swinging all the way backward.",
    ],
    breathingCue: "Exhale as you pull the bar down to upper chest; inhale as you extend arms tall.",
    inhalePhase: "Controlled stretch up",
    exhalePhase: "Pull elbows down",
    safetyNote: "Always pull in front of your face to your collarbone — never behind the neck.",
  },
  {
    slug: "barbell-back-squat",
    name: "Barbell Back Squat",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Legs & Glutes",
    equipmentTier: "GYM",
    equipmentLabel: "Gym (Squat Rack)",
    metricType: "REPS",
    defaultSets: 4,
    defaultReps: 8,
    defaultDurationSeconds: null,
    defaultRestSeconds: 90,
    secondsPerRep: 4,
    animationKey: "squat",
    benefits: [
      "Gold-standard lower-body strength lift building legs, glutes, and total-body resilience.",
      "Stimulates strong bone density and core bracing capacity.",
    ],
    formRules: [
      "Rest the bar across your upper traps (not your neck bone) and set rack safeties.",
      "Brace your core, sit hips down between knees with knees tracking over toes.",
      "Drive evenly through whole feet to stand tall without knees collapsing inward.",
    ],
    breathingCue: "Deep breath in to brace your core before descending; exhale as you pass the sticking point.",
    inhalePhase: "Brace & descend",
    exhalePhase: "Drive up tall",
    safetyNote: "Always squat inside safety rails and warm up with an empty bar first.",
  },
  {
    slug: "seated-cable-row",
    name: "Seated Cable Row",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Mid-Back & Biceps",
    equipmentTier: "GYM",
    equipmentLabel: "Gym (Cable Machine)",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 12,
    defaultDurationSeconds: null,
    defaultRestSeconds: 65,
    secondsPerRep: 3.5,
    animationKey: "row",
    benefits: [
      "Constant cable tension targets mid-back thickness and rear shoulders.",
      "Strengthens postural muscles that keep your shoulders healthy.",
    ],
    formRules: [
      "Sit tall with a slight bend in your knees and neutral upright spine.",
      "Pull the handle smoothly toward your lower ribs while squeezing shoulder blades together.",
      "Let arms extend forward under control without rounding your lower back.",
    ],
    breathingCue: "Exhale as you pull handle to torso; inhale as arms extend forward smoothly.",
    inhalePhase: "Extend with control",
    exhalePhase: "Pull & squeeze",
    safetyNote: "Keep your torso steady instead of rocking far back and forth.",
  },
  {
    slug: "leg-press-machine",
    name: "Leg Press",
    category: "STRENGTH",
    style: "STRENGTH",
    muscleGroup: "Quads & Glutes",
    equipmentTier: "GYM",
    equipmentLabel: "Gym (Leg Press)",
    metricType: "REPS",
    defaultSets: 3,
    defaultReps: 12,
    defaultDurationSeconds: null,
    defaultRestSeconds: 75,
    secondsPerRep: 3.5,
    animationKey: "squat",
    benefits: [
      "Builds heavy lower-body strength while taking load off the lower back.",
      "Lets you focus purely on controlled quad and glute drive.",
    ],
    formRules: [
      "Keep hips and lower back glued flat against the backrest pad.",
      "Place feet shoulder-width apart midway on the sled.",
      "Lower until knees approach 90 degrees, then press without snapping knees locked.",
    ],
    breathingCue: "Inhale as you lower the sled cleanly; exhale as you press through full feet.",
    inhalePhase: "Lower sled slowly",
    exhalePhase: "Press strong",
    safetyNote: "Never lock out your knees hard at the top or let your lower back curl off the pad.",
  },

  // ── HIIT / CONDITIONING (NO EQUIPMENT) ─────────────────────────────────────
  {
    slug: "jumping-jacks",
    name: "Jumping Jacks",
    category: "CARDIO",
    style: "HIIT",
    muscleGroup: "Full Body Cardio",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "DURATION",
    defaultSets: 3,
    defaultReps: null,
    defaultDurationSeconds: 40,
    defaultRestSeconds: 20,
    secondsPerRep: 1,
    animationKey: "jumping_jack",
    benefits: [
      "Rapidly warms up joints and elevates heart rate for fat-burning conditioning.",
      "Coordinates shoulders, calves, and rhythmic breathing.",
    ],
    formRules: [
      "Land softly on the balls of your feet with slightly bent knees.",
      "Sweep arms smoothly overhead without shrugging shoulders up to your ears.",
      "Step side-to-side instead of jumping for a quiet, low-impact apartment version.",
    ],
    breathingCue: "Keep a crisp rhythmic breath: inhale on two jumps, exhale on two jumps.",
    inhalePhase: "Rhythmic inhale",
    exhalePhase: "Rhythmic exhale",
    safetyNote: "Switch to step-out jacks if you notice knee or ankle discomfort.",
  },
  {
    slug: "mountain-climbers",
    name: "Mountain Climbers",
    category: "CARDIO",
    style: "HIIT",
    muscleGroup: "Core & Cardio",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "DURATION",
    defaultSets: 3,
    defaultReps: null,
    defaultDurationSeconds: 35,
    defaultRestSeconds: 25,
    secondsPerRep: 1,
    animationKey: "mountain_climber",
    benefits: [
      "Combines intense aerobic conditioning with dynamic anti-rotation core work.",
      "Builds shoulder stamina and hip-flexor speed.",
    ],
    formRules: [
      "Start in a strong high plank with wrists directly under shoulders.",
      "Drive knees briskly toward your chest while keeping hips low and level.",
      "Avoid bouncing your hips high into the air as you speed up.",
    ],
    breathingCue: "Exhale sharply every couple of knee drives; never clamp your breath shut.",
    inhalePhase: "Quick steady inhale",
    exhalePhase: "Brisk drive exhale",
    safetyNote: "Slow down to controlled marches if form breaks or wrists tire.",
  },
  {
    slug: "high-knees-march",
    name: "High Knees",
    category: "CARDIO",
    style: "HIIT",
    muscleGroup: "Legs & Cardio",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "DURATION",
    defaultSets: 3,
    defaultReps: null,
    defaultDurationSeconds: 35,
    defaultRestSeconds: 25,
    secondsPerRep: 1,
    animationKey: "lunge",
    benefits: [
      "Spikes heart rate quickly to boost cardiovascular endurance.",
      "Strengthens hip flexors, calves, and athletic running mechanics.",
    ],
    formRules: [
      "Stand tall and pump opposite arms as you lift each knee toward waist height.",
      "Stay light on the balls of your feet with a quiet landing.",
      "March briskly without impact if you need a joint-friendly option.",
    ],
    breathingCue: "Inhale smoothly through nose/mouth for 2 beats, exhale firmly for 2 beats.",
    inhalePhase: "2-beat inhale",
    exhalePhase: "2-beat exhale",
    safetyNote: "Keep torso upright — avoid leaning backward to lift your knees.",
  },
  {
    slug: "bodyweight-burpees",
    name: "Step-Back / Full Burpees",
    category: "CARDIO",
    style: "HIIT",
    muscleGroup: "Full Body Conditioning",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "DURATION",
    defaultSets: 3,
    defaultReps: null,
    defaultDurationSeconds: 30,
    defaultRestSeconds: 30,
    secondsPerRep: 1,
    animationKey: "burpee",
    benefits: [
      "Full-body metabolic powerhouse working legs, chest, core, and lungs together.",
      "Easily scalable by stepping back instead of jumping.",
    ],
    formRules: [
      "Squat down cleanly to place hands on the floor before stepping or hopping to plank.",
      "Keep your core braced in the plank — never let hips crash toward the floor.",
      "Step or hop feet back under you and reach tall overhead.",
    ],
    breathingCue: "Inhale as you drop into plank; exhale strongly as you rise and reach up.",
    inhalePhase: "Drop to plank",
    exhalePhase: "Stand & reach up",
    safetyNote: "Use step-back burpees without the jump whenever fatigued to protect knees and back.",
  },

  // ── YOGA ───────────────────────────────────────────────────────────────────
  {
    slug: "downward-facing-dog",
    name: "Downward Facing Dog",
    category: "MOBILITY",
    style: "YOGA",
    muscleGroup: "Hamstrings, Calves & Shoulders",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "Yoga mat / floor",
    metricType: "DURATION",
    defaultSets: 2,
    defaultReps: null,
    defaultDurationSeconds: 45,
    defaultRestSeconds: 15,
    secondsPerRep: 1,
    animationKey: "yoga_down_dog",
    benefits: [
      "Decompresses the spine while lengthening hamstrings, calves, and shoulders.",
      "Calms the nervous system and builds gentle arm stability.",
    ],
    formRules: [
      "Spread fingers wide and press evenly through your palms.",
      "Lift hips high toward the ceiling; bend knees slightly to keep a long flat spine.",
      "Relax your head between your upper arms and gently pedal heels if tight.",
    ],
    breathingCue: "Inhale deeply for 4 seconds lengthening your spine; exhale for 4 seconds softening heels down.",
    inhalePhase: "4s lengthen spine",
    exhalePhase: "4s soften heels",
    safetyNote: "Prioritize a straight back over forcing heels to touch the floor.",
  },
  {
    slug: "cobra-pose-bhujangasana",
    name: "Cobra Pose (Bhujangasana)",
    category: "MOBILITY",
    style: "YOGA",
    muscleGroup: "Spine, Chest & Core",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "Yoga mat / floor",
    metricType: "DURATION",
    defaultSets: 2,
    defaultReps: null,
    defaultDurationSeconds: 40,
    defaultRestSeconds: 15,
    secondsPerRep: 1,
    animationKey: "yoga_cobra",
    benefits: [
      "Opens a tight chest and counters hours of hunched laptop posture.",
      "Gently mobilizes the thoracic spine and stretches abdominals.",
    ],
    formRules: [
      "Lie prone with hands under shoulders and elbows hugged close to your ribs.",
      "Lift chest gently using back muscles rather than pushing hard with arms.",
      "Keep shoulders relaxed away from your ears and pelvis grounded on the mat.",
    ],
    breathingCue: "Inhale slowly to lift and open your chest; exhale gently softening your shoulders down.",
    inhalePhase: "Inhale open chest",
    exhalePhase: "Exhale relax shoulders",
    safetyNote: "Keep the lift low (Baby Cobra) if you feel any pinching in your lower back.",
  },
  {
    slug: "warrior-two-virabhadrasana",
    name: "Warrior II (Virabhadrasana II)",
    category: "MOBILITY",
    style: "YOGA",
    muscleGroup: "Hips, Legs & Focus",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "Yoga mat / floor",
    metricType: "DURATION",
    defaultSets: 2,
    defaultReps: null,
    defaultDurationSeconds: 45,
    defaultRestSeconds: 15,
    secondsPerRep: 1,
    animationKey: "yoga_warrior",
    benefits: [
      "Builds lower-body endurance while opening tight hips and groin.",
      "Strengthens posture, balance, and breath-centered concentration.",
    ],
    formRules: [
      "Take a wide stance: front toes pointing forward, back foot angled slightly inward.",
      "Bend your front knee over your ankle (not collapsing inward).",
      "Extend arms wide at shoulder height and gaze calmly over your front fingertips; switch sides on set 2.",
    ],
    breathingCue: "Inhale to grow tall through the crown of your head; exhale to settle deeper into your hips.",
    inhalePhase: "Inhale grow tall",
    exhalePhase: "Exhale sink steady",
    safetyNote: "Keep torso upright directly over hips rather than leaning over the front knee.",
  },
  {
    slug: "childs-pose-balasana",
    name: "Child's Pose (Balasana)",
    category: "MOBILITY",
    style: "YOGA",
    muscleGroup: "Lower Back & Hips",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "Yoga mat / floor",
    metricType: "DURATION",
    defaultSets: 2,
    defaultReps: null,
    defaultDurationSeconds: 45,
    defaultRestSeconds: 10,
    secondsPerRep: 1,
    animationKey: "mobility_stretch",
    benefits: [
      "Gently releases lower-back tension and relaxes the nervous system.",
      "Opens hips and shoulders effortlessly at the end of a session.",
    ],
    formRules: [
      "Kneel with big toes touching and knees comfortably wide.",
      "Sit hips back toward heels and walk hands forward on the mat.",
      "Rest your forehead lightly on the floor or a folded towel.",
    ],
    breathingCue: "Inhale deeply into your upper back ribs for 4 seconds; exhale long and slow for 6 seconds.",
    inhalePhase: "4s fill back ribs",
    exhalePhase: "6s release tension",
    safetyNote: "Place a pillow under your knees or hips if knee flexion feels tight.",
  },

  // ── MOBILITY ───────────────────────────────────────────────────────────────
  {
    slug: "cat-cow-spine-flow",
    name: "Cat-Cow Spine Flow",
    category: "MOBILITY",
    style: "MOBILITY",
    muscleGroup: "Spine & Posture",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "DURATION",
    defaultSets: 2,
    defaultReps: null,
    defaultDurationSeconds: 45,
    defaultRestSeconds: 15,
    secondsPerRep: 1,
    animationKey: "mobility_cat_cow",
    benefits: [
      "Lubricates the entire spine and melts away morning or desk stiffness.",
      "Links smooth breath with controlled pelvic and shoulder movement.",
    ],
    formRules: [
      "Start on hands and knees with wrists under shoulders and knees under hips.",
      "Arch your belly gently down while lifting chest (Cow), then round spine high toward ceiling (Cat).",
      "Move slowly vertebra by vertebra without rushing.",
    ],
    breathingCue: "Inhale slowly as your chest opens into Cow; exhale fully as you round your spine into Cat.",
    inhalePhase: "Inhale arch (Cow)",
    exhalePhase: "Exhale round (Cat)",
    safetyNote: "Keep movements gentle and pain-free, especially around the neck.",
  },
  {
    slug: "worlds-greatest-stretch",
    name: "World's Greatest Stretch",
    category: "MOBILITY",
    style: "MOBILITY",
    muscleGroup: "Hips, Thoracic Spine & Hamstrings",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "DURATION",
    defaultSets: 2,
    defaultReps: null,
    defaultDurationSeconds: 50,
    defaultRestSeconds: 15,
    secondsPerRep: 1,
    animationKey: "mobility_stretch",
    benefits: [
      "Opens hip flexors, groins, hamstrings, and upper-back rotation in one fluid move.",
      "Ideal warm-up before strength training or desk-break mobility reset.",
    ],
    formRules: [
      "Step into a long runner's lunge and place your opposite hand flat on the floor.",
      "Rotate your chest toward the front knee and reach your free arm smoothly toward the ceiling.",
      "Switch sides smoothly halfway through or on set 2.",
    ],
    breathingCue: "Inhale as you rotate and reach toward the sky; exhale as you return elbow toward your ankle.",
    inhalePhase: "Inhale open & twist",
    exhalePhase: "Exhale lower elbow",
    safetyNote: "Drop your back knee to the mat for a gentler hip stretch.",
  },
  {
    slug: "thoracic-shoulder-openers",
    name: "Standing Shoulder & Chest Openers",
    category: "MOBILITY",
    style: "MOBILITY",
    muscleGroup: "Shoulders, Neck & Upper Back",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    metricType: "DURATION",
    defaultSets: 2,
    defaultReps: null,
    defaultDurationSeconds: 45,
    defaultRestSeconds: 15,
    secondsPerRep: 1,
    animationKey: "jumping_jack",
    benefits: [
      "Releases tight chest and neck muscles caused by phone and computer work.",
      "Improves overhead shoulder range of motion for safer workouts.",
    ],
    formRules: [
      "Stand tall with ribs tucked and sweep arms slowly in wide pain-free circles.",
      "Squeeze shoulder blades gently behind you as arms open wide like a Y and W.",
      "Keep your chin tucked level rather than jutting forward.",
    ],
    breathingCue: "Inhale deeply as arms sweep wide and open the chest; exhale as shoulders drop relaxed.",
    inhalePhase: "Inhale sweep open",
    exhalePhase: "Exhale soften down",
    safetyNote: "Stay within a comfortable circle size if your shoulders click or feel tight.",
  },
];

export const GUIDED_EXERCISE_BY_SLUG = new Map<string, GuidedExerciseSpec>(
  GUIDED_EXERCISE_CATALOG.map((ex) => [ex.slug, ex])
);

// ── Duration Estimator (Pure & Live-Updating) ────────────────────────────────

export function estimateExerciseSeconds(ex: {
  metricType: ExerciseMetricTypeKey;
  sets: number;
  reps: number | null;
  durationSeconds: number | null;
  restSeconds: number;
  exerciseSlug?: string;
}): number {
  const catalogSpec = ex.exerciseSlug ? GUIDED_EXERCISE_BY_SLUG.get(ex.exerciseSlug) : undefined;
  const secPerRep = catalogSpec?.secondsPerRep ?? 3.5;

  const activePerSet =
    ex.metricType === "DURATION"
      ? Math.max(10, ex.durationSeconds ?? 35)
      : Math.max(15, Math.round((ex.reps ?? 10) * secPerRep));

  const sets = Math.max(1, ex.sets);
  const restBetweenSets = Math.max(0, sets - 1) * Math.max(10, ex.restSeconds);
  const transitionAndCoachingSec = 25;

  return sets * activePerSet + restBetweenSets + transitionAndCoachingSec;
}

/**
 * Computes realistic total workout completion time in minutes (including brief warm-up/transitions).
 */
export function estimateRoutineDurationMinutes(
  exercises: ReadonlyArray<{
    metricType: ExerciseMetricTypeKey;
    sets: number;
    reps: number | null;
    durationSeconds: number | null;
    restSeconds: number;
    exerciseSlug?: string;
  }>
): number {
  if (exercises.length === 0) return 0;
  const warmupBufferSec = 90; // ~1.5 min setup & intro cues
  const totalSec =
    warmupBufferSec +
    exercises.reduce((acc, ex) => acc + estimateExerciseSeconds(ex), 0);
  return Math.max(5, Math.round(totalSec / 60));
}

export function buildPlannedExercise(
  slug: string,
  overrides?: Partial<{
    id: string;
    sets: number;
    reps: number | null;
    weightKg: number | null;
    durationSeconds: number | null;
    restSeconds: number;
  }>
): PlannedExerciseItem {
  const spec = GUIDED_EXERCISE_BY_SLUG.get(slug);
  if (!spec) {
    throw new Error(`Unknown guided exercise slug: ${slug}`);
  }
  return {
    id: overrides?.id ?? `${spec.slug}-${Math.random().toString(36).slice(2, 8)}`,
    exerciseSlug: spec.slug,
    name: spec.name,
    category: spec.category,
    style: spec.style,
    muscleGroup: spec.muscleGroup,
    equipmentTier: spec.equipmentTier,
    equipmentLabel: spec.equipmentLabel,
    metricType: spec.metricType,
    sets: overrides?.sets ?? spec.defaultSets,
    reps: overrides?.reps !== undefined ? overrides.reps : spec.defaultReps,
    weightKg: overrides?.weightKg ?? null,
    durationSeconds:
      overrides?.durationSeconds !== undefined
        ? overrides.durationSeconds
        : spec.defaultDurationSeconds,
    restSeconds: overrides?.restSeconds ?? spec.defaultRestSeconds,
    animationKey: spec.animationKey,
    benefits: [...spec.benefits],
    formRules: [...spec.formRules],
    breathingCue: spec.breathingCue,
    inhalePhase: spec.inhalePhase,
    exhalePhase: spec.exhalePhase,
    safetyNote: spec.safetyNote,
  };
}

// ── Curated Trainer-Led Workouts Library (Filterable) ────────────────────────

function makeTrainerRoutine(params: {
  id: string;
  title: string;
  subtitle: string;
  style: WorkoutStyle;
  category: WorkoutCategoryKey;
  equipmentTier: EquipmentAccess;
  equipmentLabel: string;
  focusMuscles: string;
  level: ExperienceLevel;
  coachIntro: string;
  items: Array<{
    slug: string;
    sets?: number;
    reps?: number | null;
    durationSeconds?: number | null;
    restSeconds?: number;
  }>;
}): TrainerWorkoutRoutine {
  const exercises = params.items.map((item, idx) =>
    buildPlannedExercise(item.slug, {
      id: `${params.id}-ex-${idx + 1}`,
      sets: item.sets,
      reps: item.reps,
      durationSeconds: item.durationSeconds,
      restSeconds: item.restSeconds,
    })
  );
  return {
    id: params.id,
    title: params.title,
    subtitle: params.subtitle,
    style: params.style,
    category: params.category,
    equipmentTier: params.equipmentTier,
    equipmentLabel: params.equipmentLabel,
    focusMuscles: params.focusMuscles,
    level: params.level,
    estimatedMinutes: estimateRoutineDurationMinutes(exercises),
    coachIntro: params.coachIntro,
    exercises,
  };
}

export const TRAINER_WORKOUT_ROUTINES: readonly TrainerWorkoutRoutine[] = [
  makeTrainerRoutine({
    id: "strength-home-upper-push",
    title: "Home Upper Body Push & Core",
    subtitle: "Crisp zero-equipment chest, shoulder, triceps, and core builder.",
    style: "STRENGTH",
    category: "STRENGTH",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    focusMuscles: "Chest, Shoulders, Triceps & Core",
    level: "BEGINNER",
    coachIntro: "Focus on smooth lowering tempos and full breath control on every rep.",
    items: [
      { slug: "cat-cow-spine-flow", sets: 1, durationSeconds: 45, restSeconds: 15 },
      { slug: "incline-push-ups", sets: 3, reps: 12, restSeconds: 40 },
      { slug: "push-ups", sets: 3, reps: 10, restSeconds: 45 },
      { slug: "pike-push-ups", sets: 3, reps: 8, restSeconds: 45 },
      { slug: "tricep-chair-dips", sets: 3, reps: 12, restSeconds: 40 },
      { slug: "forearm-plank", sets: 3, durationSeconds: 40, restSeconds: 35 },
    ],
  }),
  makeTrainerRoutine({
    id: "strength-home-lower-glutes",
    title: "Home Legs, Glutes & Posture",
    subtitle: "Equipment-free lower body strength plus posterior-chain stability.",
    style: "STRENGTH",
    category: "STRENGTH",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    focusMuscles: "Quads, Glutes, Hamstrings & Back",
    level: "BEGINNER",
    coachIntro: "Drive evenly through your heels and pause briefly at the top of each bridge.",
    items: [
      { slug: "worlds-greatest-stretch", sets: 1, durationSeconds: 50, restSeconds: 15 },
      { slug: "bodyweight-squats", sets: 4, reps: 15, restSeconds: 45 },
      { slug: "reverse-lunges", sets: 3, reps: 12, restSeconds: 45 },
      { slug: "glute-bridges", sets: 3, reps: 15, restSeconds: 40 },
      { slug: "superman-back-extensions", sets: 3, reps: 12, restSeconds: 40 },
      { slug: "dead-bug-core", sets: 3, reps: 12, restSeconds: 35 },
    ],
  }),
  makeTrainerRoutine({
    id: "strength-home-full-express",
    title: "15-Min Full-Body Strength Express",
    subtitle: "Short, zero-equipment daily strength hit for busy study or work days.",
    style: "STRENGTH",
    category: "STRENGTH",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    focusMuscles: "Full Body",
    level: "BEGINNER",
    coachIntro: "Clean form over speed — four high-value moves that cover every major muscle group.",
    items: [
      { slug: "bodyweight-squats", sets: 3, reps: 15, restSeconds: 35 },
      { slug: "push-ups", sets: 3, reps: 10, restSeconds: 35 },
      { slug: "glute-bridges", sets: 3, reps: 14, restSeconds: 30 },
      { slug: "forearm-plank", sets: 2, durationSeconds: 40, restSeconds: 30 },
    ],
  }),
  makeTrainerRoutine({
    id: "strength-dumbbell-full-body",
    title: "Home Dumbbell Full-Body Hypertrophy",
    subtitle: "Balanced strength routine using a single pair of home dumbbells.",
    style: "STRENGTH",
    category: "STRENGTH",
    equipmentTier: "HOME_DUMBBELLS",
    equipmentLabel: "Home dumbbells",
    focusMuscles: "Legs, Back, Chest, Shoulders & Arms",
    level: "INTERMEDIATE",
    coachIntro: "Pick a weight that makes the last 2 reps challenging while keeping your spine neutral.",
    items: [
      { slug: "dumbbell-goblet-squats", sets: 3, reps: 12, restSeconds: 55 },
      { slug: "dumbbell-floor-press", sets: 3, reps: 12, restSeconds: 55 },
      { slug: "dumbbell-rows", sets: 3, reps: 12, restSeconds: 55 },
      { slug: "dumbbell-romanian-deadlift", sets: 3, reps: 12, restSeconds: 55 },
      { slug: "dumbbell-shoulder-press", sets: 3, reps: 10, restSeconds: 55 },
      { slug: "dumbbell-curls", sets: 3, reps: 12, restSeconds: 45 },
    ],
  }),
  makeTrainerRoutine({
    id: "strength-dumbbell-upper-sculpt",
    title: "Dumbbell Upper Body Push & Pull",
    subtitle: "Targeted back, chest, shoulders, and biceps routine at home.",
    style: "STRENGTH",
    category: "STRENGTH",
    equipmentTier: "HOME_DUMBBELLS",
    equipmentLabel: "Home dumbbells",
    focusMuscles: "Chest, Back, Shoulders & Biceps",
    level: "INTERMEDIATE",
    coachIntro: "Alternate pushing and pulling cleanly to keep posture balanced and shoulders happy.",
    items: [
      { slug: "thoracic-shoulder-openers", sets: 1, durationSeconds: 45, restSeconds: 15 },
      { slug: "dumbbell-floor-press", sets: 4, reps: 12, restSeconds: 55 },
      { slug: "dumbbell-rows", sets: 4, reps: 12, restSeconds: 55 },
      { slug: "dumbbell-shoulder-press", sets: 3, reps: 10, restSeconds: 55 },
      { slug: "dumbbell-curls", sets: 3, reps: 12, restSeconds: 45 },
      { slug: "forearm-plank", sets: 2, durationSeconds: 45, restSeconds: 35 },
    ],
  }),
  makeTrainerRoutine({
    id: "strength-gym-push-pull",
    title: "Full Gym Upper Strength Builder",
    subtitle: "Classic compound gym session with bench, pulldowns, rows, and presses.",
    style: "STRENGTH",
    category: "STRENGTH",
    equipmentTier: "GYM",
    equipmentLabel: "Full gym",
    focusMuscles: "Chest, Back, Shoulders & Arms",
    level: "INTERMEDIATE",
    coachIntro: "Take full rest periods on heavy barbell and cable sets so every set stays crisp.",
    items: [
      { slug: "thoracic-shoulder-openers", sets: 1, durationSeconds: 45, restSeconds: 15 },
      { slug: "barbell-bench-press", sets: 4, reps: 8, restSeconds: 90 },
      { slug: "lat-pulldown", sets: 4, reps: 10, restSeconds: 75 },
      { slug: "seated-cable-row", sets: 3, reps: 12, restSeconds: 65 },
      { slug: "dumbbell-shoulder-press", sets: 3, reps: 10, restSeconds: 65 },
      { slug: "dumbbell-curls", sets: 3, reps: 12, restSeconds: 50 },
    ],
  }),
  makeTrainerRoutine({
    id: "strength-gym-legs-power",
    title: "Full Gym Leg Day & Core",
    subtitle: "Progressive lower-body strength built around squats, RDLs, and leg press.",
    style: "STRENGTH",
    category: "STRENGTH",
    equipmentTier: "GYM",
    equipmentLabel: "Full gym",
    focusMuscles: "Quads, Hamstrings, Glutes & Core",
    level: "INTERMEDIATE",
    coachIntro: "Warm up hips first, brace your core before descending, and control every lowering phase.",
    items: [
      { slug: "worlds-greatest-stretch", sets: 2, durationSeconds: 45, restSeconds: 15 },
      { slug: "barbell-back-squat", sets: 4, reps: 8, restSeconds: 90 },
      { slug: "dumbbell-romanian-deadlift", sets: 3, reps: 10, restSeconds: 75 },
      { slug: "leg-press-machine", sets: 3, reps: 12, restSeconds: 75 },
      { slug: "reverse-lunges", sets: 3, reps: 10, restSeconds: 55 },
      { slug: "forearm-plank", sets: 3, durationSeconds: 45, restSeconds: 40 },
    ],
  }),
  makeTrainerRoutine({
    id: "hiit-morning-burner-12",
    title: "12-Min Zero-Equipment Morning HIIT",
    subtitle: "High-energy cardio intervals with built-in voice countdowns and recovery.",
    style: "HIIT",
    category: "CARDIO",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    focusMuscles: "Full Body Cardio & Core",
    level: "BEGINNER",
    coachIntro: "Work briskly during the timer, breathe steady, and recover fully on every rest bell.",
    items: [
      { slug: "jumping-jacks", sets: 3, durationSeconds: 35, restSeconds: 20 },
      { slug: "high-knees-march", sets: 3, durationSeconds: 30, restSeconds: 20 },
      { slug: "mountain-climbers", sets: 3, durationSeconds: 30, restSeconds: 25 },
      { slug: "bodyweight-squats", sets: 3, reps: 15, restSeconds: 25 },
    ],
  }),
  makeTrainerRoutine({
    id: "hiit-fat-loss-circuit-22",
    title: "22-Min Conditioning & Sweat Circuit",
    subtitle: "Alternating cardio bursts and core holds to torch stamina without a gym.",
    style: "HIIT",
    category: "CARDIO",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    focusMuscles: "Full Body Conditioning",
    level: "INTERMEDIATE",
    coachIntro: "Use the low-impact step option anytime your heart rate spikes too high — consistency beats burnout.",
    items: [
      { slug: "jumping-jacks", sets: 3, durationSeconds: 40, restSeconds: 20 },
      { slug: "bodyweight-burpees", sets: 3, durationSeconds: 30, restSeconds: 30 },
      { slug: "mountain-climbers", sets: 3, durationSeconds: 35, restSeconds: 25 },
      { slug: "high-knees-march", sets: 3, durationSeconds: 35, restSeconds: 25 },
      { slug: "reverse-lunges", sets: 3, reps: 14, restSeconds: 30 },
      { slug: "forearm-plank", sets: 3, durationSeconds: 40, restSeconds: 25 },
    ],
  }),
  makeTrainerRoutine({
    id: "yoga-morning-flow-12",
    title: "Energizing Morning Yoga Flow",
    subtitle: "Breath-led postures to wake up your spine, hips, and focus.",
    style: "YOGA",
    category: "MOBILITY",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "Yoga mat / floor",
    focusMuscles: "Spine, Hips, Hamstrings & Breath",
    level: "BEGINNER",
    coachIntro: "Match every posture to slow, steady inhales and long relaxing exhales.",
    items: [
      { slug: "cat-cow-spine-flow", sets: 2, durationSeconds: 45, restSeconds: 15 },
      { slug: "downward-facing-dog", sets: 2, durationSeconds: 45, restSeconds: 15 },
      { slug: "cobra-pose-bhujangasana", sets: 2, durationSeconds: 40, restSeconds: 15 },
      { slug: "warrior-two-virabhadrasana", sets: 2, durationSeconds: 45, restSeconds: 15 },
      { slug: "childs-pose-balasana", sets: 2, durationSeconds: 45, restSeconds: 10 },
    ],
  }),
  makeTrainerRoutine({
    id: "mobility-desk-reset-10",
    title: "10-Min Desk & Posture Mobility Reset",
    subtitle: "Quick neck, shoulder, thoracic, and hip relief between work or study blocks.",
    style: "MOBILITY",
    category: "MOBILITY",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "No equipment",
    focusMuscles: "Neck, Shoulders, Spine & Hips",
    level: "BEGINNER",
    coachIntro: "Move gently with zero forcing — let each exhale soften tight shoulders and hips.",
    items: [
      { slug: "thoracic-shoulder-openers", sets: 2, durationSeconds: 45, restSeconds: 15 },
      { slug: "cat-cow-spine-flow", sets: 2, durationSeconds: 45, restSeconds: 15 },
      { slug: "worlds-greatest-stretch", sets: 2, durationSeconds: 50, restSeconds: 15 },
      { slug: "childs-pose-balasana", sets: 1, durationSeconds: 60, restSeconds: 10 },
    ],
  }),
  makeTrainerRoutine({
    id: "mobility-evening-recovery-18",
    title: "Evening Full-Body Unwind & Mobility",
    subtitle: "Gentle recovery flow for sore legs, tight lower backs, and calmer sleep.",
    style: "MOBILITY",
    category: "MOBILITY",
    equipmentTier: "HOME_NO_EQUIPMENT",
    equipmentLabel: "Yoga mat / floor",
    focusMuscles: "Full Body Recovery",
    level: "BEGINNER",
    coachIntro: "Slow your breath down on every hold to signal your nervous system to wind down.",
    items: [
      { slug: "cat-cow-spine-flow", sets: 2, durationSeconds: 45, restSeconds: 15 },
      { slug: "worlds-greatest-stretch", sets: 2, durationSeconds: 50, restSeconds: 15 },
      { slug: "downward-facing-dog", sets: 2, durationSeconds: 45, restSeconds: 15 },
      { slug: "cobra-pose-bhujangasana", sets: 2, durationSeconds: 40, restSeconds: 15 },
      { slug: "glute-bridges", sets: 2, reps: 12, restSeconds: 25 },
      { slug: "childs-pose-balasana", sets: 2, durationSeconds: 60, restSeconds: 10 },
    ],
  }),
];

// ── Personalized Weekly Plan Generator ───────────────────────────────────────

type DayTemplateSpec = {
  title: string;
  focusMuscles: string;
  style: WorkoutStyle;
  category: WorkoutCategoryKey;
  slugs: string[];
};

function pickDayTemplates(
  equipment: EquipmentAccess,
  goal: WorkoutGoalFocus
): DayTemplateSpec[] {
  if (goal === "YOGA_MOBILITY") {
    return [
      {
        title: "Morning Yoga & Spine Flow",
        focusMuscles: "Spine, Hamstrings & Hips",
        style: "YOGA",
        category: "MOBILITY",
        slugs: [
          "cat-cow-spine-flow",
          "downward-facing-dog",
          "cobra-pose-bhujangasana",
          "warrior-two-virabhadrasana",
          "childs-pose-balasana",
        ],
      },
      {
        title: "Joint Mobility & Core Stability",
        focusMuscles: "Shoulders, Hips & Core",
        style: "MOBILITY",
        category: "MOBILITY",
        slugs: [
          "thoracic-shoulder-openers",
          "worlds-greatest-stretch",
          "glute-bridges",
          "dead-bug-core",
          "forearm-plank",
        ],
      },
      {
        title: "Gentle Strength & Posture",
        focusMuscles: "Legs, Back & Posture",
        style: "STRENGTH",
        category: "STRENGTH",
        slugs:
          equipment === "HOME_NO_EQUIPMENT"
            ? [
                "bodyweight-squats",
                "incline-push-ups",
                "superman-back-extensions",
                "glute-bridges",
                "childs-pose-balasana",
              ]
            : [
                "dumbbell-goblet-squats",
                "dumbbell-rows",
                "glute-bridges",
                "thoracic-shoulder-openers",
                "childs-pose-balasana",
              ],
      },
      {
        title: "Evening De-Stress Yoga",
        focusMuscles: "Full Body Flexibility",
        style: "YOGA",
        category: "MOBILITY",
        slugs: [
          "cat-cow-spine-flow",
          "worlds-greatest-stretch",
          "downward-facing-dog",
          "cobra-pose-bhujangasana",
          "childs-pose-balasana",
        ],
      },
    ];
  }

  const upperPush: DayTemplateSpec =
    equipment === "GYM"
      ? {
          title: "Push Day — Chest, Shoulders & Triceps",
          focusMuscles: "Chest, Shoulders & Triceps",
          style: "STRENGTH",
          category: "STRENGTH",
          slugs: [
            "thoracic-shoulder-openers",
            "barbell-bench-press",
            "dumbbell-shoulder-press",
            "push-ups",
            "tricep-chair-dips",
            "forearm-plank",
          ],
        }
      : equipment === "HOME_DUMBBELLS"
        ? {
            title: "Upper Push — Chest, Shoulders & Core",
            focusMuscles: "Chest, Shoulders, Triceps & Core",
            style: "STRENGTH",
            category: "STRENGTH",
            slugs: [
              "thoracic-shoulder-openers",
              "dumbbell-floor-press",
              "dumbbell-shoulder-press",
              "push-ups",
              "tricep-chair-dips",
              "forearm-plank",
            ],
          }
        : {
            title: "Upper Push & Core — No Equipment",
            focusMuscles: "Chest, Shoulders, Triceps & Core",
            style: "STRENGTH",
            category: "STRENGTH",
            slugs: [
              "thoracic-shoulder-openers",
              "incline-push-ups",
              "push-ups",
              "pike-push-ups",
              "tricep-chair-dips",
              "forearm-plank",
            ],
          };

  const upperPull: DayTemplateSpec =
    equipment === "GYM"
      ? {
          title: "Pull Day — Back, Lats & Biceps",
          focusMuscles: "Back, Lats & Biceps",
          style: "STRENGTH",
          category: "STRENGTH",
          slugs: [
            "cat-cow-spine-flow",
            "lat-pulldown",
            "seated-cable-row",
            "dumbbell-rows",
            "dumbbell-curls",
            "dead-bug-core",
          ],
        }
      : equipment === "HOME_DUMBBELLS"
        ? {
            title: "Upper Pull & Posture — Dumbbells",
            focusMuscles: "Back, Biceps & Posterior Chain",
            style: "STRENGTH",
            category: "STRENGTH",
            slugs: [
              "cat-cow-spine-flow",
              "dumbbell-rows",
              "dumbbell-romanian-deadlift",
              "dumbbell-curls",
              "superman-back-extensions",
              "dead-bug-core",
            ],
          }
        : {
            title: "Back, Posture & Core — No Equipment",
            focusMuscles: "Upper Back, Core & Posture",
            style: "STRENGTH",
            category: "STRENGTH",
            slugs: [
              "cat-cow-spine-flow",
              "superman-back-extensions",
              "glute-bridges",
              "dead-bug-core",
              "forearm-plank",
              "cobra-pose-bhujangasana",
            ],
          };

  const lowerBody: DayTemplateSpec =
    equipment === "GYM"
      ? {
          title: "Legs & Glutes — Gym Strength",
          focusMuscles: "Quads, Hamstrings & Glutes",
          style: "STRENGTH",
          category: "STRENGTH",
          slugs: [
            "worlds-greatest-stretch",
            "barbell-back-squat",
            "dumbbell-romanian-deadlift",
            "leg-press-machine",
            "reverse-lunges",
            "forearm-plank",
          ],
        }
      : equipment === "HOME_DUMBBELLS"
        ? {
            title: "Legs & Glutes — Home Dumbbells",
            focusMuscles: "Quads, Hamstrings & Glutes",
            style: "STRENGTH",
            category: "STRENGTH",
            slugs: [
              "worlds-greatest-stretch",
              "dumbbell-goblet-squats",
              "dumbbell-romanian-deadlift",
              "reverse-lunges",
              "glute-bridges",
              "dead-bug-core",
            ],
          }
        : {
            title: "Legs & Glutes — No Equipment",
            focusMuscles: "Quads, Glutes & Hamstrings",
            style: "STRENGTH",
            category: "STRENGTH",
            slugs: [
              "worlds-greatest-stretch",
              "bodyweight-squats",
              "reverse-lunges",
              "glute-bridges",
              "superman-back-extensions",
              "forearm-plank",
            ],
          };

  const hiitCardio: DayTemplateSpec = {
    title: "HIIT Conditioning & Fat Burn",
    focusMuscles: "Full Body Cardio & Core",
    style: "HIIT",
    category: "CARDIO",
    slugs: [
      "jumping-jacks",
      "high-knees-march",
      "mountain-climbers",
      "bodyweight-burpees",
      "bodyweight-squats",
      "forearm-plank",
    ],
  };

  const mobilityFlow: DayTemplateSpec = {
    title: "Yoga & Active Mobility Flow",
    focusMuscles: "Spine, Hips & Shoulders",
    style: "YOGA",
    category: "MOBILITY",
    slugs: [
      "cat-cow-spine-flow",
      "worlds-greatest-stretch",
      "downward-facing-dog",
      "cobra-pose-bhujangasana",
      "warrior-two-virabhadrasana",
      "childs-pose-balasana",
    ],
  };

  if (goal === "FAT_LOSS_HIIT") {
    return [hiitCardio, lowerBody, upperPush, hiitCardio, upperPull, mobilityFlow];
  }
  if (goal === "STRENGTH_MUSCLE") {
    return [upperPush, lowerBody, upperPull, upperPush, lowerBody, mobilityFlow];
  }
  // BALANCED
  return [upperPush, lowerBody, hiitCardio, upperPull, mobilityFlow, lowerBody];
}

function getTrainingDayIndices(daysPerWeek: number): number[] {
  switch (daysPerWeek) {
    case 3:
      return [0, 2, 4]; // Mon, Wed, Fri
    case 4:
      return [0, 1, 3, 4]; // Mon, Tue, Thu, Fri
    case 5:
      return [0, 1, 2, 4, 5]; // Mon, Tue, Wed, Fri, Sat
    case 6:
      return [0, 1, 2, 3, 4, 5]; // Mon..Sat
    default:
      return [0, 1, 3, 4];
  }
}

function scaleExercisesForDurationAndLevel(
  slugs: string[],
  preferredMinutes: number,
  level: ExperienceLevel,
  dayIndex: number
): PlannedExerciseItem[] {
  const maxExercises =
    preferredMinutes <= 15 ? 4 : preferredMinutes <= 25 ? 5 : 6;
  const chosenSlugs = slugs.slice(0, maxExercises);

  const setsDelta =
    level === "BEGINNER"
      ? preferredMinutes <= 15
        ? -1
        : 0
      : level === "ADVANCED"
        ? 1
        : 0;
  const repScale =
    level === "BEGINNER" ? 0.85 : level === "ADVANCED" ? 1.15 : 1;
  const restScale = preferredMinutes <= 15 ? 0.75 : 1;

  return chosenSlugs.map((slug, idx) => {
    const spec = GUIDED_EXERCISE_BY_SLUG.get(slug)!;
    const isWarmupSlot = idx === 0 && (spec.style === "MOBILITY" || spec.style === "YOGA");

    const sets = isWarmupSlot
      ? 1
      : Math.max(2, Math.min(5, spec.defaultSets + setsDelta));
    const reps =
      spec.defaultReps !== null
        ? Math.max(6, Math.round(spec.defaultReps * repScale))
        : null;
    const durationSeconds =
      spec.defaultDurationSeconds !== null
        ? Math.max(20, Math.round((spec.defaultDurationSeconds * repScale) / 5) * 5)
        : null;
    const restSeconds = Math.max(
      15,
      Math.round((spec.defaultRestSeconds * restScale) / 5) * 5
    );

    return buildPlannedExercise(slug, {
      id: `plan-d${dayIndex}-ex-${idx + 1}`,
      sets,
      reps,
      durationSeconds,
      restSeconds,
    });
  });
}

export function generatePersonalizedWorkoutPlan(
  prefs: WorkoutPlanPreferences
): UserWorkoutPlan {
  const activeDayIndices = new Set(getTrainingDayIndices(prefs.daysPerWeek));
  const templates = pickDayTemplates(prefs.equipmentAccess, prefs.goalFocus);

  let templateCursor = 0;
  const days: WorkoutPlanDay[] = DAY_LABELS.map((dayLabel, dayIndex) => {
    if (!activeDayIndices.has(dayIndex)) {
      return {
        dayIndex,
        dayLabel,
        isRestDay: true,
        title: "Rest & Light Walk",
        focusMuscles: "Recovery & Nervous System Reset",
        style: "MOBILITY",
        category: "MOBILITY",
        estimatedMinutes: 0,
        exercises: [],
      };
    }

    const tmpl = templates[templateCursor % templates.length]!;
    templateCursor += 1;

    const exercises = scaleExercisesForDurationAndLevel(
      tmpl.slugs,
      prefs.preferredMinutes,
      prefs.experienceLevel,
      dayIndex
    );

    return {
      dayIndex,
      dayLabel,
      isRestDay: false,
      title: tmpl.title,
      focusMuscles: tmpl.focusMuscles,
      style: tmpl.style,
      category: tmpl.category,
      estimatedMinutes: estimateRoutineDurationMinutes(exercises),
      exercises,
    };
  });

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    preferences: { ...prefs },
    days,
  };
}

// ── Zod Validation Schemas for API Persistence ───────────────────────────────

export const workoutPlanPreferencesSchema = z.object({
  equipmentAccess: z.enum(["HOME_NO_EQUIPMENT", "HOME_DUMBBELLS", "GYM"]),
  goalFocus: z.enum(["STRENGTH_MUSCLE", "FAT_LOSS_HIIT", "YOGA_MOBILITY", "BALANCED"]),
  daysPerWeek: z.number().int().min(3).max(6),
  preferredMinutes: z.number().int().min(10).max(90),
  experienceLevel: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]).default("BEGINNER"),
});

export const plannedExerciseItemSchema = z.object({
  id: z.string().trim().min(1).max(80),
  exerciseSlug: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(100),
  category: z.enum([
    "STRENGTH",
    "CARDIO",
    "WALKING",
    "RUNNING",
    "CYCLING",
    "MOBILITY",
    "SPORTS",
    "OTHER",
  ]),
  style: z.enum(["STRENGTH", "HIIT", "YOGA", "MOBILITY"]),
  muscleGroup: z.string().trim().min(1).max(80),
  equipmentTier: z.enum(["HOME_NO_EQUIPMENT", "HOME_DUMBBELLS", "GYM"]),
  equipmentLabel: z.string().trim().min(1).max(80),
  metricType: z.enum(["REPS", "DURATION", "DISTANCE"]),
  sets: z.number().int().min(1).max(15),
  reps: z.number().int().min(1).max(500).nullable(),
  weightKg: z.number().min(0).max(500).nullable().optional().default(null),
  durationSeconds: z.number().int().min(5).max(3600).nullable(),
  restSeconds: z.number().int().min(5).max(600),
  animationKey: z.enum([
    "pushup",
    "squat",
    "lunge",
    "plank",
    "row",
    "curl",
    "press",
    "hinge",
    "bridge",
    "jumping_jack",
    "mountain_climber",
    "burpee",
    "yoga_down_dog",
    "yoga_cobra",
    "yoga_warrior",
    "mobility_cat_cow",
    "mobility_stretch",
  ]),
  benefits: z.array(z.string().max(300)).max(6),
  formRules: z.array(z.string().max(300)).max(8),
  breathingCue: z.string().max(300),
  inhalePhase: z.string().max(80),
  exhalePhase: z.string().max(80),
  safetyNote: z.string().max(300),
});

export const workoutPlanDaySchema = z.object({
  dayIndex: z.number().int().min(0).max(6),
  dayLabel: z.string().trim().min(1).max(20),
  isRestDay: z.boolean(),
  title: z.string().trim().min(1).max(100),
  focusMuscles: z.string().trim().min(1).max(120),
  style: z.enum(["STRENGTH", "HIIT", "YOGA", "MOBILITY"]),
  category: z.enum([
    "STRENGTH",
    "CARDIO",
    "WALKING",
    "RUNNING",
    "CYCLING",
    "MOBILITY",
    "SPORTS",
    "OTHER",
  ]),
  estimatedMinutes: z.number().int().min(0).max(240),
  exercises: z.array(plannedExerciseItemSchema).max(25),
});

export const userWorkoutPlanSchema = z.object({
  version: z.literal(1).default(1),
  updatedAt: z.string().optional(),
  preferences: workoutPlanPreferencesSchema,
  days: z.array(workoutPlanDaySchema).length(7),
});

/**
 * Recomputes accurate estimatedMinutes for every day in a user's saved plan
 * so customized edits always show truthful completion times.
 */
export function normalizeUserWorkoutPlan(plan: UserWorkoutPlan): UserWorkoutPlan {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    preferences: plan.preferences,
    days: plan.days.map((d) => ({
      ...d,
      isRestDay: d.exercises.length === 0 ? true : d.isRestDay,
      estimatedMinutes: d.isRestDay
        ? 0
        : estimateRoutineDurationMinutes(d.exercises),
    })),
  };
}
