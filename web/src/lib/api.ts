import type {
  ActivityLevel,
  DietType,
  GoalDirection,
  GoalTag,
  SexForEquations,
} from "./onboardingSchema";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

export type TargetKey =
  | "KCAL"
  | "PROTEIN_G"
  | "FIBRE_G"
  | "WATER_ML"
  | "FRUIT_SERVINGS"
  | "VEG_G"
  | "DAIRY_ML"
  | "WEIGHT_KG"
  | "SLEEP_DURATION_MIN";

export type TargetOrigin =
  | "CALCULATED"
  | "STANDARD_REFERENCE"
  | "USER_SET"
  | "AI_SUGGESTED";

export interface UserProfile {
  userId: string;
  dateOfBirth: string | null;
  timezone: string;
  country: string;
  genderIdentity?: string | null;
  sexForEquations?: SexForEquations | null;
  heightCm?: number | null;
  activityLevel?: ActivityLevel | null;
  goalDirection?: GoalDirection | null;
  goals?: GoalTag[];
  dietType?: DietType | null;
  allergies?: string[];
  foodsAvoided?: string[];
  monthlyFoodBudgetInr?: number | null;
  livesInHostelOrPg?: boolean | null;
  hasFridge?: boolean | null;
  hasKettleOrCooking?: boolean | null;
  specialisedNeedsFlag?: boolean;
  onboardingCompletedAt: string | null;
}

export interface MeResponse {
  user: AuthUser;
  profile: UserProfile | null;
}

export interface OnboardingPayload {
  displayName?: string;
  dateOfBirth: string;
  timezone?: string;
  country?: string;
  genderIdentity?: string | null;
  sexForEquations?: SexForEquations | null;
  heightCm: number;
  weightKg: number;
  waistCm?: number | null;
  activityLevel: ActivityLevel;
  goalDirection: GoalDirection;
  goals: GoalTag[];
  dietType: DietType;
  allergies: string[];
  foodsAvoided: string[];
  monthlyFoodBudgetInr?: number | null;
  livesInHostelOrPg?: boolean | null;
  hasFridge?: boolean | null;
  hasKettleOrCooking?: boolean | null;
  specialisedNeedsFlag: boolean;
}

export interface BmiAssessment {
  bmi: number;
  category: "UNDERWEIGHT" | "NORMAL" | "OVERWEIGHT" | "OBESE" | null;
  label: string | null;
  isEstimate: true;
  origin: "CALCULATED";
  limitationNote: string | null;
  asianThresholdNote: string | null;
}

export type BmrEstimate =
  | {
      kind: "single";
      value: number;
      unit: "kcal/day";
      origin: "CALCULATED";
      isEstimate: true;
      label: string;
    }
  | {
      kind: "range";
      min: number;
      max: number;
      unit: "kcal/day";
      origin: "CALCULATED";
      isEstimate: true;
      label: string;
    };

export type TdeeEstimate =
  | {
      kind: "single";
      value: number;
      multiplier: number;
      activityLevel: ActivityLevel;
      unit: "kcal/day";
      origin: "CALCULATED";
      isEstimate: true;
      label: string;
    }
  | {
      kind: "range";
      min: number;
      max: number;
      multiplier: number;
      activityLevel: ActivityLevel;
      unit: "kcal/day";
      origin: "CALCULATED";
      isEstimate: true;
      label: string;
    };

export type EnergyTargetSuggestion =
  | {
      suppressed: true;
      reason: "SPECIALISED_NEEDS" | "UNDER_18" | "UNDERWEIGHT_LOSE_BLOCKED";
      message: string;
      allowedAlternatives?: ("MAINTAIN" | "GAIN")[];
    }
  | {
      suppressed: false;
      kind: "single";
      value: number;
      adjustmentKcal: number;
      weeklyChangeCapKg: 0.5;
      unit: "kcal/day";
      origin: "CALCULATED";
      isEstimate: true;
      label: string;
      note: string;
    }
  | {
      suppressed: false;
      kind: "range";
      min: number;
      max: number;
      adjustmentKcal: number;
      weeklyChangeCapKg: 0.5;
      unit: "kcal/day";
      origin: "CALCULATED";
      isEstimate: true;
      label: string;
      note: string;
    };

export interface StartingTargetItem {
  key: TargetKey;
  value: number;
  unit: string;
  origin: TargetOrigin;
  isEstimate: true;
  label: string;
  note: string;
  sourceUrl?: string;
}

export interface NutritionTargetRow {
  id: string;
  userId: string;
  key: TargetKey;
  value: number;
  unit: string;
  effectiveFrom: string;
  origin: TargetOrigin;
  note: string | null;
  createdAt: string;
}

export interface OnboardingResponse {
  profile: UserProfile;
  bodyMetric: unknown;
  assessment: {
    ageYears: number;
    bmi: BmiAssessment;
    bmr: BmrEstimate;
    tdee: TdeeEstimate;
    energyTarget: EnergyTargetSuggestion;
  };
  startingTargets: {
    suppressed: boolean;
    message: string | null;
    targets: StartingTargetItem[];
  };
  targets: NutritionTargetRow[];
  idempotentReplay: boolean;
}

export interface TargetsResponse {
  current: Partial<Record<TargetKey, NutritionTargetRow>>;
  history: Partial<Record<TargetKey, NutritionTargetRow[]>>;
}

function getCookie(name: string): string | null {
  const prefix = `${name}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function parseJsonOrThrow<T>(res: Response, fallbackMessage: string): Promise<T> {
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null;
    throw new ApiError(
      res.status,
      body?.error?.code ?? "REQUEST_FAILED",
      body?.error?.message ?? fallbackMessage
    );
  }
  return (await res.json()) as T;
}

export async function fetchMe(): Promise<MeResponse> {
  const res = await fetch("/api/auth/me", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<MeResponse>(res, "Failed to load session");
}

export async function fetchProfile(): Promise<{ profile: UserProfile }> {
  const res = await fetch("/api/profile", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ profile: UserProfile }>(res, "Failed to load profile");
}

export interface UpdateProfilePayload {
  displayName?: string;
  dateOfBirth?: string;
  timezone?: string;
  country?: string;
  genderIdentity?: string | null;
  sexForEquations?: SexForEquations | null;
  heightCm?: number;
  activityLevel?: ActivityLevel;
  goalDirection?: GoalDirection;
  goals?: GoalTag[];
  dietType?: DietType;
  allergies?: string[];
  foodsAvoided?: string[];
  monthlyFoodBudgetInr?: number | null;
  livesInHostelOrPg?: boolean | null;
  hasFridge?: boolean | null;
  hasKettleOrCooking?: boolean | null;
  specialisedNeedsFlag?: boolean;
  recalculateTargets?: boolean;
}

export interface UpdateProfileResponse {
  profile: UserProfile;
  displayName: string;
  recalculation: {
    updatedTargetKeys: string[];
    skippedUserSetKeys: string[];
  } | null;
}

export async function updateProfile(
  payload: UpdateProfilePayload
): Promise<UpdateProfileResponse> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/profile", {
    method: "PATCH",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<UpdateProfileResponse>(res, "Could not update profile");
}

export async function submitOnboarding(payload: OnboardingPayload): Promise<OnboardingResponse> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/onboarding", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<OnboardingResponse>(res, "Could not save onboarding details");
}

export async function fetchTargets(): Promise<TargetsResponse> {
  const res = await fetch("/api/targets", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<TargetsResponse>(res, "Failed to load targets");
}

export async function updateTarget(
  key: TargetKey,
  payload: { value: number; unit?: string; note?: string }
): Promise<{ target: NutritionTargetRow }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/targets/${encodeURIComponent(key)}`, {
    method: "PUT",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ target: NutritionTargetRow }>(res, "Failed to update target");
}

export async function logout(): Promise<void> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "X-CSRF-Token": csrfToken,
    },
  });
  await parseJsonOrThrow<{ ok: boolean }>(res, "Failed to log out");
}

export interface HabitLogRow {
  id: string;
  userId: string;
  habitKey: string;
  logDate: string;
  quantity: number;
  alternativeKey: string | null;
  source: string;
  clientRequestId: string;
  createdAt: string;
}

export interface DailyHabitItem {
  key: string;
  label: string;
  icon: string;
  requiredQuantity: number;
  loggedQuantity: number;
  done: boolean;
  alternatives: ReadonlyArray<{ key: string; label: string }> | null;
  logs: HabitLogRow[];
}

export interface WeeklyHabitItem {
  key: string;
  label: string;
  icon: string;
  targetCount: number;
  count: number;
}

export interface HydrationEntryRow {
  id: string;
  userId: string;
  amountMl: number;
  loggedAt: string;
  logDate: string;
  source: string;
  clientRequestId: string;
}

