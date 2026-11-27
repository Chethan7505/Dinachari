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
  | "WEIGHT_KG";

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
  1: "Not satisfied",
  2: "Slightly satisfied",
  3: "Moderately satisfied",
  4: "Very satisfied",
  5: "Completely satisfied",
};

export const FULLNESS_LABELS: Record<number, string> = {
  1: "Still hungry",
  2: "A little full",
  3: "Comfortably full",
  4: "Very full",
  5: "Overfull",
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
