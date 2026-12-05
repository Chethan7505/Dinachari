import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { SEED_FOODS, SEED_NUTRIENTS } from "../../prisma/seedFoodsData.js";
import { inferFoodPrepType } from "../domain/messMenu.js";
import { DEFAULT_EXERCISES } from "../domain/workouts.js";

type Row = Record<string, unknown>;

interface RelationDef {
  target: string;
  localField: string;
  foreignField: string;
  many: boolean;
}

const RELATIONS: Record<string, Record<string, RelationDef>> = {
  user: {
    profile: { target: "userProfile", localField: "id", foreignField: "userId", many: false },
    sessions: { target: "session", localField: "id", foreignField: "userId", many: true },
  },
  userProfile: {
    user: { target: "user", localField: "userId", foreignField: "id", many: false },
  },
  session: {
    user: { target: "user", localField: "userId", foreignField: "id", many: false },
  },
  food: {
    nutrients: { target: "foodNutrientValue", localField: "id", foreignField: "foodId", many: true },
    nutrition: { target: "foodNutrition", localField: "id", foreignField: "foodId", many: false },
    servings: { target: "foodServing", localField: "id", foreignField: "foodId", many: true },
  },
  foodNutrientValue: {
    food: { target: "food", localField: "foodId", foreignField: "id", many: false },
    nutrient: { target: "nutrient", localField: "nutrientKey", foreignField: "key", many: false },
  },
  foodNutrition: {
    food: { target: "food", localField: "foodId", foreignField: "id", many: false },
  },
  foodServing: {
    food: { target: "food", localField: "foodId", foreignField: "id", many: false },
  },
  meal: {
    items: { target: "mealItem", localField: "id", foreignField: "mealId", many: true },
    habitLogs: { target: "habitLog", localField: "id", foreignField: "mealId", many: true },
  },
  mealItem: {
    meal: { target: "meal", localField: "mealId", foreignField: "id", many: false },
    food: { target: "food", localField: "foodId", foreignField: "id", many: false },
    ledgerEntries: {
      target: "inventoryLedgerEntry",
      localField: "id",
      foreignField: "mealItemId",
      many: true,
    },
  },
  mealTemplate: {
    items: { target: "mealTemplateItem", localField: "id", foreignField: "templateId", many: true },
  },
  mealTemplateItem: {
    template: { target: "mealTemplate", localField: "templateId", foreignField: "id", many: false },
    food: { target: "food", localField: "foodId", foreignField: "id", many: false },
  },
  supplement: {
    ingredients: {
      target: "supplementIngredient",
      localField: "id",
      foreignField: "supplementId",
      many: true,
    },
    schedules: {
      target: "supplementSchedule",
      localField: "id",
      foreignField: "supplementId",
      many: true,
    },
    intakes: {
      target: "supplementIntake",
      localField: "id",
      foreignField: "supplementId",
      many: true,
    },
  },
  supplementIngredient: {
    supplement: { target: "supplement", localField: "supplementId", foreignField: "id", many: false },
  },
  supplementSchedule: {
    supplement: { target: "supplement", localField: "supplementId", foreignField: "id", many: false },
    intakes: { target: "supplementIntake", localField: "id", foreignField: "scheduleId", many: true },
  },
  supplementIntake: {
    supplement: { target: "supplement", localField: "supplementId", foreignField: "id", many: false },
    schedule: { target: "supplementSchedule", localField: "scheduleId", foreignField: "id", many: false },
  },
  workoutSession: {
    exercises: { target: "workoutExercise", localField: "id", foreignField: "sessionId", many: true },
  },
  workoutExercise: {
    session: { target: "workoutSession", localField: "sessionId", foreignField: "id", many: false },
    exercise: { target: "exercise", localField: "exerciseId", foreignField: "id", many: false },
    sets: { target: "workoutSet", localField: "id", foreignField: "workoutExerciseId", many: true },
  },
  workoutSet: {
    workoutExercise: {
      target: "workoutExercise",
      localField: "workoutExerciseId",
      foreignField: "id",
      many: false,
    },
  },
  workoutTemplate: {
    exercises: {
      target: "workoutTemplateExercise",
      localField: "id",
      foreignField: "templateId",
      many: true,
    },
  },
  workoutTemplateExercise: {
    template: { target: "workoutTemplate", localField: "templateId", foreignField: "id", many: false },
    exercise: { target: "exercise", localField: "exerciseId", foreignField: "id", many: false },
  },
  notificationDelivery: {
    reminder: { target: "reminderSchedule", localField: "reminderId", foreignField: "id", many: false },
    subscription: {
      target: "pushSubscription",
      localField: "subscriptionId",
      foreignField: "id",
      many: false,
    },
  },
  inventoryItem: {
    food: { target: "food", localField: "foodId", foreignField: "id", many: false },
    ledgerEntries: {
      target: "inventoryLedgerEntry",
      localField: "id",
      foreignField: "inventoryItemId",
      many: true,
    },
    groceryItems: {
      target: "groceryListItem",
      localField: "id",
      foreignField: "inventoryItemId",
      many: true,
    },
  },
  inventoryLedgerEntry: {
    inventoryItem: {
      target: "inventoryItem",
      localField: "inventoryItemId",
      foreignField: "id",
      many: false,
    },
    mealItem: { target: "mealItem", localField: "mealItemId", foreignField: "id", many: false },
    expense: { target: "expenseEntry", localField: "expenseId", foreignField: "id", many: false },
  },
  groceryListItem: {
    inventoryItem: {
      target: "inventoryItem",
      localField: "inventoryItemId",
      foreignField: "id",
      many: false,
    },
    food: { target: "food", localField: "foodId", foreignField: "id", many: false },
  },
  expenseEntry: {
    ledgerEntries: {
      target: "inventoryLedgerEntry",
      localField: "id",
      foreignField: "expenseId",
      many: true,
    },
  },
  userFavoriteFood: {
    food: { target: "food", localField: "foodId", foreignField: "id", many: false },
  },
  messMenu: {
    slots: { target: "messMenuSlot", localField: "id", foreignField: "menuId", many: true },
  },
  messMenuSlot: {
    menu: { target: "messMenu", localField: "menuId", foreignField: "id", many: false },
    items: { target: "messMenuSlotItem", localField: "id", foreignField: "slotId", many: true },
  },
  messMenuSlotItem: {
    slot: { target: "messMenuSlot", localField: "slotId", foreignField: "id", many: false },
    food: { target: "food", localField: "foodId", foreignField: "id", many: false },
  },
  wearableSyncToken: {
    user: { target: "user", localField: "userId", foreignField: "id", many: false },
  },
  recipe: {
    linkedFood: { target: "food", localField: "linkedFoodId", foreignField: "id", many: false },
    ingredients: { target: "recipeIngredient", localField: "id", foreignField: "recipeId", many: true },
  },
  recipeIngredient: {
    recipe: { target: "recipe", localField: "recipeId", foreignField: "id", many: false },
    food: { target: "food", localField: "foodId", foreignField: "id", many: false },
  },
  milestone: {
    exercise: { target: "exercise", localField: "exerciseId", foreignField: "id", many: false },
  },
  mealPlanEntry: {
    food: { target: "food", localField: "foodId", foreignField: "id", many: false },
    recipe: { target: "recipe", localField: "recipeId", foreignField: "id", many: false },
  },
};