export interface DashboardResponse {
  date: string;
  today: string;
  timezone: string;
  canGoNext: boolean;
  canGoPrev: boolean;
  isEditable: boolean;
  daily: {
    habits: DailyHabitItem[];
    doneCount: number;
    totalCount: number;
  };
  hydration: {
    date: string;
    totalMl: number;
    targetMl: number | null;
    entries: HydrationEntryRow[];
  };
  weekly: {
    weekStart: string;
    weekEnd: string;
    habits: WeeklyHabitItem[];
  };
  sevenDayGrid: {
    dates: string[];
    rows: Array<{
      key: string;
      label: string;
      days: Array<{
        date: string;
        quantity: number;
        requiredQuantity: number;
        done: boolean;
      }>;
    }>;
  };
}

export async function fetchDashboard(date?: string): Promise<DashboardResponse> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";
  const res = await fetch(`/api/dashboard${qs}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<DashboardResponse>(res, "Failed to load dashboard");
}

export interface HomeSummaryResponse {
  dashboard: DashboardResponse;
  mealsSummary: {
    date: string;
    today: string;
    isEditable: boolean;
    mealCount: number;
    dayTotals: MealsDayResponse["dayTotals"];
    proteinTarget: number | null;
    targets: MealsDayResponse["targets"];
    proteinGap: MealsDayResponse["proteinGap"];
  };
  healthSummary: HealthSummaryResponse;
  supplementsSummary: {
    date: string;
    today: string;
    isEditable: boolean;
    activeCount: number;
    todayDoses: SupplementsDashboardResponse["todayDoses"];
  };
  workoutsSummary: {
    date: string;
    today: string;
    isEditable: boolean;
    todayWorkouts: Array<{
      id: string;
      category: WorkoutsDashboardResponse["todayWorkouts"][number]["category"];
      title: string | null;
      durationMinutes: number | null;
      status: WorkoutsDashboardResponse["todayWorkouts"][number]["status"];
    }>;
    weeklySummary: {
      weekStart: string;
      weekEnd: string;
      totalSessions: number;
      strengthSessions: number;
      strengthTarget: number;
    };
  };
  dailyReview: DailyReviewResponse;
  pantryAlerts: Array<{
    id: string;
    name: string;
    unit: string;
    currentStock: number;
    alerts: InventoryItemRecord["alerts"];
  }>;
}

export async function fetchHomeSummary(date?: string): Promise<HomeSummaryResponse> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";
  const res = await fetch(`/api/home-summary${qs}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<HomeSummaryResponse>(res, "Failed to load home summary");
}

export async function logHabit(
  key: string,
  payload: {
    quantity?: number;
    alternativeKey?: string | null;
    date?: string;
    clientRequestId: string;
  }
): Promise<{ log: HabitLogRow; idempotentReplay: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/habits/${encodeURIComponent(key)}/log`, {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ log: HabitLogRow; idempotentReplay: boolean }>(
    res,
    "Could not log habit"
  );
}

export async function deleteHabitLog(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/habits/logs/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "X-CSRF-Token": csrfToken,
    },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not undo habit log");
}

export async function logHydration(payload: {
  amountMl: number;
  date?: string;
  clientRequestId: string;
}): Promise<{ entry: HydrationEntryRow; idempotentReplay: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/hydration", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ entry: HydrationEntryRow; idempotentReplay: boolean }>(
    res,
    "Could not log water"
  );
}

export async function deleteHydration(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/hydration/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "X-CSRF-Token": csrfToken,
    },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not undo water entry");
}

export type FoodCategory =
  | "PROTEIN"
  | "FRUIT"
  | "VEGETABLE"
  | "DAIRY"
  | "PULSE"
  | "GRAIN"
  | "NUTS_SEEDS"
  | "PREPARED_DISH"
  | "SUPPLEMENT"
  | "OTHER";

export type FoodDietType = "VEG" | "EGG" | "NON_VEG";
export type FoodBasis = "G" | "ML";
export type NutritionConfidence = "LABEL" | "DATABASE" | "ESTIMATED_RECIPE";

export interface FoodServingItem {
  id: string;
  label: string;
  amountInBasis: number;
  isDefault: boolean;
}

export interface FoodListItem {
  id: string;
  ownerUserId: string | null;
  name: string;
  aliases: string[];
  category: FoodCategory;
  dietType: FoodDietType;
  basis: FoodBasis;
  requiresCooking: boolean;
  confidence: NutritionConfidence | null;
  defaultServing: FoodServingItem | null;
  per100: { kcal: number | null; protein: number | null };
  perDefaultServing: { kcal: number | null; protein: number | null };
}

export interface FoodDetail extends Omit<FoodListItem, "confidence" | "defaultServing" | "per100" | "perDefaultServing"> {
  notes: string | null;
  servings: FoodServingItem[];
  nutrition: {
    reference: string;
    confidence: NutritionConfidence;
    notes: string | null;
  } | null;
  nutrients: Array<{
    id: string;
    nutrientKey: string;
    amountPer100: number;
    nutrient: {
      key: string;
      name: string;
      unit: string;
      kind: "MACRO" | "MICRO";
    };
  }>;
}

export interface CustomFoodPayload {
  name: string;
  aliases?: string[];
  category: FoodCategory;
  dietType: FoodDietType;
  basis: FoodBasis;
  requiresCooking?: boolean;
  notes?: string | null;
  reference?: string;
  confidence?: NutritionConfidence;
  nutrients: {
    kcal: number;
    protein: number;
    carbs?: number | null;
    fat?: number | null;
    fibre?: number | null;
    calcium?: number | null;
    iron?: number | null;
  };
  servings: Array<{
    label: string;
    amountInBasis: number;
    isDefault?: boolean;
  }>;
}

export async function fetchFoods(params?: {
  q?: string;
  category?: FoodCategory;
  limit?: number;
}): Promise<{ foods: FoodListItem[] }> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set("q", params.q);
  if (params?.category) qs.set("category", params.category);
  if (params?.limit) qs.set("limit", String(params.limit));
  const query = qs.toString();
  const res = await fetch(`/api/foods${query ? `?${query}` : ""}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ foods: FoodListItem[] }>(res, "Failed to search foods");
}

export async function fetchFoodDetail(id: string): Promise<{ food: FoodDetail }> {
  const res = await fetch(`/api/foods/${encodeURIComponent(id)}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ food: FoodDetail }>(res, "Failed to load food details");
}

export async function createCustomFood(
  payload: CustomFoodPayload
): Promise<{ food: FoodDetail }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/foods", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ food: FoodDetail }>(res, "Could not save custom food");
}

export async function updateCustomFood(
  id: string,
  payload: CustomFoodPayload
): Promise<{ food: FoodDetail }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/foods/${encodeURIComponent(id)}`, {
    method: "PUT",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ food: FoodDetail }>(res, "Could not update custom food");
}

export async function deleteCustomFood(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/foods/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "X-CSRF-Token": csrfToken,
    },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete custom food");
}

// ─── Meals & Templates ────────────────────────────────────────────────────────

export type MealType =
  | "BREAKFAST"
  | "LUNCH"
  | "DINNER"
  | "MORNING_SNACK"
  | "EVENING_SNACK"
  | "OTHER";

export type MealSource = "MANUAL" | "TEMPLATE" | "AI_CONFIRMED";

export const SATISFACTION_LABELS: Record<number, string> = {
  1: "Very unsatisfied",
  2: "Somewhat unsatisfied",
  3: "Neutral",
  4: "Satisfied",
  5: "Very satisfied",
};

export const FULLNESS_LABELS: Record<number, string> = {
  1: "Still hungry",
  2: "Slightly hungry",
  3: "Comfortably satisfied",
  4: "Very full",
  5: "Uncomfortably full",
};

export const APPETITE_LABELS: Record<number, string> = {
  1: "No appetite",
  2: "Low appetite",
  3: "Moderate appetite",
  4: "Good appetite",
  5: "Very hungry",
};

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  BREAKFAST: "Breakfast",
  LUNCH: "Lunch",
  DINNER: "Dinner",
  MORNING_SNACK: "Morning snack",
  EVENING_SNACK: "Evening snack",
  OTHER: "Other",
};

export interface MealItemRecord {
  id: string;
  foodId: string;
  foodName: string;
  foodCategory: FoodCategory;
  requiresCooking: boolean;
  quantity: number;
  unit: string;
  amountInBasis: number;
  basisUnit: FoodBasis;
  nutrients: Record<string, number | null>;
  unknownKeys: string[];
}

export interface MealRecord {
  id: string;
  mealType: MealType;
  loggedAt: string;
  logDate: string;
  satisfaction: number | null;
  fullness: number | null;
  appetite: number | null;
  notes: string | null;
  source: MealSource;
  createdAt: string;
  updatedAt: string;
  items: MealItemRecord[];
  mealTotals: {
    totals: Record<string, number | null>;
    missingCounts: Record<string, number>;
    hasApproximations: boolean;
  };
}

export interface HabitCreditSuggestion {
  habitKey: string;
  label: string;
  suggested: boolean;
  alreadyDone: boolean;
}

export interface ProteinGapOption {
  foodName: string;
  category: FoodCategory;
  quantityG: number;
  quantityLabel: string;
  proteinG: number;
}

export interface MealsDayResponse {
  date: string;
  isEditable: boolean;
  meals: MealRecord[];
  dayTotals: {
    totals: Record<string, number | null>;
    missingCounts: Record<string, number>;
    hasApproximations: boolean;
    itemCount: number;
  };
  targets?: {
    kcal: number | null;
    proteinG: number | null;
    fibreG: number | null;
  };
  proteinTarget: number | null;
  proteinGap: { gapG: number; options: ProteinGapOption[] } | null;
}

export interface MealItemPayload {
  foodId: string;
  quantity: number;
  unit: string;
}

export interface CreateMealPayload {
  mealType: MealType;
  loggedAt?: string;
  date?: string;
  satisfaction?: number | null;
  fullness?: number | null;
  appetite?: number | null;
  notes?: string | null;
  source?: MealSource;
  clientRequestId: string;
  items: MealItemPayload[];
  confirmedHabitKeys?: string[];
}

export interface UpdateMealPayload {
  satisfaction?: number | null;
  fullness?: number | null;
  appetite?: number | null;
  notes?: string | null;
  items?: MealItemPayload[];
  confirmedHabitKeys?: string[];
}

export interface MealTemplateRecord {
  id: string;
  name: string;
  mealType: MealType;
  weekdays: number[];
  items: Array<{
    id: string;
    foodId: string;
    quantity: number;
    unit: string;
    food: { name: string; category: FoodCategory; basis: FoodBasis };
  }>;
}

export interface MealDraftResponse {
  draft: {
    mealType: MealType;
    templateId: string;
    templateName: string;
    source: "TEMPLATE";
    items: Array<{
      foodId: string;
      foodName: string;
      foodCategory: FoodCategory;
      requiresCooking: boolean;
      quantity: number;
      unit: string;
      basisUnit: FoodBasis;
    }>;
  };
}

export interface MealsInsightsResponse {
  startDate: string;
  endDate: string;
  proteinTarget: number | null;
  dailyProtein: Array<{
    date: string;
    proteinG: number;
    targetProteinG: number | null;
  }>;
  ratingsByMealType: Array<{
    mealType: MealType;
    avgSatisfaction: number | null;
    avgFullness: number | null;
    mealCount: number;
  }>;
}

export async function fetchMeals(date?: string): Promise<MealsDayResponse> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";
  const res = await fetch(`/api/meals${qs}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<MealsDayResponse>(res, "Failed to load meals");
}

export async function createMeal(
  payload: CreateMealPayload
): Promise<{ meal: MealRecord; habitCredits?: HabitCreditSuggestion[]; idempotentReplay?: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/meals", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{
    meal: MealRecord;
    habitCredits?: HabitCreditSuggestion[];
    idempotentReplay?: boolean;
  }>(res, "Could not log meal");
}

export async function updateMeal(
  id: string,
  payload: UpdateMealPayload
): Promise<{ meal: MealRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/meals/${encodeURIComponent(id)}`, {
    method: "PUT",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ meal: MealRecord }>(res, "Could not update meal");
}

export async function deleteMeal(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/meals/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "X-CSRF-Token": csrfToken,
    },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete meal");
}

export async function fetchMealTemplates(): Promise<{ templates: MealTemplateRecord[] }> {
  const res = await fetch("/api/meal-templates", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ templates: MealTemplateRecord[] }>(res, "Failed to load templates");
}

export async function createMealTemplate(payload: {
  name: string;
  mealType: MealType;
  weekdays?: number[];
  items: MealItemPayload[];
}): Promise<{ template: MealTemplateRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/meal-templates", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ template: MealTemplateRecord }>(res, "Could not save template");
}

export async function deleteMealTemplate(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/meal-templates/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "X-CSRF-Token": csrfToken,
    },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete template");
}

export async function fetchMealDraftFromTemplate(id: string): Promise<MealDraftResponse> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/meals/from-template/${encodeURIComponent(id)}`, {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "X-CSRF-Token": csrfToken,
    },
  });
  return parseJsonOrThrow<MealDraftResponse>(res, "Could not load template draft");
}

export async function fetchMealsInsights(): Promise<MealsInsightsResponse> {
  const res = await fetch("/api/meals/insights", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<MealsInsightsResponse>(res, "Failed to load meal insights");
}

// ─── Health Tracking (Phase 3A) ───────────────────────────────────────────────

export type TimeOfDay = "MORNING" | "MIDDAY" | "AFTERNOON" | "EVENING" | "UNKNOWN";

export const SLEEP_QUALITY_LABELS: Record<number, string> = {
  1: "Very poor",
  2: "Poor",
  3: "Okay",
  4: "Good",
  5: "Restful",
};

export const CHECKIN_ENERGY_LABELS: Record<number, string> = {
  1: "Exhausted",
  2: "Low",
  3: "Moderate",
  4: "Good",
  5: "Energised",
};

export const CHECKIN_APPETITE_LABELS: Record<number, string> = {
  1: "None",
  2: "Low",
  3: "Normal",
  4: "Strong",
  5: "Very hungry",
};

export const CHECKIN_WELLNESS_LABELS: Record<number, string> = {
  1: "Unwell",
  2: "Off",
  3: "Okay",
  4: "Good",
  5: "Great",
};

export const TIME_OF_DAY_LABELS: Record<TimeOfDay, string> = {
  MORNING: "Morning",
  MIDDAY: "Midday",
  AFTERNOON: "Afternoon",
  EVENING: "Evening",
  UNKNOWN: "Not specified",
};

export interface WeightEntryRecord {
  id: string;
  measuredAt: string;
  logDate: string;
  weightKg: number;
  notes: string | null;
  source: string;
}

export interface WeightStatsResponse {
  latestWeightKg: number | null;
  latestDate: string | null;
  earliestWeightKg: number | null;
  currentWeekAvgKg: number | null;
  previousWeekAvgKg: number | null;
  changeFromPreviousWeekKg: number | null;
  changeSinceStartKg: number | null;
  distanceFromTargetKg: number | null;
  weeklyAverages: Array<{ weekStart: string; weekEnd: string; avgKg: number; count: number }>;
  monthlyAverages: Array<{ month: string; avgKg: number; count: number }>;
  bmi: BmiAssessment | null;
}

export interface WeightResponse {
  today: string;
  targetWeightKg: number | null;
  entries: WeightEntryRecord[];
  stats: WeightStatsResponse;
}

export interface BodyMeasurementRecord {
  id: string;
  measuredAt: string;
  logDate: string;
  waistCm: number | null;
  chestCm: number | null;
  armCm: number | null;
  thighCm: number | null;
  notes: string | null;
}

export interface SleepEntryRecord {
  id: string;
  sleepStart: string;
  wakeAt: string;
  logDate: string;
  durationMinutes: number;
  selfQuality: number | null;
  deviceScore: number | null;
  notes: string | null;
  source: string;
}

export interface SleepResponse {
  today: string;
  sleepTargetMinutes: number | null;
  entries: SleepEntryRecord[];
  stats: {
    entryCount: number;
    avgDurationMinutes: number | null;
    avgBedtime: string | null;
    avgWakeTime: string | null;
  };
}

export interface OutdoorEntryRecord {
  id: string;
  logDate: string;
  minutes: number;
  timeOfDay: TimeOfDay;
  notes: string | null;
  source: string;
}

export interface OutdoorResponse {
  today: string;
  weekStart: string;
  weekEnd: string;
  weeklyTotalMinutes: number;
  todayTotalMinutes: number;
  entries: OutdoorEntryRecord[];
}

export interface DailyCheckinRecord {
  id: string;
  logDate: string;
  energy: number;
  appetite: number;
  wellness: number;
  notes: string | null;
}

export interface CheckinResponse {
  date: string;
  today: string;
  isEditable: boolean;
  checkin: DailyCheckinRecord | null;
}

export interface HealthSummaryResponse {
  date: string;
  latestWeightKg: number | null;
  weeklyAvgWeightKg: number | null;
  lastSleepMinutes: number | null;
  outdoorMinutesToday: number | null;
  checkinToday: { energy: number; appetite: number; wellness: number } | null;
}

export interface HealthInsightsResponse {
  weeklyAverageWeight: Array<{ weekStart: string; weekEnd: string; avgKg: number; count: number }>;
  sleepVsEnergy: Array<{ date: string; sleepHours: number; energy: number }>;
}

export async function fetchWeight(from?: string, to?: string): Promise<WeightResponse> {
  const qs = new URLSearchParams();
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  const query = qs.toString();
  const res = await fetch(`/api/weight${query ? `?${query}` : ""}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<WeightResponse>(res, "Failed to load weight entries");
}