const MODEL_DEFAULTS: Record<string, () => Row> = {
  userProfile: () => ({
    dateOfBirth: null,
    timezone: "Asia/Kolkata",
    country: "IN",
    genderIdentity: null,
    sexForEquations: null,
    heightCm: null,
    activityLevel: null,
    goalDirection: null,
    goals: [],
    dietType: null,
    allergies: [],
    foodsAvoided: [],
    monthlyFoodBudgetInr: null,
    livesInHostelOrPg: null,
    hasFridge: null,
    hasKettleOrCooking: null,
    waterPresetsMl: [250, 500, 750],
    specialisedNeedsFlag: false,
    onboardingCompletedAt: null,
  }),
  habitDefinition: () => ({
    isActive: true,
    targetCount: null,
    isCustom: false,
    archivedAt: null,
  }),
  habitLog: () => ({
    quantity: 1,
    alternativeKey: null,
    source: "MANUAL",
    mealId: null,
    sourceRecordId: null,
  }),
  hydrationEntry: () => ({ source: "MANUAL", loggedAt: new Date() }),
  food: () => ({
    ownerUserId: null,
    aliases: [],
    requiresCooking: false,
    prepType: null,
    notes: null,
    isActive: true,
  }),
  userFavoriteFood: () => ({}),
  messMenu: () => ({ cycleWeeks: 1, isActive: true }),
  messMenuSlot: () => ({ weekIndex: 0, notes: null }),
  messMenuSlotItem: () => ({ sortOrder: 0 }),
  wearableSyncToken: () => ({
    provider: "HEALTH_CONNECT",
    deviceName: null,
    lastUsedAt: null,
    revokedAt: null,
  }),
  recipe: () => ({
    prepType: "KETTLE",
    servingsCount: 1,
    servingLabel: "1 bowl",
    totalCookedGrams: null,
    notes: null,
    linkedFoodId: null,
  }),
  recipeIngredient: () => ({ sortOrder: 0 }),
  lifeModePeriod: () => ({
    endDate: null,
    pauseReminders: false,
    softenTargets: true,
    note: null,
    deletedAt: null,
  }),
  habitSkipContext: () => ({ note: null }),
  weeklyReflection: () => ({
    highlight: null,
    blockerNote: null,
    nextWeekFocus: null,
  }),
  foodServing: () => ({ isDefault: false }),
  meal: () => ({
    satisfaction: null,
    fullness: null,
    appetite: null,
    notes: null,
    source: "MANUAL",
    deletedAt: null,
  }),
  mealItem: () => ({ unknownKeys: [] }),
  mealTemplate: () => ({ weekdays: [] }),
  weightEntry: () => ({ notes: null, source: "MANUAL", externalId: null, deletedAt: null }),
  bodyMeasurement: () => ({
    waistCm: null,
    chestCm: null,
    armCm: null,
    thighCm: null,
    source: "MANUAL",
    notes: null,
    deletedAt: null,
  }),
  sleepEntry: () => ({
    selfQuality: null,
    deviceScore: null,
    stagesJson: null,
    source: "MANUAL",
    externalId: null,
    notes: null,
    deletedAt: null,
  }),
  outdoorEntry: () => ({
    timeOfDay: "UNKNOWN",
    notes: null,
    source: "MANUAL",
    deletedAt: null,
  }),
  dailyCheckin: () => ({ notes: null }),
  supplement: () => ({
    brand: null,
    form: "TABLET",
    endDate: null,
    isActive: true,
    servingsRemaining: null,
    lowStockThreshold: null,
    linkedGroceryName: null,
    notes: null,
    deletedAt: null,
  }),
  supplementIngredient: () => ({ dailyValuePct: null, sortOrder: 0 }),
  supplementSchedule: () => ({
    frequency: "DAILY",
    weekdays: [],
    endDate: null,
    timezone: "Asia/Kolkata",
    reminderEnabled: true,
    isPaused: false,
    notes: null,
    deletedAt: null,
  }),
  supplementIntake: () => ({
    scheduleId: null,
    status: "TAKEN",
    reason: null,
    notes: null,
    source: "MANUAL",
    deletedAt: null,
  }),
  exercise: () => ({
    ownerUserId: null,
    muscleGroup: null,
    equipment: null,
    description: null,
    instructions: null,
    isCustom: false,
    isActive: true,
  }),
  workoutSession: () => ({
    title: null,
    customCategory: null,
    endedAt: null,
    durationMinutes: null,
    perceivedEffort: null,
    status: "COMPLETED",
    notes: null,
    source: "MANUAL",
    externalId: null,
    deletedAt: null,
  }),
  workoutExercise: () => ({ sortOrder: 0, notes: null }),
  workoutSet: () => ({
    reps: null,
    weightKg: null,
    durationSeconds: null,
    distanceMeters: null,
    isWarmup: false,
    notes: null,
  }),
  workoutTemplate: () => ({ category: "STRENGTH", notes: null }),
  workoutTemplateExercise: () => ({
    sortOrder: 0,
    defaultSets: 3,
    defaultReps: null,
    defaultWeightKg: null,
    defaultDurationSeconds: null,
    defaultDistanceMeters: null,
    notes: null,
  }),
  notificationPreference: () => ({
    pushEnabled: false,
    dailyReviewEnabled: true,
    dailyReviewTime: "20:45",
    timezone: "Asia/Kolkata",
    quietHoursStart: null,
    quietHoursEnd: null,
  }),
  pushSubscription: () => ({
    userAgent: null,
    deviceLabel: null,
    isActive: true,
    lastSuccessAt: null,
  }),
  reminderSchedule: () => ({
    targetRoute: "/app",
    scheduledTime: "20:45",
    frequency: "DAILY",
    weekdays: [],
    timezone: "Asia/Kolkata",
    enabled: true,
    isCustom: false,
    deletedAt: null,
  }),
  notificationDelivery: () => ({
    subscriptionId: null,
    dispatchedAt: new Date(),
    errorCode: null,
    retryCount: 0,
  }),
  dailyReview: () => ({ completedAt: new Date() }),
  inventoryItem: () => ({
    foodId: null,
    lowStockThreshold: null,
    autoDeductOnMeal: false,
    isActive: true,
    notes: null,
    deletedAt: null,
  }),
  inventoryLedgerEntry: () => ({
    occurredAt: new Date(),
    expiryDate: null,
    mealItemId: null,
    expenseId: null,
    source: "MANUAL",
    notes: null,
  }),
  groceryListItem: () => ({
    inventoryItemId: null,
    foodId: null,
    estimatedCostInr: null,
    status: "PENDING",
    notes: null,
  }),
  expenseEntry: () => ({
    purchasedAt: new Date(),
    vendor: null,
    notes: null,
    source: "MANUAL",
    deletedAt: null,
  }),
  dailyActivitySummary: () => ({
    steps: null,
    distanceMeters: null,
    activeCaloriesKcal: null,
    restingHeartRateBpm: null,
    avgHeartRateBpm: null,
    spo2Pct: null,
    source: "WEARABLE",
    externalId: null,
    deviceName: null,
    notes: null,
    deletedAt: null,
  }),
  milestone: () => ({
    exerciseId: null,
    startValue: null,
    achievedAt: null,
    notes: null,
    deletedAt: null,
  }),
  weekdaySchedule: () => ({
    wakeTime: null,
    sleepTime: null,
    quietStart: null,
    quietEnd: null,
    isWorkoutDay: false,
  }),
  mealPlanEntry: () => ({
    foodId: null,
    recipeId: null,
    quantity: 1,
    unitLabel: "1 serving",
    notes: null,
    status: "PLANNED",
  }),
};