export async function createWeight(payload: {
  weightKg: number;
  measuredAt?: string;
  date?: string;
  notes?: string | null;
  source?: MealSource;
  clientRequestId: string;
}): Promise<{ entry: WeightEntryRecord; idempotentReplay: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/weight", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ entry: WeightEntryRecord; idempotentReplay: boolean }>(
    res,
    "Could not log weight"
  );
}

export async function deleteWeight(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/weight/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete weight entry");
}

export async function fetchMeasurements(): Promise<{ entries: BodyMeasurementRecord[] }> {
  const res = await fetch("/api/measurements", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ entries: BodyMeasurementRecord[] }>(
    res,
    "Failed to load measurements"
  );
}

export async function createMeasurement(payload: {
  waistCm?: number | null;
  chestCm?: number | null;
  armCm?: number | null;
  thighCm?: number | null;
  notes?: string | null;
  source?: MealSource;
  clientRequestId: string;
}): Promise<{ entry: BodyMeasurementRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/measurements", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ entry: BodyMeasurementRecord }>(res, "Could not save measurements");
}

export async function deleteMeasurement(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/measurements/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete measurement");
}

export async function fetchSleep(from?: string, to?: string): Promise<SleepResponse> {
  const qs = new URLSearchParams();
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  const query = qs.toString();
  const res = await fetch(`/api/sleep${query ? `?${query}` : ""}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<SleepResponse>(res, "Failed to load sleep entries");
}

export async function createSleep(payload: {
  sleepStart: string;
  wakeAt: string;
  selfQuality?: number | null;
  deviceScore?: number | null;
  notes?: string | null;
  source?: MealSource;
  clientRequestId: string;
}): Promise<{ entry: SleepEntryRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/sleep", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ entry: SleepEntryRecord }>(res, "Could not log sleep");
}

export async function deleteSleep(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/sleep/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete sleep entry");
}

export async function fetchOutdoor(from?: string, to?: string): Promise<OutdoorResponse> {
  const qs = new URLSearchParams();
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  const query = qs.toString();
  const res = await fetch(`/api/outdoor${query ? `?${query}` : ""}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<OutdoorResponse>(res, "Failed to load outdoor entries");
}

export async function createOutdoor(payload: {
  minutes: number;
  timeOfDay: TimeOfDay;
  date?: string;
  notes?: string | null;
  source?: MealSource;
  clientRequestId: string;
}): Promise<{ entry: OutdoorEntryRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/outdoor", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ entry: OutdoorEntryRecord }>(res, "Could not log outdoor time");
}

export async function deleteOutdoor(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/outdoor/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete outdoor entry");
}

export async function fetchCheckin(date?: string): Promise<CheckinResponse> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";
  const res = await fetch(`/api/checkin${qs}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<CheckinResponse>(res, "Failed to load daily check-in");
}

export async function upsertCheckin(payload: {
  date?: string;
  energy: number;
  appetite: number;
  wellness: number;
  notes?: string | null;
}): Promise<{ checkin: DailyCheckinRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/checkin", {
    method: "PUT",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ checkin: DailyCheckinRecord }>(res, "Could not save check-in");
}

export async function fetchHealthSummary(date?: string): Promise<HealthSummaryResponse> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";
  const res = await fetch(`/api/health-data/summary${qs}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<HealthSummaryResponse>(res, "Failed to load health summary");
}

export async function fetchHealthInsights(): Promise<HealthInsightsResponse> {
  const res = await fetch("/api/health-data/insights", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<HealthInsightsResponse>(res, "Failed to load health insights");
}

// ─── Supplements & Workouts (Phase 3B) ────────────────────────────────────────

export type SupplementFormType =
  | "TABLET"
  | "CAPSULE"
  | "POWDER"
  | "LIQUID"
  | "CHEWABLE"
  | "DROPS"
  | "OTHER";

export type SupplementFrequencyType =
  | "DAILY"
  | "WEEKDAYS"
  | "MULTIPLE_DAILY"
  | "CUSTOM"
  | "AS_NEEDED";

export type SupplementIntakeStatusType = "TAKEN" | "SKIPPED";

export const SUPPLEMENT_FORM_LABELS: Record<SupplementFormType, string> = {
  TABLET: "Tablet",
  CAPSULE: "Capsule",
  POWDER: "Powder",
  LIQUID: "Liquid",
  CHEWABLE: "Chewable",
  DROPS: "Drops",
  OTHER: "Other",
};

export const SUPPLEMENT_FREQ_LABELS: Record<SupplementFrequencyType, string> = {
  DAILY: "Daily",
  WEEKDAYS: "Selected weekdays",
  MULTIPLE_DAILY: "Multiple times daily",
  CUSTOM: "Custom days",
  AS_NEEDED: "As needed",
};

export interface SupplementIngredientRecord {
  id: string;
  name: string;
  amount: number;
  unit: string;
  dailyValuePct: number | null;
}

export interface SupplementScheduleRecord {
  id: string;
  supplementId: string;
  supplementName: string;
  doseQuantity: number;
  doseUnit: string;
  frequency: SupplementFrequencyType;
  weekdays: number[];
  scheduledTime: string;
  startDate: string;
  endDate: string | null;
  reminderEnabled: boolean;
  isPaused: boolean;
  notes: string | null;
}

export interface SupplementRecord {
  id: string;
  name: string;
  brand: string | null;
  form: SupplementFormType;
  servingSize: string;
  startDate: string;
  endDate: string | null;
  isActive: boolean;
  notes: string | null;
  ingredients: SupplementIngredientRecord[];
  schedules: SupplementScheduleRecord[];
}

export interface DueDoseStatusRecord {
  scheduleId: string;
  supplementId: string;
  supplementName: string;
  doseQuantity: number;
  doseUnit: string;
  scheduledTime: string;
  reminderEnabled: boolean;
  status: "TAKEN" | "SKIPPED" | "PENDING";
  intakeId: string | null;
}

export interface SupplementIntakeRecord {
  id: string;
  supplementId: string;
  supplementName: string;
  scheduleId: string | null;
  quantity: number;
  unit: string;
  logDate: string;
  takenAt: string;
  status: SupplementIntakeStatusType;
  reason: string | null;
  notes: string | null;
}

export interface SupplementsDashboardResponse {
  date: string;
  today: string;
  isEditable: boolean;
  activeCount: number;
  inactiveCount: number;
  todayDoses: DueDoseStatusRecord[];
  weeklyConsistency: {
    expectedDoses: number;
    takenDoses: number;
    skippedDoses: number;
    completionPct: number | null;
  };
  monthlyConsistency: {
    expectedDoses: number;
    takenDoses: number;
    skippedDoses: number;
    completionPct: number | null;
  };
  ingredientSummary: {
    totals: Array<{
      ingredientName: string;
      unit: string;
      totalAmount: number;
      supplementNames: string[];
    }>;
    overlaps: Array<{
      ingredientName: string;
      supplementNames: string[];
    }>;
  };
  recentIntakes: SupplementIntakeRecord[];
}

export async function fetchSupplements(includeInactive = true): Promise<{ supplements: SupplementRecord[] }> {
  const res = await fetch(`/api/supplements?includeInactive=${includeInactive ? "true" : "false"}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ supplements: SupplementRecord[] }>(res, "Failed to load supplements");
}

export async function fetchSupplementsDashboard(date?: string): Promise<SupplementsDashboardResponse> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";
  const res = await fetch(`/api/supplements/dashboard${qs}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<SupplementsDashboardResponse>(
    res,
    "Failed to load supplements dashboard"
  );
}

export async function createSupplement(payload: {
  name: string;
  brand?: string | null;
  form: SupplementFormType;
  servingSize: string;
  startDate?: string;
  endDate?: string | null;
  isActive?: boolean;
  notes?: string | null;
  ingredients: Array<{
    name: string;
    amount: number;
    unit: string;
    dailyValuePct?: number | null;
  }>;
  schedule?: {
    doseQuantity: number;
    doseUnit: string;
    frequency: SupplementFrequencyType;
    weekdays?: number[];
    scheduledTime?: string;
    reminderEnabled?: boolean;
  };
}): Promise<{ supplement: SupplementRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/supplements", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ supplement: SupplementRecord }>(res, "Could not save supplement");
}

export async function updateSupplement(
  id: string,
  payload: Partial<{
    name: string;
    brand: string | null;
    form: SupplementFormType;
    servingSize: string;
    startDate: string;
    endDate: string | null;
    isActive: boolean;
    notes: string | null;
    ingredients: Array<{
      name: string;
      amount: number;
      unit: string;
      dailyValuePct?: number | null;
    }>;
  }>
): Promise<{ supplement: SupplementRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/supplements/${encodeURIComponent(id)}`, {
    method: "PATCH",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ supplement: SupplementRecord }>(res, "Could not update supplement");
}

export async function deleteSupplement(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/supplements/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete supplement");
}

export async function createSupplementSchedule(payload: {
  supplementId: string;
  doseQuantity: number;
  doseUnit: string;
  frequency: SupplementFrequencyType;
  weekdays?: number[];
  scheduledTime?: string;
  reminderEnabled?: boolean;
  isPaused?: boolean;
  notes?: string | null;
}): Promise<{ schedule: SupplementScheduleRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/supplement-schedules", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ schedule: SupplementScheduleRecord }>(res, "Could not save schedule");
}

export async function updateSupplementSchedule(
  id: string,
  payload: Partial<{
    doseQuantity: number;
    doseUnit: string;
    frequency: SupplementFrequencyType;
    weekdays: number[];
    scheduledTime: string;
    reminderEnabled: boolean;
    isPaused: boolean;
  }>
): Promise<{ schedule: SupplementScheduleRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/supplement-schedules/${encodeURIComponent(id)}`, {
    method: "PATCH",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ schedule: SupplementScheduleRecord }>(res, "Could not update schedule");
}

export async function createSupplementIntake(payload: {
  supplementId: string;
  scheduleId?: string | null;
  quantity: number;
  unit: string;
  date?: string;
  status: SupplementIntakeStatusType;
  reason?: string | null;
  notes?: string | null;
  source?: MealSource;
  clientRequestId: string;
}): Promise<{ intake?: SupplementIntakeRecord; queuedOffline?: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/supplement-intakes", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ intake: SupplementIntakeRecord }>(res, "Could not log supplement intake");
}

export async function deleteSupplementIntake(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/supplement-intakes/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete intake");
}

// ─── Workouts & Exercises ─────────────────────────────────────────────────────

export type WorkoutCategoryType =
  | "STRENGTH"
  | "CARDIO"
  | "WALKING"
  | "RUNNING"
  | "CYCLING"
  | "MOBILITY"
  | "SPORTS"
  | "OTHER";

export type ExerciseMetricType = "REPS" | "DURATION" | "DISTANCE";
export type WorkoutStatusType = "COMPLETED" | "INCOMPLETE" | "CANCELLED";

export const WORKOUT_CATEGORY_LABELS: Record<WorkoutCategoryType, string> = {
  STRENGTH: "Strength training",
  CARDIO: "Cardio",
  WALKING: "Walking",
  RUNNING: "Running",
  CYCLING: "Cycling",
  MOBILITY: "Mobility & stretching",
  SPORTS: "Sports",
  OTHER: "Other",
};

export const WORKOUT_STATUS_LABELS: Record<WorkoutStatusType, string> = {
  COMPLETED: "Completed",
  INCOMPLETE: "Incomplete",
  CANCELLED: "Cancelled",
};

export interface ExerciseRecord {
  id: string;
  ownerUserId: string | null;
  name: string;
  category: WorkoutCategoryType;
  muscleGroup: string | null;
  equipment: string | null;
  description: string | null;
  metricType: ExerciseMetricType;
  isCustom: boolean;
}

export interface WorkoutSetRecord {
  id?: string;
  setNumber: number;
  reps: number | null;
  weightKg: number | null;
  durationSeconds: number | null;
  distanceMeters: number | null;
  isWarmup: boolean;
  notes?: string | null;
}

export interface WorkoutExerciseRecord {
  id: string;
  exerciseId: string;
  sortOrder: number;
  notes: string | null;
  exercise: { name: string; category: WorkoutCategoryType; metricType: ExerciseMetricType };
  sets: WorkoutSetRecord[];
}

export interface WorkoutSessionRecord {
  id: string;
  title: string | null;
  category: WorkoutCategoryType;
  customCategory: string | null;
  logDate: string;
  startedAt: string;
  endedAt: string | null;
  durationMinutes: number | null;
  perceivedEffort: number | null;
  status: WorkoutStatusType;
  notes: string | null;
  exercises: WorkoutExerciseRecord[];
}

export interface WorkoutsDashboardResponse {
  date: string;
  today: string;
  isEditable: boolean;
  todayWorkouts: WorkoutSessionRecord[];
  weeklySummary: {
    weekStart: string;
    weekEnd: string;
    totalSessions: number;
    strengthSessions: number;
    cardioSessions: number;
    walkingSessions: number;
    totalDurationMinutes: number;
    strengthTarget: number;
  };
  recentWorkouts: WorkoutSessionRecord[];
}

export interface WorkoutTemplateRecord {
  id: string;
  name: string;
  category: WorkoutCategoryType;
  notes: string | null;
  exercises: Array<{
    id: string;
    exerciseId: string;
    sortOrder: number;
    defaultSets: number;
    defaultReps: number | null;
    defaultWeightKg: number | null;
    defaultDurationSeconds: number | null;
    defaultDistanceMeters: number | null;
    exercise: { name: string; category: WorkoutCategoryType; metricType: ExerciseMetricType };
  }>;
}

export interface ExerciseProgressionPointRecord {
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

export async function fetchExercises(q?: string): Promise<{ exercises: ExerciseRecord[] }> {
  const qs = q ? `?q=${encodeURIComponent(q)}` : "";
  const res = await fetch(`/api/exercises${qs}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ exercises: ExerciseRecord[] }>(res, "Failed to load exercises");
}

export async function createCustomExercise(payload: {
  name: string;
  category: WorkoutCategoryType;
  muscleGroup?: string | null;
  equipment?: string | null;
  metricType: ExerciseMetricType;
}): Promise<{ exercise: ExerciseRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/exercises", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ exercise: ExerciseRecord }>(res, "Could not create exercise");
}

export async function fetchWorkoutsDashboard(date?: string): Promise<WorkoutsDashboardResponse> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";
  const res = await fetch(`/api/workouts/dashboard${qs}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<WorkoutsDashboardResponse>(res, "Failed to load workouts");
}

export async function createWorkout(payload: {
  title?: string | null;
  category: WorkoutCategoryType;
  customCategory?: string | null;
  date?: string;
  durationMinutes?: number | null;
  perceivedEffort?: number | null;
  status?: WorkoutStatusType;
  notes?: string | null;
  source?: MealSource;
  clientRequestId: string;
  exercises: Array<{
    exerciseId: string;
    notes?: string | null;
    sets: Array<{
      setNumber?: number;
      reps?: number | null;
      weightKg?: number | null;
      durationSeconds?: number | null;
      distanceMeters?: number | null;
      isWarmup?: boolean;
    }>;
  }>;
}): Promise<{ workout: WorkoutSessionRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/workouts", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ workout: WorkoutSessionRecord }>(res, "Could not save workout");
}

export async function updateWorkout(
  id: string,
  payload: Partial<{
    title: string | null;
    category: WorkoutCategoryType;
    durationMinutes: number | null;
    perceivedEffort: number | null;
    status: WorkoutStatusType;
    notes: string | null;
    exercises: Array<{
      exerciseId: string;
      sets: Array<{
        setNumber?: number;
        reps?: number | null;
        weightKg?: number | null;
        durationSeconds?: number | null;
        distanceMeters?: number | null;
        isWarmup?: boolean;
      }>;
    }>;
  }>
): Promise<{ workout: WorkoutSessionRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/workouts/${encodeURIComponent(id)}`, {
    method: "PATCH",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ workout: WorkoutSessionRecord }>(res, "Could not update workout");
}

export async function deleteWorkout(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/workouts/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete workout");
}

export async function updateStrengthTarget(targetCount: number): Promise<{ targetCount: number }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/workouts/strength-target", {
    method: "PATCH",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify({ targetCount }),
  });
  return parseJsonOrThrow<{ targetCount: number }>(res, "Could not update strength target");
}

export async function fetchWorkoutTemplates(): Promise<{ templates: WorkoutTemplateRecord[] }> {
  const res = await fetch("/api/workout-templates", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ templates: WorkoutTemplateRecord[] }>(
    res,
    "Failed to load workout templates"
  );
}

export async function createWorkoutTemplate(payload: {
  name: string;
  category: WorkoutCategoryType;
  notes?: string | null;
  exercises: Array<{
    exerciseId: string;
    defaultSets: number;
    defaultReps?: number | null;
    defaultWeightKg?: number | null;
    defaultDurationSeconds?: number | null;
    defaultDistanceMeters?: number | null;
  }>;
}): Promise<{ template: WorkoutTemplateRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/workout-templates", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ template: WorkoutTemplateRecord }>(res, "Could not save workout template");
}

export async function deleteWorkoutTemplate(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/workout-templates/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete workout template");
}

export async function fetchExerciseProgression(
  exerciseId: string
): Promise<{ exerciseId: string; points: ExerciseProgressionPointRecord[] }> {
  const res = await fetch(`/api/workouts/progression/${encodeURIComponent(exerciseId)}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ exerciseId: string; points: ExerciseProgressionPointRecord[] }>(
    res,
    "Failed to load exercise progression"
  );
}

// ─── Notifications, Reminders & Daily Review (Phase 4) ────────────────────────

export type ReminderType =
  | "DAILY_LOG_REVIEW"
  | "BREAKFAST_LOG"
  | "LUNCH_LOG"
  | "DINNER_LOG"
  | "WATER_INTAKE"
  | "SUPPLEMENT"
  | "WORKOUT"
  | "WEIGHT_RECORDING"
  | "SLEEP_LOG"
  | "CUSTOM";

export type ReminderFrequency = "DAILY" | "WEEKDAYS" | "WEEKENDS" | "CUSTOM";

export type DeliveryStatus =
  | "SENT"
  | "SKIPPED_REVIEWED"
  | "SKIPPED_QUIET_HOURS"
  | "SKIPPED_DISABLED"
  | "SKIPPED_NO_SUBSCRIPTION"
  | "FAILED_RETRYABLE"
  | "FAILED_PERMANENT";

export const REMINDER_FREQUENCY_LABELS: Record<ReminderFrequency, string> = {
  DAILY: "Daily",
  WEEKDAYS: "Weekdays",
  WEEKENDS: "Weekends",
  CUSTOM: "Custom days",
};

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  SENT: "Sent",
  SKIPPED_REVIEWED: "Skipped - already reviewed",
  SKIPPED_QUIET_HOURS: "Skipped - quiet hours",
  SKIPPED_DISABLED: "Skipped - disabled",
  SKIPPED_NO_SUBSCRIPTION: "Skipped - no device subscribed",
  FAILED_RETRYABLE: "Delivery failed (temporary)",
  FAILED_PERMANENT: "Device subscription expired",
};

export interface NotificationPreferenceRecord {
  id: string;
  pushEnabled: boolean;
  dailyReviewEnabled: boolean;
  dailyReviewTime: string;
  timezone: string;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
}

export interface PushSubscriptionRecord {
  id: string;
  deviceLabel: string | null;
  userAgent: string | null;
  isActive: boolean;
  lastSuccessAt: string | null;
  createdAt: string;
}

export interface ReminderScheduleRecord {
  id: string;
  type: ReminderType;
  title: string;
  message: string;
  targetRoute: string;
  scheduledTime: string;
  frequency: ReminderFrequency;
  weekdays: number[];
  timezone: string;
  enabled: boolean;
  isCustom: boolean;
}

export interface NotificationHistoryRecord {
  id: string;
  logDate: string;
  reminderTitle: string;
  status: DeliveryStatus;
  dispatchedAt: string;
}

export interface DailyReviewResponse {
  date: string;
  today: string;
  completed: boolean;
  completedAt: string | null;
}

export async function fetchNotificationPublicKey(): Promise<{
  configured: boolean;
  publicKey: string | null;
}> {
  const res = await fetch("/api/notifications/public-key", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ configured: boolean; publicKey: string | null }>(
    res,
    "Failed to check notification configuration"
  );
}

export async function fetchNotificationPreferences(): Promise<{
  preference: NotificationPreferenceRecord;
}> {
  const res = await fetch("/api/notifications/preferences", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ preference: NotificationPreferenceRecord }>(
    res,
    "Failed to load notification preferences"
  );
}

export async function updateNotificationPreferences(
  payload: Partial<{
    pushEnabled: boolean;
    dailyReviewEnabled: boolean;
    dailyReviewTime: string;
    timezone: string;
    quietHoursStart: string | null;
    quietHoursEnd: string | null;
  }>
): Promise<{ preference: NotificationPreferenceRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/notifications/preferences", {
    method: "PUT",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ preference: NotificationPreferenceRecord }>(
    res,
    "Could not update notification preferences"
  );
}

export async function fetchPushSubscriptions(): Promise<{
  subscriptions: PushSubscriptionRecord[];
}> {
  const res = await fetch("/api/notifications/subscriptions", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ subscriptions: PushSubscriptionRecord[] }>(
    res,
    "Failed to load subscribed devices"
  );
}

export async function createPushSubscription(payload: {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  deviceLabel?: string | null;
  userAgent?: string | null;
}): Promise<{ subscription: PushSubscriptionRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/notifications/subscriptions", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ subscription: PushSubscriptionRecord }>(
    res,
    "Could not save device subscription"
  );
}

export async function deletePushSubscription(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/notifications/subscriptions/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not remove device");
}

export async function fetchReminders(): Promise<{ reminders: ReminderScheduleRecord[] }> {
  const res = await fetch("/api/reminders", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ reminders: ReminderScheduleRecord[] }>(
    res,
    "Failed to load reminders"
  );
}

export async function createReminder(payload: {
  type?: ReminderType;
  title: string;
  message: string;
  targetRoute?: string;
  scheduledTime: string;
  frequency: ReminderFrequency;
  weekdays?: number[];
  enabled?: boolean;
}): Promise<{ reminder: ReminderScheduleRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/reminders", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ reminder: ReminderScheduleRecord }>(res, "Could not create reminder");
}

export async function updateReminder(
  id: string,
  payload: Partial<{
    title: string;
    message: string;
    scheduledTime: string;
    frequency: ReminderFrequency;
    weekdays: number[];
    enabled: boolean;
  }>
): Promise<{ reminder: ReminderScheduleRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/reminders/${encodeURIComponent(id)}`, {
    method: "PATCH",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ reminder: ReminderScheduleRecord }>(res, "Could not update reminder");
}

export async function deleteReminder(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/reminders/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete reminder");
}

export async function fetchNotificationHistory(): Promise<{
  history: NotificationHistoryRecord[];
}> {
  const res = await fetch("/api/notifications/history", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ history: NotificationHistoryRecord[] }>(
    res,
    "Failed to load notification history"
  );
}

export async function sendTestNotification(): Promise<{ sent: number; failed: number }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/notifications/test", {
    method: "POST",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ sent: number; failed: number }>(
    res,
    "Could not send test notification"
  );
}

export async function fetchDailyReview(date?: string): Promise<DailyReviewResponse> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";
  const res = await fetch(`/api/daily-review${qs}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<DailyReviewResponse>(res, "Failed to load daily review status");
}

export async function setDailyReview(
  completed: boolean,
  date?: string
): Promise<{ date: string; completed: boolean; completedAt: string | null }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/daily-review", {
    method: "PUT",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify({ completed, date }),
  });
  return parseJsonOrThrow<{ date: string; completed: boolean; completedAt: string | null }>(
    res,
    "Could not update daily review status"
  );
}

// ─── Inventory, Grocery List & Food Expenses (Phase 5) ────────────────────────

export type InventoryLedgerEntryType =
  | "PURCHASE"
  | "CONSUMPTION"
  | "ADJUSTMENT"
  | "EXPIRED_WASTE";

export type GroceryStatus = "PENDING" | "PURCHASED" | "DISMISSED";

export type ExpenseCategory =
  | "GROCERIES"
  | "PG_MESS"
  | "EATING_OUT"
  | "SUPPLEMENTS"
  | "PROTEIN_STAPLES"
  | "FRUITS_VEG"
  | "DAIRY"
  | "OTHER";

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  GROCERIES: "Groceries",
  PG_MESS: "PG / Mess",
  EATING_OUT: "Eating out",
  SUPPLEMENTS: "Supplements",
  PROTEIN_STAPLES: "Protein staples",
  FRUITS_VEG: "Fruits & veg",
  DAIRY: "Dairy",
  OTHER: "Other",
};

export const LEDGER_TYPE_LABELS: Record<InventoryLedgerEntryType, string> = {
  PURCHASE: "Purchase",
  CONSUMPTION: "Consumption",
  ADJUSTMENT: "Adjustment",
  EXPIRED_WASTE: "Expired / waste",
};

export interface InventoryItemRecord {
  id: string;
  foodId: string | null;
  foodName: string | null;
  name: string;
  category: FoodCategory;
  unit: string;
  lowStockThreshold: number | null;
  autoDeductOnMeal: boolean;
  isActive: boolean;
  notes: string | null;
  currentStock: number;
  rawBalance: number;
  alerts: {
    lowStock: boolean;
    expiringSoon: boolean;
    expired: boolean;
    nearestExpiryDate: string | null;
  };
  depletionEstimate: {
    avgDailyConsumption: number;
    estimatedDaysLeft: number;
    estimatedRunOutDate: string;
    isEstimate: true;
  } | null;
}