function toComparable(val: unknown): number | string | boolean | null {
  if (val instanceof Date) return val.getTime();
  if (typeof val === "number" || typeof val === "string" || typeof val === "boolean") {
    return val;
  }
  return null;
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof Date && typeof b === "string") return a.getTime() === new Date(b).getTime();
  if (typeof a === "string" && b instanceof Date) return new Date(a).getTime() === b.getTime();
  return false;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return (
    typeof v === "object" &&
    v !== null &&
    !(v instanceof Date) &&
    !Array.isArray(v)
  );
}

function matchesCondition(actual: unknown, cond: unknown): boolean {
  if (cond === undefined) return true;
  if (cond === null) return actual === null || actual === undefined;
  if (!isPlainObject(cond)) {
    return valuesEqual(actual, cond);
  }

  const modeInsensitive = cond.mode === "insensitive";
  for (const [op, target] of Object.entries(cond)) {
    if (op === "mode") continue;
    switch (op) {
      case "equals":
        if (modeInsensitive && typeof actual === "string" && typeof target === "string") {
          if (actual.toLowerCase() !== target.toLowerCase()) return false;
        } else if (!valuesEqual(actual, target)) {
          return false;
        }
        break;
      case "not":
        if (matchesCondition(actual, target)) return false;
        break;
      case "in":
        if (!Array.isArray(target) || !target.some((t) => valuesEqual(actual, t))) return false;
        break;
      case "notIn":
        if (Array.isArray(target) && target.some((t) => valuesEqual(actual, t))) return false;
        break;
      case "gte": {
        const a = toComparable(actual);
        const b = toComparable(target);
        if (a === null || b === null || a < b) return false;
        break;
      }
      case "gt": {
        const a = toComparable(actual);
        const b = toComparable(target);
        if (a === null || b === null || a <= b) return false;
        break;
      }
      case "lte": {
        const a = toComparable(actual);
        const b = toComparable(target);
        if (a === null || b === null || a > b) return false;
        break;
      }
      case "lt": {
        const a = toComparable(actual);
        const b = toComparable(target);
        if (a === null || b === null || a >= b) return false;
        break;
      }
      case "contains": {
        if (typeof actual !== "string" || typeof target !== "string") return false;
        const hay = modeInsensitive ? actual.toLowerCase() : actual;
        const needle = modeInsensitive ? target.toLowerCase() : target;
        if (!hay.includes(needle)) return false;
        break;
      }
      case "startsWith": {
        if (typeof actual !== "string" || typeof target !== "string") return false;
        const hay = modeInsensitive ? actual.toLowerCase() : actual;
        const needle = modeInsensitive ? target.toLowerCase() : target;
        if (!hay.startsWith(needle)) return false;
        break;
      }
      case "has": {
        if (!Array.isArray(actual) || !actual.includes(target)) return false;
        break;
      }
      case "hasSome": {
        if (!Array.isArray(actual) || !Array.isArray(target)) return false;
        if (!target.some((t) => actual.includes(t))) return false;
        break;
      }
      default:
        break;
    }
  }
  return true;
}

function matchesWhere(
  model: string,
  row: Row,
  where: Record<string, unknown> | undefined,
  tables: Map<string, Row[]>
): boolean {
  if (!where) return true;
  for (const [key, val] of Object.entries(where)) {
    if (val === undefined) continue;
    if (key === "AND") {
      const clauses = Array.isArray(val) ? val : [val];
      if (!clauses.every((c) => matchesWhere(model, row, c as Record<string, unknown>, tables))) {
        return false;
      }
      continue;
    }
    if (key === "OR") {
      const clauses = Array.isArray(val) ? val : [val];
      if (!clauses.some((c) => matchesWhere(model, row, c as Record<string, unknown>, tables))) {
        return false;
      }
      continue;
    }
    if (key === "NOT") {
      const clauses = Array.isArray(val) ? val : [val];
      if (clauses.some((c) => matchesWhere(model, row, c as Record<string, unknown>, tables))) {
        return false;
      }
      continue;
    }

    // Compound unique keys such as userId_clientRequestId or userId_logDate
    if (isPlainObject(val) && key.includes("_") && !(key in row)) {
      const isCompound = Object.keys(val).every((subKey) => subKey in row);
      if (isCompound) {
        if (!matchesWhere(model, row, val, tables)) return false;
        continue;
      }
    }

    // Relation filter (e.g., where: { food: { isActive: true } } or { nutrients: { some: ... } })
    const rel = RELATIONS[model]?.[key];
    if (rel && isPlainObject(val)) {
      const targetRows = tables.get(rel.target) ?? [];
      const related = targetRows.filter((tr) =>
        valuesEqual(tr[rel.foreignField], row[rel.localField])
      );
      if (rel.many) {
        if ("some" in val) {
          if (!related.some((r) => matchesWhere(rel.target, r, val.some as Record<string, unknown>, tables))) {
            return false;
          }
          continue;
        }
        if ("every" in val) {
          if (!related.every((r) => matchesWhere(rel.target, r, val.every as Record<string, unknown>, tables))) {
            return false;
          }
          continue;
        }
        if ("none" in val) {
          if (related.some((r) => matchesWhere(rel.target, r, val.none as Record<string, unknown>, tables))) {
            return false;
          }
          continue;
        }
      } else {
        const target = related[0];
        if (!target || !matchesWhere(rel.target, target, val, tables)) return false;
        continue;
      }
    }

    if (!matchesCondition(row[key], val)) return false;
  }
  return true;
}