export interface InventoryLedgerRecord {
  id: string;
  entryType: InventoryLedgerEntryType;
  quantityDelta: number;
  unit: string;
  logDate: string;
  expiryDate: string | null;
  source: string;
  notes: string | null;
  occurredAt: string;
}

export interface GroceryListItemRecord {
  id: string;
  inventoryItemId: string | null;
  foodId: string | null;
  name: string;
  category: FoodCategory;
  quantity: number;
  unit: string;
  estimatedCostInr: number | null;
  status: GroceryStatus;
  notes: string | null;
}

export interface ExpenseEntryRecord {
  id: string;
  logDate: string;
  purchasedAt: string;
  amountInr: number;
  category: ExpenseCategory;
  itemName: string;
  vendor: string | null;
  notes: string | null;
}

export interface ExpensesMonthResponse {
  month: string;
  today: string;
  summary: {
    totalSpentInr: number;
    monthlyBudgetInr: number | null;
    remainingInr: number | null;
    budgetUsedPct: number | null;
    byCategory: Array<{ category: ExpenseCategory; amountInr: number; pctOfTotal: number }>;
  };
  entries: ExpenseEntryRecord[];
}

export async function fetchInventory(): Promise<{ today: string; items: InventoryItemRecord[] }> {
  const res = await fetch("/api/inventory", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ today: string; items: InventoryItemRecord[] }>(
    res,
    "Failed to load inventory"
  );
}