function sortRows(rows: Row[], orderBy: unknown): Row[] {
  if (!orderBy) return rows;
  const specs = Array.isArray(orderBy) ? orderBy : [orderBy];
  return [...rows].sort((a, b) => {
    for (const spec of specs) {
      if (!isPlainObject(spec)) continue;
      for (const [field, dir] of Object.entries(spec)) {
        const direction = dir === "desc" ? -1 : 1;
        const av = toComparable(a[field]);
        const bv = toComparable(b[field]);
        if (av === bv) continue;
        if (av === null) return 1 * direction;
        if (bv === null) return -1 * direction;
        return av < bv ? -1 * direction : 1 * direction;
      }
    }
    return 0;
  });
}

export function createMockPrismaClient(): PrismaClient {
  const tables = new Map<string, Row[]>();

  function getTable(model: string): Row[] {
    let table = tables.get(model);
    if (!table) {
      table = [];
      tables.set(model, table);
    }
    return table;
  }

  function applySelection(
    model: string,
    row: Row,
    args?: { include?: Record<string, unknown>; select?: Record<string, unknown> }
  ): Row {
    const out: Row = args?.select ? {} : { ...row };
    const spec = args?.select ?? args?.include;

    if (args?.select) {
      for (const [key, val] of Object.entries(args.select)) {
        if (!val) continue;
        const rel = RELATIONS[model]?.[key];
        if (!rel) {
          out[key] = row[key];
        }
      }
    }

    if (spec) {
      for (const [key, val] of Object.entries(spec)) {
        if (!val) continue;
        const rel = RELATIONS[model]?.[key];
        if (!rel) continue;

        const targetTable = getTable(rel.target);
        const relArgs = isPlainObject(val)
          ? (val as {
              where?: Record<string, unknown>;
              orderBy?: unknown;
              include?: Record<string, unknown>;
              select?: Record<string, unknown>;
            })
          : undefined;

        let matched = targetTable.filter((tr) =>
          valuesEqual(tr[rel.foreignField], row[rel.localField])
        );
        if (relArgs?.where) {
          matched = matched.filter((tr) => matchesWhere(rel.target, tr, relArgs.where, tables));
        }
        if (relArgs?.orderBy) {
          matched = sortRows(matched, relArgs.orderBy);
        }

        if (rel.many) {
          out[key] = matched.map((tr) => applySelection(rel.target, tr, relArgs));
        } else {
          out[key] = matched[0] ? applySelection(rel.target, matched[0], relArgs) : null;
        }
      }
    }

    return out;
  }

  function insertRow(model: string, data: Record<string, unknown>): Row {
    const table = getTable(model);
    const now = new Date();
    const defaults = MODEL_DEFAULTS[model]?.() ?? {};
    const nestedOps: Array<{ rel: RelationDef; op: Record<string, unknown> }> = [];

    const row: Row = {
      ...defaults,
      ...(model !== "nutrient" ? { id: crypto.randomUUID() } : {}),
      createdAt: now,
      updatedAt: now,
    };

    for (const [key, val] of Object.entries(data)) {
      if (val === undefined) continue;
      const rel = RELATIONS[model]?.[key];
      if (rel && isPlainObject(val)) {
        nestedOps.push({ rel, op: val });
      } else {
        row[key] = val;
      }
    }

    table.push(row);

    for (const { rel, op } of nestedOps) {
      if ("create" in op && op.create) {
        const items = Array.isArray(op.create) ? op.create : [op.create];
        for (const item of items) {
          insertRow(rel.target, {
            ...(item as Record<string, unknown>),
            [rel.foreignField]: row[rel.localField],
          });
        }
      }
      if ("createMany" in op && isPlainObject(op.createMany) && Array.isArray(op.createMany.data)) {
        for (const item of op.createMany.data) {
          insertRow(rel.target, {
            ...(item as Record<string, unknown>),
            [rel.foreignField]: row[rel.localField],
          });
        }
      }
    }

    return row;
  }

  function updateRow(model: string, row: Row, data: Record<string, unknown>): Row {
    for (const [key, val] of Object.entries(data)) {
      if (val === undefined) continue;
      const rel = RELATIONS[model]?.[key];
      if (rel && isPlainObject(val)) {
        const targetTable = getTable(rel.target);
        if ("deleteMany" in val) {
          const delWhere = isPlainObject(val.deleteMany) ? val.deleteMany : {};
          const kept = targetTable.filter(
            (tr) =>
              !(
                valuesEqual(tr[rel.foreignField], row[rel.localField]) &&
                matchesWhere(rel.target, tr, delWhere, tables)
              )
          );
          tables.set(rel.target, kept);
        }
        if ("upsert" in val && isPlainObject(val.upsert)) {
          const existingChild = targetTable.find((tr) =>
            valuesEqual(tr[rel.foreignField], row[rel.localField])
          );
          if (existingChild) {
            updateRow(rel.target, existingChild, (val.upsert.update ?? {}) as Record<string, unknown>);
          } else {
            insertRow(rel.target, {
              ...((val.upsert.create ?? {}) as Record<string, unknown>),
              [rel.foreignField]: row[rel.localField],
            });
          }
        }
        if ("create" in val && val.create) {
          const items = Array.isArray(val.create) ? val.create : [val.create];
          for (const item of items) {
            insertRow(rel.target, {
              ...(item as Record<string, unknown>),
              [rel.foreignField]: row[rel.localField],
            });
          }
        }
        if ("createMany" in val && isPlainObject(val.createMany) && Array.isArray(val.createMany.data)) {
          for (const item of val.createMany.data) {
            insertRow(rel.target, {
              ...(item as Record<string, unknown>),
              [rel.foreignField]: row[rel.localField],
            });
          }
        }
        continue;
      }

      if (isPlainObject(val) && "increment" in val && typeof val.increment === "number") {
        row[key] = (typeof row[key] === "number" ? (row[key] as number) : 0) + val.increment;
      } else if (isPlainObject(val) && "decrement" in val && typeof val.decrement === "number") {
        row[key] = (typeof row[key] === "number" ? (row[key] as number) : 0) - val.decrement;
      } else {
        row[key] = val;
      }
    }
    row.updatedAt = new Date();
    return row;
  }

  function deleteMatching(model: string, where?: Record<string, unknown>): Row[] {
    const table = getTable(model);
    const removed: Row[] = [];
    const kept: Row[] = [];
    for (const row of table) {
      if (matchesWhere(model, row, where, tables)) {
        removed.push(row);
      } else {
        kept.push(row);
      }
    }
    tables.set(model, kept);

    // Cascade delete children for common parent models
    if (removed.length > 0 && RELATIONS[model]) {
      for (const rel of Object.values(RELATIONS[model])) {
        if (!rel.many) continue;
        for (const parent of removed) {
          const parentVal = parent[rel.localField];
          if (parentVal !== undefined) {
            deleteMatching(rel.target, { [rel.foreignField]: parentVal });
          }
        }
      }
    }

    return removed;
  }

  function createModelDelegate(model: string) {
    return {
      async findMany(args?: {
        where?: Record<string, unknown>;
        orderBy?: unknown;
        take?: number;
        skip?: number;
        include?: Record<string, unknown>;
        select?: Record<string, unknown>;
      }) {
        let rows = getTable(model).filter((r) => matchesWhere(model, r, args?.where, tables));
        rows = sortRows(rows, args?.orderBy);
        if (typeof args?.skip === "number") rows = rows.slice(args.skip);
        if (typeof args?.take === "number") rows = rows.slice(0, args.take);
        return rows.map((r) => applySelection(model, r, args));
      },

      async findFirst(args?: {
        where?: Record<string, unknown>;
        orderBy?: unknown;
        include?: Record<string, unknown>;
        select?: Record<string, unknown>;
      }) {
        let rows = getTable(model).filter((r) => matchesWhere(model, r, args?.where, tables));
        rows = sortRows(rows, args?.orderBy);
        return rows[0] ? applySelection(model, rows[0], args) : null;
      },

      async findUnique(args: {
        where: Record<string, unknown>;
        include?: Record<string, unknown>;
        select?: Record<string, unknown>;
      }) {
        const row = getTable(model).find((r) => matchesWhere(model, r, args.where, tables));
        return row ? applySelection(model, row, args) : null;
      },

      async create(args: {
        data: Record<string, unknown>;
        include?: Record<string, unknown>;
        select?: Record<string, unknown>;
      }) {
        const row = insertRow(model, args.data);
        return applySelection(model, row, args);
      },

      async createMany(args: { data: Array<Record<string, unknown>>; skipDuplicates?: boolean }) {
        let count = 0;
        const table = getTable(model);
        for (const item of args.data) {
          if (args.skipDuplicates && model === "habitDefinition") {
            const dup = table.some((r) => r.userId === item.userId && r.key === item.key);
            if (dup) continue;
          }
          insertRow(model, item);
          count += 1;
        }
        return { count };
      },

      async update(args: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
        include?: Record<string, unknown>;
        select?: Record<string, unknown>;
      }) {
        const row = getTable(model).find((r) => matchesWhere(model, r, args.where, tables));
        if (!row) {
          throw new Error(`Record not found in ${model}`);
        }
        updateRow(model, row, args.data);
        return applySelection(model, row, args);
      },

      async updateMany(args: {
        where?: Record<string, unknown>;
        data: Record<string, unknown>;
      }) {
        const matched = getTable(model).filter((r) => matchesWhere(model, r, args.where, tables));
        for (const row of matched) {
          updateRow(model, row, args.data);
        }
        return { count: matched.length };
      },

      async upsert(args: {
        where: Record<string, unknown>;
        update: Record<string, unknown>;
        create: Record<string, unknown>;
        include?: Record<string, unknown>;
        select?: Record<string, unknown>;
      }) {
        const existing = getTable(model).find((r) => matchesWhere(model, r, args.where, tables));
        if (existing) {
          updateRow(model, existing, args.update);
          return applySelection(model, existing, args);
        }
        const created = insertRow(model, args.create);
        return applySelection(model, created, args);
      },

      async delete(args: {
        where: Record<string, unknown>;
        include?: Record<string, unknown>;
        select?: Record<string, unknown>;
      }) {
        const removed = deleteMatching(model, args.where);
        if (removed.length === 0) {
          throw new Error(`Record not found in ${model}`);
        }
        return applySelection(model, removed[0]!, args);
      },

      async deleteMany(args?: { where?: Record<string, unknown> }) {
        const removed = deleteMatching(model, args?.where);
        return { count: removed.length };
      },

      async count(args?: { where?: Record<string, unknown> }) {
        return getTable(model).filter((r) => matchesWhere(model, r, args?.where, tables)).length;
      },
    };
  }

  // Seed default reference catalog (nutrients, foods, exercises)
  for (const nutrient of SEED_NUTRIENTS) {
    insertRow("nutrient", { ...nutrient });
  }
  for (const item of SEED_FOODS) {
    insertRow("food", {
      ownerUserId: null,
      name: item.name,
      aliases: item.aliases,
      category: item.category,
      dietType: item.dietType,
      basis: item.basis,
      requiresCooking: item.requiresCooking ?? false,
      prepType: inferFoodPrepType({
        name: item.name,
        category: item.category,
        requiresCooking: item.requiresCooking ?? false,
      }),
      notes: item.notes ?? null,
      isActive: true,
      nutrition: {
        create: {
          reference: item.reference,
          confidence: item.confidence,
          notes: item.notes ?? null,
        },
      },
      nutrients: {
        create: Object.entries(item.nutrients).map(([nutrientKey, amountPer100]) => ({
          nutrientKey,
          amountPer100,
        })),
      },
      servings: {
        create: item.servings.map((s) => ({
          label: s.label,
          amountInBasis: s.amountInBasis,
          isDefault: Boolean(s.isDefault),
        })),
      },
    });
  }
  for (const ex of DEFAULT_EXERCISES) {
    insertRow("exercise", {
      ownerUserId: null,
      name: ex.name,
      category: ex.category,
      muscleGroup: ex.muscleGroup,
      equipment: ex.equipment,
      description: ex.description,
      metricType: ex.metricType,
      isCustom: false,
      isActive: true,
    });
  }

  const delegates = new Map<string, ReturnType<typeof createModelDelegate>>();

  const clientProxy: unknown = new Proxy(
    {},
    {
      get(_target, prop) {
        if (typeof prop !== "string") return undefined;
        if (prop === "then") return undefined;
        if (prop === "$executeRaw") {
          return async () => 1;
        }
        if (prop === "$queryRaw") {
          return async () => [{ rolname: "mock_app_user", rolsuper: false, rolbypassrls: false }];
        }
        if (prop === "$transaction") {
          return async <T>(fnOrPromises: ((tx: unknown) => Promise<T>) | Promise<unknown>[]) => {
            if (typeof fnOrPromises === "function") {
              return fnOrPromises(clientProxy);
            }
            return Promise.all(fnOrPromises);
          };
        }
        if (prop === "$disconnect" || prop === "$connect") {
          return async () => undefined;
        }
        let delegate = delegates.get(prop);
        if (!delegate) {
          delegate = createModelDelegate(prop);
          delegates.set(prop, delegate);
        }
        return delegate;
      },
    }
  );

  return clientProxy as PrismaClient;
}