export async function createInventoryItem(payload: {
  foodId?: string | null;
  name: string;
  category: FoodCategory;
  unit: string;
  lowStockThreshold?: number | null;
  autoDeductOnMeal?: boolean;
  initialQuantity?: number;
  initialExpiryDate?: string | null;
  clientRequestId?: string;
}): Promise<{ item: InventoryItemRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/inventory", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ item: InventoryItemRecord }>(res, "Could not add inventory item");
}

export async function updateInventoryItem(
  id: string,
  payload: {
    name?: string;
    category?: FoodCategory;
    unit?: string;
    foodId?: string | null;
    lowStockThreshold?: number | null;
    autoDeductOnMeal?: boolean;
    notes?: string | null;
  }
): Promise<{ item: InventoryItemRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/inventory/${encodeURIComponent(id)}`, {
    method: "PUT",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ item: InventoryItemRecord }>(res, "Could not update inventory item");
}

export async function deleteInventoryItem(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/inventory/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete inventory item");
}

export async function fetchInventoryLedger(
  id: string
): Promise<{ entries: InventoryLedgerRecord[] }> {
  const res = await fetch(`/api/inventory/${encodeURIComponent(id)}/ledger`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ entries: InventoryLedgerRecord[] }>(res, "Failed to load ledger");
}

export async function createInventoryLedgerEntry(
  id: string,
  payload: {
    entryType: InventoryLedgerEntryType;
    quantity: number;
    date?: string;
    expiryDate?: string | null;
    notes?: string | null;
    clientRequestId: string;
  }
): Promise<{ entry: InventoryLedgerRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/inventory/${encodeURIComponent(id)}/ledger`, {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ entry: InventoryLedgerRecord }>(res, "Could not record stock change");
}

export async function fetchGroceryList(): Promise<{ items: GroceryListItemRecord[] }> {
  const res = await fetch("/api/grocery-list", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ items: GroceryListItemRecord[] }>(res, "Failed to load grocery list");
}

export async function createGroceryItem(payload: {
  name: string;
  category: FoodCategory;
  quantity: number;
  unit: string;
  estimatedCostInr?: number | null;
  clientRequestId: string;
}): Promise<{ item: GroceryListItemRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/grocery-list", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ item: GroceryListItemRecord }>(res, "Could not add grocery item");
}

export async function addLowStockToGroceryList(): Promise<{ addedCount: number }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/grocery-list/from-alerts", {
    method: "POST",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ addedCount: number }>(res, "Could not add low-stock items");
}

export async function purchaseGroceryItem(
  id: string,
  payload: {
    actualQuantity?: number;
    expiryDate?: string | null;
    amountInr?: number | null;
    expenseCategory?: ExpenseCategory;
    vendor?: string | null;
    clientRequestId: string;
  }
): Promise<{ item: GroceryListItemRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/grocery-list/${encodeURIComponent(id)}/purchase`, {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ item: GroceryListItemRecord }>(res, "Could not mark purchased");
}

export async function updateGroceryItem(
  id: string,
  payload: {
    name?: string;
    category?: FoodCategory;
    quantity?: number;
    unit?: string;
    estimatedCostInr?: number | null;
    status?: GroceryStatus;
    notes?: string | null;
  }
): Promise<{ item: GroceryListItemRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/grocery-list/${encodeURIComponent(id)}`, {
    method: "PUT",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ item: GroceryListItemRecord }>(res, "Could not update grocery item");
}

export async function deleteGroceryItem(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/grocery-list/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete grocery item");
}

export async function fetchExpenses(month?: string): Promise<ExpensesMonthResponse> {
  const qs = month ? `?month=${encodeURIComponent(month)}` : "";
  const res = await fetch(`/api/expenses${qs}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<ExpensesMonthResponse>(res, "Failed to load expenses");
}

export async function createExpense(payload: {
  date?: string;
  amountInr: number;
  category: ExpenseCategory;
  itemName: string;
  vendor?: string | null;
  notes?: string | null;
  source?: MealSource;
  clientRequestId: string;
}): Promise<{ entry: ExpenseEntryRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/expenses", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ entry: ExpenseEntryRecord }>(res, "Could not log expense");
}

export async function updateExpense(
  id: string,
  payload: {
    date?: string;
    amountInr?: number;
    category?: ExpenseCategory;
    itemName?: string;
    vendor?: string | null;
    notes?: string | null;
  }
): Promise<{ entry: ExpenseEntryRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/expenses/${encodeURIComponent(id)}`, {
    method: "PUT",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ entry: ExpenseEntryRecord }>(res, "Could not update expense");
}

export async function deleteExpense(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/expenses/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete expense");
}

// ─── Phase 6: Weekly & Monthly Analytics ──────────────────────────────────────

export type AnalyticsPeriodMode = "weekly" | "monthly";

export interface PeriodBounds {
  period: AnalyticsPeriodMode;
  startDate: string;
  endDate: string;
  prevStartDate: string;
  prevEndDate: string;
  totalDays: number;
  label: string;
  prevLabel: string;
}

export interface PeriodAnalyticsSummary {
  period: AnalyticsPeriodMode;
  startDate: string;
  endDate: string;
  totalDays: number;
  dataQuality: {
    activeDays: number;
    minDaysRequired: number;
    hasEnoughData: boolean;
  };
  habitsAndHydration: {
    dailyHabits: Array<{
      key: string;
      label: string;
      daysCompleted: number;
      totalDays: number;
      consistencyPct: number;
    }>;
    weeklyHabits: Array<{
      key: string;
      label: string;
      daysCompleted: number;
      targetCount: number | null;
      periodTargetCount: number | null;
      targetAttainmentPct: number | null;
    }>;
    avgDailyWaterMl: number | null;
    waterTargetMl: number | null;
    daysWaterTargetMet: number;
    daysWithWaterLogged: number;
  };
  nutritionAndMeals: {
    isEstimate: true;
    daysWithMeals: number;
    totalMeals: number;
    avgDailyProteinG: number | null;
    avgDailyFibreG: number | null;
    avgDailyKcal: number | null;
    proteinTargetG: number | null;
    fibreTargetG: number | null;
    kcalTarget: number | null;
    missingDataItemCount: number;
    avgSatisfaction: number | null;
    avgFullness: number | null;
    satisfactionCount: number;
    fullnessCount: number;
  };
  health: {
    weight: {
      entryCount: number;
      avgKg: number | null;
      targetKg: number | null;
      distanceFromTargetKg: number | null;
    };
    sleep: {
      entryCount: number;
      avgDurationMinutes: number | null;
      targetMinutes: number | null;
      avgBedtime: string | null;
      avgWakeTime: string | null;
    };
    outdoor: {
      entryCount: number;
      totalMinutes: number;
      avgDailyMinutes: number | null;
    };
    checkins: {
      entryCount: number;
      avgEnergy: number | null;
      avgAppetite: number | null;
      avgWellness: number | null;
    };
    activity?: {
      daysLogged: number;
      avgSteps: number | null;
      avgDistanceMeters: number | null;
      avgRestingHrBpm: number | null;
    };
  };
  supplementsAndWorkouts: {
    supplements: {
      takenCount: number;
      skippedCount: number;
      adherencePct: number | null;
    };
    workouts: {
      totalSessions: number;
      totalMinutes: number;
      byCategory: Array<{ category: string; count: number; totalMinutes: number }>;
      strengthSessions: number;
      strengthTarget: number | null;
    };
  };
  expensesAndInventory: {
    totalSpentInr: number;
    monthlyBudgetInr: number | null;
    remainingInr: number | null;
    budgetUsedPct: number | null;
    byCategory: Array<{
      category: ExpenseCategory;
      amountInr: number;
      pctOfTotal: number;
    }>;
    wasteEntryCount: number;
    wasteTotalQty: number;
  };
  dailySeries: Array<{
    date: string;
    proteinG: number | null;
    kcal: number | null;
    waterMl: number;
    weightKg: number | null;
    habitsCompleted: number;
    sleepMinutes: number | null;
    spentInr: number;
  }>;
}

export interface AnalyticsComparisonDeltas {
  waterAvgDeltaMl: number | null;
  proteinAvgDeltaG: number | null;
  kcalAvgDelta: number | null;
  weightAvgDeltaKg: number | null;
  sleepAvgDeltaMinutes: number | null;
  workoutSessionsDelta: number;
  spentDeltaInr: number;
}

export interface WeeklyAnalyticsResponse {
  bounds: PeriodBounds;
  currentWeekStart: string;
  current: PeriodAnalyticsSummary;
  previous: PeriodAnalyticsSummary;
  comparison: AnalyticsComparisonDeltas;
}

export interface MonthlyAnalyticsResponse {
  bounds: PeriodBounds;
  currentMonth: string;
  current: PeriodAnalyticsSummary;
  previous: PeriodAnalyticsSummary;
  comparison: AnalyticsComparisonDeltas;
}

export async function fetchWeeklyAnalytics(
  weekStart?: string
): Promise<WeeklyAnalyticsResponse> {
  const qs = weekStart ? `?weekStart=${encodeURIComponent(weekStart)}` : "";
  const res = await fetch(`/api/analytics/weekly${qs}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<WeeklyAnalyticsResponse>(res, "Failed to load weekly report");
}

export async function fetchMonthlyAnalytics(
  month?: string
): Promise<MonthlyAnalyticsResponse> {
  const qs = month ? `?month=${encodeURIComponent(month)}` : "";
  const res = await fetch(`/api/analytics/monthly${qs}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<MonthlyAnalyticsResponse>(res, "Failed to load monthly report");
}

export async function fetchAnalyticsExport(
  period: AnalyticsPeriodMode,
  date: string
): Promise<Record<string, unknown>> {
  const res = await fetch(
    `/api/analytics/export?period=${encodeURIComponent(period)}&date=${encodeURIComponent(date)}`,
    {
      credentials: "include",
      headers: { Accept: "application/json" },
    }
  );
  return parseJsonOrThrow<Record<string, unknown>>(res, "Failed to export report");
}

// ─── Phase 7: AI Food Assistant ──────────────────────────────────────────────

export interface AiStatusResponse {
  configured: boolean;
  dailyLimit: number;
  usedToday: number;
  remainingToday: number;
  activeTextModel?: string | null;
  activeVisionModel?: string | null;
}

export interface AiMatchedItem {
  detectedName: string;
  quantity: number;
  unit: string;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  estimatedKcal: number | null;
  estimatedProteinG: number | null;
  notes: string | null;
  matchedFoodId: string | null;
  matchedFoodName: string | null;
  suggestedUnit: string;
  matchStatus: "MATCHED" | "UNMATCHED";
  isEstimate: true;
}

export interface AiEstimateResponse {
  isEstimate: true;
  source: "AI_CONFIRMED";
  provider: string;
  model: string;
  notes: string | null;
  items: AiMatchedItem[];
  quota: {
    allowed: boolean;
    used: number;
    remaining: number;
    limit: number;
  };
}

export async function fetchAiStatus(): Promise<AiStatusResponse> {
  const res = await fetch("/api/ai/status", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<AiStatusResponse>(res, "Failed to check AI assistant status");
}

export async function estimateFoodFromText(payload: {
  text: string;
  mealType?: MealType;
}): Promise<AiEstimateResponse> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/ai/estimate-text", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<AiEstimateResponse>(res, "Could not estimate meal from text");
}

export async function estimateFoodFromPhoto(payload: {
  imageBase64: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  notes?: string;
}): Promise<AiEstimateResponse> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/ai/estimate-photo", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<AiEstimateResponse>(res, "Could not estimate meal from photo");
}

// ─── Phase 8: Wearables & Daily Activity ──────────────────────────────────────

export type WearableProviderType =
  | "HEALTH_CONNECT"
  | "NOISEFIT_EXPORT"
  | "GENERIC_JSON"
  | "GENERIC_CSV";

export interface DailyActivitySummaryRecord {
  id: string;
  logDate: string;
  steps: number | null;
  distanceMeters: number | null;
  activeCaloriesKcal: number | null;
  restingHeartRateBpm: number | null;
  avgHeartRateBpm: number | null;
  spo2Pct: number | null;
  source: "MANUAL" | "WEARABLE" | string;
  deviceName: string | null;
  notes: string | null;
}

export interface WearableImportBatchRecord {
  id: string;
  provider: WearableProviderType;
  importedAt: string;
  recordsReceived: number;
  recordsCreated: number;
  recordsSkippedDuplicate: number;
  recordsSkippedManualConflict: number;
}

export interface WearableImportPreviewResponse {
  provider: WearableProviderType;
  deviceName: string | null;
  counts: {
    received: number;
    toCreate: number;
    duplicates: number;
    manualConflicts: number;
  };
  breakdown: {
    activity: number;
    sleep: number;
    weight: number;
    workouts: number;
  };
  conflictDetails: Array<{ type: string; logDate: string; reason: string }>;
}

export async function fetchActivitySummaries(): Promise<{
  entries: DailyActivitySummaryRecord[];
}> {
  const res = await fetch("/api/activity", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ entries: DailyActivitySummaryRecord[] }>(
    res,
    "Failed to load activity summaries"
  );
}

export async function createManualActivity(payload: {
  date?: string;
  steps?: number | null;
  distanceMeters?: number | null;
  activeCaloriesKcal?: number | null;
  restingHeartRateBpm?: number | null;
  spo2Pct?: number | null;
  notes?: string | null;
  clientRequestId: string;
}): Promise<{ entry: DailyActivitySummaryRecord }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/activity", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{ entry: DailyActivitySummaryRecord }>(
    res,
    "Could not save activity entry"
  );
}

export async function deleteActivity(id: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch(`/api/activity/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "include",
    headers: { Accept: "application/json", "X-CSRF-Token": csrfToken },
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete activity entry");
}

export async function previewWearableImport(payload: {
  format: "json" | "csv";
  provider?: WearableProviderType;
  deviceName?: string | null;
  payload?: unknown;
  csvText?: string;
}): Promise<WearableImportPreviewResponse> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/wearables/import/preview", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<WearableImportPreviewResponse>(
    res,
    "Could not preview wearable import"
  );
}

export async function confirmWearableImport(payload: {
  format: "json" | "csv";
  provider?: WearableProviderType;
  deviceName?: string | null;
  payload?: unknown;
  csvText?: string;
}): Promise<{
  batch: WearableImportBatchRecord;
  counts: WearableImportPreviewResponse["counts"];
}> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/wearables/import/confirm", {
    method: "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<{
    batch: WearableImportBatchRecord;
    counts: WearableImportPreviewResponse["counts"];
  }>(res, "Could not confirm wearable import");
}

export async function fetchWearableHistory(): Promise<{
  batches: WearableImportBatchRecord[];
}> {
  const res = await fetch("/api/wearables/history", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<{ batches: WearableImportBatchRecord[] }>(
    res,
    "Failed to load wearable import history"
  );
}

// ─── Phase 9: Account Export & Deletion ───────────────────────────────────────

export async function exportAccountData(): Promise<Record<string, unknown>> {
  const res = await fetch("/api/account/export", {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  return parseJsonOrThrow<Record<string, unknown>>(res, "Could not export your data");
}

export async function deleteAccount(confirmText: string): Promise<{ ok: boolean }> {
  const csrfToken = getCookie("dinachari_csrf") ?? "";
  const res = await fetch("/api/account", {
    method: "DELETE",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    },
    body: JSON.stringify({ confirmText }),
  });
  return parseJsonOrThrow<{ ok: boolean }>(res, "Could not delete account");
}
