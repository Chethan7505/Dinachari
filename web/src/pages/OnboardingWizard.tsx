import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ThemeToggle } from "../components/ThemeToggle";
import {
  Badge,
  Button,
  Card,
  Chip,
  DateField,
  NumberField,
  ProgressBar,
  TextField,
} from "../components/ui";
import {
  submitOnboarding,
  updateTarget,
  type AuthUser,
  type OnboardingResponse,
  type TargetKey,
  type TargetOrigin,
  type UserProfile,
} from "../lib/api";
import {
  formatQuantity,
  formatReadableDate,
  parseDecimalInput,
  todayIsoLocal,
} from "../lib/format";
import {
  cmToFeetInches,
  feetInchesToCm,
  parseCommaSeparatedTags,
  step1AboutSchema,
  step2BodySchema,
  step3ActivityGoalSchema,
  step4FoodSchema,
  step5SituationSchema,
  targetEditValueSchema,
  type ActivityLevel,
  type DietType,
  type GoalDirection,
  type GoalTag,
  type SexForEquations,
} from "../lib/onboardingSchema";

interface OnboardingWizardProps {
  user: AuthUser;
  existingProfile: UserProfile | null;
  onCompleted: () => void;
}

const TOTAL_STEPS = 6;

const STEP_TITLES = [
  "About you",
  "Your body",
  "Activity & goal",
  "Food preferences",
  "Your situation",
  "Review estimates",
];

const ACTIVITY_OPTIONS: Array<{
  value: ActivityLevel;
  title: string;
  example: string;
}> = [
  {
    value: "SEDENTARY",
    title: "Sedentary",
    example: "Mostly sitting, college lectures or desk work, short walks only",
  },
  {
    value: "LIGHT",
    title: "Lightly active",
    example: "Walking around campus or commute, or light exercise 1–3 days/week",
  },
  {
    value: "MODERATE",
    title: "Moderately active",
    example: "Brisk walking, sports, or workouts 3–5 days/week",
  },
  {
    value: "VERY",
    title: "Very active",
    example: "Hard training or physical work 6–7 days/week",
  },
  {
    value: "EXTREME",
    title: "Extra active",
    example: "Very demanding physical job or twice-daily training",
  },
];

const GOAL_TAG_OPTIONS: Array<{ value: GoalTag; label: string }> = [
  { value: "CONSISTENT_ROUTINE", label: "Consistent routine" },
  { value: "BUILD_MUSCLE", label: "Build strength / muscle" },
  { value: "IMPROVE_ENERGY", label: "Steady daily energy" },
  { value: "BETTER_DIGESTION", label: "Better digestion" },
  { value: "WEIGHT_MANAGEMENT", label: "Weight management" },
  { value: "HYDRATION", label: "Better hydration" },
  { value: "FITNESS_STRENGTH", label: "General fitness" },
];

const DIET_OPTIONS: Array<{ value: DietType; label: string }> = [
  { value: "VEGETARIAN", label: "Vegetarian" },
  { value: "EGGETARIAN", label: "Eggetarian" },
  { value: "NON_VEGETARIAN", label: "Non-vegetarian" },
  { value: "VEGAN", label: "Vegan" },
  { value: "OTHER", label: "Other" },
];

export const TARGET_META: Record<TargetKey, { label: string; unit: string }> = {
  KCAL: { label: "Daily energy", unit: "kcal" },
  PROTEIN_G: { label: "Protein", unit: "g" },
  FIBRE_G: { label: "Dietary fibre", unit: "g" },
  WATER_ML: { label: "Water", unit: "ml" },
  FRUIT_SERVINGS: { label: "Fruits", unit: "servings" },
  VEG_G: { label: "Vegetables", unit: "g" },
  DAIRY_ML: { label: "Dairy (milk/curd)", unit: "ml" },
  WEIGHT_KG: { label: "Target weight", unit: "kg" },
  SLEEP_DURATION_MIN: { label: "Sleep duration goal", unit: "min" },
};

export function originLabel(origin: TargetOrigin): string {
  switch (origin) {
    case "CALCULATED":
      return "Calculated";
    case "STANDARD_REFERENCE":
      return "Standard reference";
    case "USER_SET":
      return "Your setting";
    case "AI_SUGGESTED":
      return "AI suggested";
  }
}

function formatDateInput(iso: string | null | undefined): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

function calcAgeDisplay(isoDate: string): string {
  const readable = formatReadableDate(isoDate);
  if (!readable) return "";
  const dob = new Date(`${isoDate}T00:00:00.000Z`);
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  if (age < 0 || age > 120) return readable;
  return `${readable} · ${formatQuantity(age, "years")} old`;
}

export function OnboardingWizard({
  user,
  existingProfile,
  onCompleted,
}: OnboardingWizardProps) {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);

  const todayIso = todayIsoLocal();
  const minDobIso = `${new Date().getFullYear() - 120}-01-01`;

  // Step 1: About you (React state only, never localStorage)
  const [displayName, setDisplayName] = useState(user.name);
  const [dateOfBirth, setDateOfBirth] = useState(
    formatDateInput(existingProfile?.dateOfBirth)
  );
  const [genderIdentity, setGenderIdentity] = useState(
    existingProfile?.genderIdentity ?? ""
  );
  const [sexForEquations, setSexForEquations] = useState<SexForEquations | "">(
    existingProfile?.sexForEquations ?? ""
  );

  // Step 2: Body
  const initialHeightCm = existingProfile?.heightCm ?? null;
  const initialFtIn = initialHeightCm ? cmToFeetInches(initialHeightCm) : { feet: 5, inches: 6 };
  const [heightUnit, setHeightUnit] = useState<"cm" | "ft">("cm");
  const [heightCmInput, setHeightCmInput] = useState(
    initialHeightCm ? String(initialHeightCm) : ""
  );
  const [heightFeet, setHeightFeet] = useState(String(initialFtIn.feet));
  const [heightInches, setHeightInches] = useState(String(initialFtIn.inches));
  const [weightKgInput, setWeightKgInput] = useState("");
  const [targetWeightKgInput, setTargetWeightKgInput] = useState("");
  const [waistCmInput, setWaistCmInput] = useState("");

  // Step 3: Activity & goal
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(
    existingProfile?.activityLevel ?? "LIGHT"
  );
  const [goalDirection, setGoalDirection] = useState<GoalDirection>(
    existingProfile?.goalDirection ?? "MAINTAIN"
  );
  const [goals, setGoals] = useState<GoalTag[]>(existingProfile?.goals ?? []);

  // Step 4: Food
  const [dietType, setDietType] = useState<DietType>(
    existingProfile?.dietType ?? "VEGETARIAN"
  );
  const [allergiesText, setAllergiesText] = useState(
    (existingProfile?.allergies ?? []).join(", ")
  );
  const [foodsAvoidedText, setFoodsAvoidedText] = useState(
    (existingProfile?.foodsAvoided ?? []).join(", ")
  );
  const [specialisedNeedsFlag, setSpecialisedNeedsFlag] = useState(
    existingProfile?.specialisedNeedsFlag ?? false
  );

  // Step 5: Situation
  const [budgetInput, setBudgetInput] = useState(
    existingProfile?.monthlyFoodBudgetInr != null
      ? String(existingProfile.monthlyFoodBudgetInr)
      : ""
  );
  const [livesInHostelOrPg, setLivesInHostelOrPg] = useState<boolean | null>(
    existingProfile?.livesInHostelOrPg ?? null
  );
  const [hasFridge, setHasFridge] = useState<boolean | null>(
    existingProfile?.hasFridge ?? null
  );
  const [hasKettleOrCooking, setHasKettleOrCooking] = useState<boolean | null>(
    existingProfile?.hasKettleOrCooking ?? null
  );

  // Form errors & submission state
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Step 6: Review state from API
  const [result, setResult] = useState<OnboardingResponse | null>(null);
  const [reviewTargets, setReviewTargets] = useState<
    Record<string, { value: number; unit: string; origin: TargetOrigin; note: string | null }>
  >({});
  const [editingKey, setEditingKey] = useState<TargetKey | null>(null);
  const [editValueInput, setEditValueInput] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingTarget, setSavingTarget] = useState(false);

  function resolvedHeightCm(): number {
    if (heightUnit === "cm") {
      return parseDecimalInput(heightCmInput) ?? Number.NaN;
    }
    const ft = parseDecimalInput(heightFeet);
    const inc = parseDecimalInput(heightInches);
    if (ft === null || inc === null || Number.isNaN(ft) || Number.isNaN(inc) || ft < 0 || inc < 0 || inc >= 12) {
      return Number.NaN;
    }
    return feetInchesToCm(ft, inc);
  }

  function handleHeightUnitSwitch(nextUnit: "cm" | "ft") {
    if (nextUnit === heightUnit) return;
    if (nextUnit === "ft") {
      const cm = parseDecimalInput(heightCmInput);
      if (cm !== null && !Number.isNaN(cm) && cm >= 80 && cm <= 250) {
        const { feet, inches } = cmToFeetInches(cm);
        setHeightFeet(String(feet));
        setHeightInches(String(inches));
      }
    } else {
      const ft = parseDecimalInput(heightFeet);
      const inc = parseDecimalInput(heightInches);
      if (ft !== null && inc !== null && !Number.isNaN(ft) && !Number.isNaN(inc)) {
        setHeightCmInput(String(feetInchesToCm(ft, inc)));
      }
    }
    setHeightUnit(nextUnit);
    setFieldErrors((prev) => ({ ...prev, heightCm: "" }));
  }

  function validateCurrentStep(): boolean {
    setFieldErrors({});
    setSubmitError(null);

    if (step === 1) {
      const parsed = step1AboutSchema.safeParse({
        displayName,
        dateOfBirth,
        genderIdentity: genderIdentity.trim() || null,
        sexForEquations: sexForEquations === "" ? null : sexForEquations,
      });
      if (!parsed.success) {
        const errs: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const k = String(issue.path[0] ?? "form");
          if (!errs[k]) errs[k] = issue.message;
        }
        setFieldErrors(errs);
        return false;
      }
      return true;
    }

    if (step === 2) {
      const heightCm = resolvedHeightCm();
      const weightKg = parseDecimalInput(weightKgInput) ?? Number.NaN;
      const targetWeightKg = parseDecimalInput(targetWeightKgInput);
      const waistCm = parseDecimalInput(waistCmInput);

      const parsed = step2BodySchema.safeParse({
        heightCm,
        weightKg,
        targetWeightKg,
        waistCm,
      });
      if (!parsed.success) {
        const errs: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const k = String(issue.path[0] ?? "form");
          if (!errs[k]) errs[k] = issue.message;
        }
        setFieldErrors(errs);
        return false;
      }
      return true;
    }

    if (step === 3) {
      const parsed = step3ActivityGoalSchema.safeParse({
        activityLevel,
        goalDirection,
        goals,
      });
      if (!parsed.success) {
        setFieldErrors({ form: "Please choose your activity level and goal." });
        return false;
      }
      return true;
    }

    if (step === 4) {
      const parsed = step4FoodSchema.safeParse({
        dietType,
        allergies: parseCommaSeparatedTags(allergiesText),
        foodsAvoided: parseCommaSeparatedTags(foodsAvoidedText),
        specialisedNeedsFlag,
      });
      if (!parsed.success) {
        setFieldErrors({ form: parsed.error.issues[0]?.message ?? "Check food fields." });
        return false;
      }
      return true;
    }

    if (step === 5) {
      const monthlyFoodBudgetInr = parseDecimalInput(budgetInput);
      const parsed = step5SituationSchema.safeParse({
        monthlyFoodBudgetInr,
        livesInHostelOrPg,
        hasFridge,
        hasKettleOrCooking,
      });
      if (!parsed.success) {
        const errs: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const k = String(issue.path[0] ?? "form");
          if (!errs[k]) errs[k] = issue.message;
        }
        setFieldErrors(errs);
        return false;
      }
      return true;
    }

    return true;
  }

  async function handleSubmitOnboarding(skipSituation = false) {
    if (!skipSituation && !validateCurrentStep()) return;

    setSubmitting(true);
    setSubmitError(null);

    try {
      const heightCm = resolvedHeightCm();
      const weightKg = parseDecimalInput(weightKgInput) ?? Number.NaN;
      const waistCm = parseDecimalInput(waistCmInput);
      const targetWeightKg = parseDecimalInput(targetWeightKgInput);
      const budgetVal = skipSituation ? null : parseDecimalInput(budgetInput);

      const response = await submitOnboarding({
        displayName: displayName.trim() || undefined,
        dateOfBirth,
        timezone: existingProfile?.timezone || "Asia/Kolkata",
        country: existingProfile?.country || "IN",
        genderIdentity: genderIdentity.trim() || null,
        sexForEquations: sexForEquations === "" ? null : sexForEquations,
        heightCm,
        weightKg,
        waistCm,
        activityLevel,
        goalDirection,
        goals,
        dietType,
        allergies: parseCommaSeparatedTags(allergiesText),
        foodsAvoided: parseCommaSeparatedTags(foodsAvoidedText),
        monthlyFoodBudgetInr: budgetVal,
        livesInHostelOrPg: skipSituation ? null : livesInHostelOrPg,
        hasFridge: skipSituation ? null : hasFridge,
        hasKettleOrCooking: skipSituation ? null : hasKettleOrCooking,
        specialisedNeedsFlag,
      });

      const targetMap: Record<
        string,
        { value: number; unit: string; origin: TargetOrigin; note: string | null }
      > = {};

      for (const item of response.startingTargets.targets) {
        targetMap[item.key] = {
          value: item.value,
          unit: item.unit,
          origin: item.origin,
          note: item.note,
        };
      }
      for (const row of response.targets) {
        if (!targetMap[row.key]) {
          targetMap[row.key] = {
            value: row.value,
            unit: row.unit,
            origin: row.origin,
            note: row.note,
          };
        }
      }

      if (targetWeightKg !== null && !Number.isNaN(targetWeightKg)) {
        const savedWeight = await updateTarget("WEIGHT_KG", {
          value: targetWeightKg,
          unit: "kg",
          note: "Target weight set during onboarding",
        });
        targetMap.WEIGHT_KG = {
          value: savedWeight.target.value,
          unit: savedWeight.target.unit,
          origin: savedWeight.target.origin,
          note: savedWeight.target.note,
        };
      }

      setResult(response);
      setReviewTargets(targetMap);
      onCompleted();
      setStep(6);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Could not save your answers. Please check your connection and try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleNext(e: FormEvent) {
    e.preventDefault();
    if (!validateCurrentStep()) return;
    if (step < 5) {
      setStep((s) => s + 1);
    } else if (step === 5) {
      void handleSubmitOnboarding(false);
    }
  }

  function handleSkipOptional() {
    setFieldErrors({});
    setSubmitError(null);
    if (step === 5) {
      void handleSubmitOnboarding(true);
    }
  }

  function toggleGoal(tag: GoalTag) {
    setGoals((prev) =>
      prev.includes(tag) ? prev.filter((g) => g !== tag) : [...prev, tag]
    );
  }

  function startEditing(key: TargetKey) {
    const existing = reviewTargets[key];
    setEditingKey(key);
    setEditValueInput(existing ? String(existing.value) : "");
    setEditError(null);
  }

  async function saveTargetEdit(key: TargetKey) {
    const num = parseDecimalInput(editValueInput) ?? Number.NaN;
    const parsed = targetEditValueSchema.safeParse(num);
    if (!parsed.success) {
      setEditError(parsed.error.issues[0]?.message ?? "Enter a valid number");
      return;
    }

    setSavingTarget(true);
    setEditError(null);
    try {
      const meta = TARGET_META[key];
      const { target } = await updateTarget(key, {
        value: parsed.data,
        unit: meta.unit,
        note: "Adjusted during onboarding review",
      });
      setReviewTargets((prev) => ({
        ...prev,
        [key]: {
          value: target.value,
          unit: target.unit,
          origin: target.origin,
          note: target.note,
        },
      }));
      setEditingKey(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Could not save target");
    } finally {
      setSavingTarget(false);
    }
  }

  return (
    <main className="min-h-dvh bg-[var(--bg-canvas)] px-4 py-6 text-[var(--text-primary)]">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-sm font-semibold text-white">
              D
            </span>
            <span className="text-base font-semibold">Dinachari</span>
          </div>
          <ThemeToggle />
        </div>

        <div className="mb-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
            <span>
              Step {step} of {TOTAL_STEPS}
            </span>
            <span>{STEP_TITLES[step - 1]}</span>
          </div>
          <div className="mt-2">
            <ProgressBar value={step} max={TOTAL_STEPS} label="Onboarding progress" />
          </div>
        </div>

        <Card padding="lg">
          {step <= 5 && (
            <form onSubmit={handleNext} noValidate className="space-y-5">
              {step === 1 && (
                <>
                  <div>
                    <h1 className="text-xl font-semibold">About you</h1>
                    <p className="mt-1 text-sm text-[var(--text-secondary)]">
                      A few basics so we can tailor your starting estimates.
                    </p>
                  </div>

                  <TextField
                    id="displayName"
                    label="Your name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    error={fieldErrors.displayName}
                  />

                  <DateField
                    id="dateOfBirth"
                    label="Date of birth"
                    min={minDobIso}
                    max={todayIso}
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    readablePreview={calcAgeDisplay(dateOfBirth)}
                    error={fieldErrors.dateOfBirth}
                  />

                  <TextField
                    id="genderIdentity"
                    label="Gender identity"
                    optional
                    placeholder="e.g. Woman, Man, Non-binary"
                    value={genderIdentity}
                    onChange={(e) => setGenderIdentity(e.target.value)}
                  />

                  <fieldset>
                    <legend className="text-sm font-medium">
                      Sex used for energy equations{" "}
                      <span className="font-normal text-[var(--text-muted)]">(optional)</span>
                    </legend>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Used only for the Mifflin-St Jeor energy equation; choosing &ldquo;Prefer not
                      to say&rdquo; gives an estimate range instead.
                    </p>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {(
                        [
                          { value: "FEMALE", label: "Female" },
                          { value: "MALE", label: "Male" },
                          { value: "", label: "Prefer not to say" },
                        ] as const
                      ).map((opt) => (
                        <Chip
                          key={opt.label}
                          selected={sexForEquations === opt.value}
                          onClick={() => setSexForEquations(opt.value)}
                          className="text-xs"
                        >
                          {opt.label}
                        </Chip>
                      ))}
                    </div>
                  </fieldset>
                </>
              )}

              {step === 2 && (
                <>
                  <div>
                    <h1 className="text-xl font-semibold">Body measurements</h1>
                    <p className="mt-1 text-sm text-[var(--text-secondary)]">
                      Used only to calculate rough starting energy and protein estimates.
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">Height</span>
                      <div className="inline-flex rounded-lg border border-[var(--border-strong)] p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => handleHeightUnitSwitch("cm")}
                          className={`min-h-[32px] rounded-md px-3 font-medium ${
                            heightUnit === "cm"
                              ? "bg-[var(--accent)] text-white"
                              : "text-[var(--text-secondary)]"
                          }`}
                        >
                          cm
                        </button>
                        <button
                          type="button"
                          onClick={() => handleHeightUnitSwitch("ft")}
                          className={`min-h-[32px] rounded-md px-3 font-medium ${
                            heightUnit === "ft"
                              ? "bg-[var(--accent)] text-white"
                              : "text-[var(--text-secondary)]"
                          }`}
                        >
                          ft / in
                        </button>
                      </div>
                    </div>

                    {heightUnit === "cm" ? (
                      <div className="mt-1.5">
                        <NumberField
                          id="heightCm"
                          label="Height in centimetres"
                          value={heightCmInput}
                          onValueChange={setHeightCmInput}
                          unit="cm"
                          placeholder="e.g. 172"
                          error={fieldErrors.heightCm}
                        />
                      </div>
                    ) : (
                      <div className="mt-1.5 space-y-1.5">
                        <div className="grid grid-cols-2 gap-3">
                          <NumberField
                            id="heightFeet"
                            label="Feet"
                            integerOnly
                            value={heightFeet}
                            onValueChange={setHeightFeet}
                            unit="ft"
                          />
                          <NumberField
                            id="heightInches"
                            label="Inches"
                            integerOnly
                            value={heightInches}
                            onValueChange={setHeightInches}
                            unit="in"
                          />
                        </div>
                        {fieldErrors.heightCm && (
                          <p role="alert" className="text-xs text-[var(--danger)]">
                            {fieldErrors.heightCm}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <NumberField
                    id="weightKg"
                    label="Current weight"
                    value={weightKgInput}
                    onValueChange={setWeightKgInput}
                    unit="kg"
                    placeholder="e.g. 56.4"
                    error={fieldErrors.weightKg}
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <NumberField
                      id="targetWeightKg"
                      label="Target weight"
                      optional
                      value={targetWeightKgInput}
                      onValueChange={setTargetWeightKgInput}
                      unit="kg"
                      placeholder="Optional"
                      error={fieldErrors.targetWeightKg}
                    />
                    <NumberField
                      id="waistCm"
                      label="Waist"
                      optional
                      value={waistCmInput}
                      onValueChange={setWaistCmInput}
                      unit="cm"
                      placeholder="Optional"
                      error={fieldErrors.waistCm}
                    />
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <div>
                    <h1 className="text-xl font-semibold">Activity &amp; goal</h1>
                    <p className="mt-1 text-sm text-[var(--text-secondary)]">
                      Pick what matches your typical week right now.
                    </p>
                  </div>

                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">Daily activity level</legend>
                    {ACTIVITY_OPTIONS.map((opt) => {
                      const selected = activityLevel === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setActivityLevel(opt.value)}
                          className={`min-h-[44px] w-full rounded-[var(--radius-control)] border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                            selected
                              ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                              : "border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)]"
                          }`}
                        >
                          <div className="text-sm font-medium">{opt.title}</div>
                          <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                            {opt.example}
                          </div>
                        </button>
                      );
                    })}
                  </fieldset>

                  <fieldset>
                    <legend className="text-sm font-medium">Weight direction</legend>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {(
                        [
                          { value: "GAIN", label: "Gain" },
                          { value: "MAINTAIN", label: "Maintain" },
                          { value: "LOSE", label: "Lose" },
                        ] as const
                      ).map((opt) => (
                        <Chip
                          key={opt.value}
                          selected={goalDirection === opt.value}
                          onClick={() => setGoalDirection(opt.value)}
                        >
                          {opt.label}
                        </Chip>
                      ))}
                    </div>
                  </fieldset>

                  <fieldset>
                    <legend className="text-sm font-medium">
                      What matters most to you?{" "}
                      <span className="font-normal text-[var(--text-muted)]">(optional)</span>
                    </legend>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {GOAL_TAG_OPTIONS.map((tag) => (
                        <Chip
                          key={tag.value}
                          pill
                          selected={goals.includes(tag.value)}
                          onClick={() => toggleGoal(tag.value)}
                          className="text-xs"
                        >
                          {tag.label}
                        </Chip>
                      ))}
                    </div>
                  </fieldset>
                </>
              )}

              {step === 4 && (
                <>
                  <div>
                    <h1 className="text-xl font-semibold">Food &amp; preferences</h1>
                    <p className="mt-1 text-sm text-[var(--text-secondary)]">
                      Helps keep meal ideas practical for what you actually eat.
                    </p>
                  </div>

                  <fieldset>
                    <legend className="text-sm font-medium">Diet type</legend>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {DIET_OPTIONS.map((opt) => (
                        <Chip
                          key={opt.value}
                          selected={dietType === opt.value}
                          onClick={() => setDietType(opt.value)}
                        >
                          {opt.label}
                        </Chip>
                      ))}
                    </div>
                  </fieldset>

                  <TextField
                    id="allergies"
                    label="Allergies"
                    optional
                    hint="Comma-separated"
                    placeholder="e.g. peanuts, shellfish"
                    value={allergiesText}
                    onChange={(e) => setAllergiesText(e.target.value)}
                  />

                  <TextField
                    id="foodsAvoided"
                    label="Foods avoided"
                    optional
                    hint="Comma-separated"
                    placeholder="e.g. bitter gourd, mushrooms"
                    value={foodsAvoidedText}
                    onChange={(e) => setFoodsAvoidedText(e.target.value)}
                  />

                  <div className="rounded-[var(--radius-control)] border border-[var(--secondary)]/35 bg-[var(--secondary-soft)] p-3.5">
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={specialisedNeedsFlag}
                        onChange={(e) => setSpecialisedNeedsFlag(e.target.checked)}
                        className="mt-0.5 h-5 w-5 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                      />
                      <span className="text-sm text-[var(--text-primary)]">
                        I have a medical condition, am pregnant, or follow a doctor-advised diet.
                        <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
                          We only store yes/no — never any medical details.
                        </span>
                      </span>
                    </label>
                  </div>
                </>
              )}

              {step === 5 && (
                <>
                  <div>
                    <h1 className="text-xl font-semibold">Your situation</h1>
                    <p className="mt-1 text-sm text-[var(--text-secondary)]">
                      Optional context for PG/hostel living and budget-friendly suggestions.
                    </p>
                  </div>

                  <NumberField
                    id="budgetInr"
                    label="Monthly extra food budget"
                    optional
                    integerOnly
                    value={budgetInput}
                    onValueChange={setBudgetInput}
                    unit="INR"
                    placeholder="e.g. 2500"
                    error={fieldErrors.monthlyFoodBudgetInr}
                  />

                  {(
                    [
                      {
                        label: "Do you live in a PG or hostel?",
                        value: livesInHostelOrPg,
                        setValue: setLivesInHostelOrPg,
                      },
                      {
                        label: "Do you have access to a fridge?",
                        value: hasFridge,
                        setValue: setHasFridge,
                      },
                      {
                        label: "Do you have a kettle or cooking access?",
                        value: hasKettleOrCooking,
                        setValue: setHasKettleOrCooking,
                      },
                    ] as const
                  ).map((item) => (
                    <fieldset key={item.label}>
                      <legend className="text-sm font-medium">{item.label}</legend>
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {(
                          [
                            { val: true, label: "Yes" },
                            { val: false, label: "No" },
                            { val: null, label: "Skip" },
                          ] as const
                        ).map((opt) => (
                          <Chip
                            key={opt.label}
                            selected={item.value === opt.val}
                            onClick={() => item.setValue(opt.val)}
                          >
                            {opt.label}
                          </Chip>
                        ))}
                      </div>
                    </fieldset>
                  ))}
                </>
              )}

              {submitError && (
                <div
                  role="alert"
                  className="rounded-[var(--radius-control)] border border-[var(--danger)]/35 bg-[var(--danger-soft)] p-3 text-sm text-[var(--danger)]"
                >
                  {submitError}
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2">
                {step > 1 ? (
                  <Button
                    variant="secondary"
                    disabled={submitting}
                    onClick={() => {
                      setFieldErrors({});
                      setSubmitError(null);
                      setStep((s) => s - 1);
                    }}
                  >
                    Back
                  </Button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  {step === 5 && (
                    <Button
                      variant="ghost"
                      disabled={submitting}
                      onClick={handleSkipOptional}
                    >
                      Skip
                    </Button>
                  )}
                  <Button type="submit" disabled={submitting}>
                    {submitting
                      ? "Calculating…"
                      : step === 5
                        ? submitError
                          ? "Retry"
                          : "Calculate my estimates"
                        : "Next"}
                  </Button>
                </div>
              </div>
            </form>
          )}

          {step === 6 && result && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl font-semibold">Your starting estimates</h1>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  These are tracking goals and rough estimates, not medical advice or a
                  prescription. You can adjust any target below.
                </p>
              </div>

              <div className="space-y-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium">
                      BMI: {result.assessment.bmi.bmi}
                      {result.assessment.bmi.label ? ` (${result.assessment.bmi.label})` : ""}
                    </div>
                    {result.assessment.bmi.limitationNote && (
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        {result.assessment.bmi.limitationNote}
                      </p>
                    )}
                    {result.assessment.bmi.asianThresholdNote && (
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        {result.assessment.bmi.asianThresholdNote}
                      </p>
                    )}
                  </div>
                  <Badge tone="accent">Calculated · estimate</Badge>
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      BMR:{" "}
                      {result.assessment.bmr.kind === "single"
                        ? `${result.assessment.bmr.value} ${result.assessment.bmr.unit}`
                        : `${result.assessment.bmr.min}–${result.assessment.bmr.max} ${result.assessment.bmr.unit}`}
                    </span>
                    <Badge tone="accent">Calculated · estimate</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {result.assessment.bmr.label}
                  </p>
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      TDEE:{" "}
                      {result.assessment.tdee.kind === "single"
                        ? `${result.assessment.tdee.value} ${result.assessment.tdee.unit}`
                        : `${result.assessment.tdee.min}–${result.assessment.tdee.max} ${result.assessment.tdee.unit}`}
                    </span>
                    <Badge tone="accent">Calculated · estimate</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {result.assessment.tdee.label}
                  </p>
                </div>
              </div>

              {result.assessment.energyTarget.suppressed && (
                <div
                  role="status"
                  className="rounded-[var(--radius-control)] border border-[var(--secondary)]/35 bg-[var(--secondary-soft)] p-3.5 text-sm text-[var(--text-primary)]"
                >
                  {result.assessment.energyTarget.message}
                </div>
              )}

              {result.startingTargets.suppressed && result.startingTargets.message && (
                <div
                  role="status"
                  className="rounded-[var(--radius-control)] border border-[var(--secondary)]/35 bg-[var(--secondary-soft)] p-3.5 text-sm text-[var(--text-primary)]"
                >
                  {result.startingTargets.message}
                </div>
              )}

              <div className="space-y-2.5">
                {(Object.keys(TARGET_META) as TargetKey[]).map((key) => {
                  const current = reviewTargets[key];
                  if (!current && !result.startingTargets.suppressed) {
                    return null;
                  }
                  const meta = TARGET_META[key];
                  const isEditing = editingKey === key;

                  return (
                    <div
                      key={key}
                      className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-medium">{meta.label}</div>
                          <div className="mt-0.5 text-base font-semibold text-[var(--accent-ink)]">
                            {current ? formatQuantity(current.value, current.unit) : "Not set"}
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {current && <Badge>{originLabel(current.origin)}</Badge>}
                            <Badge tone="accent">estimate</Badge>
                          </div>
                        </div>

                        {!isEditing && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => startEditing(key)}
                          >
                            {current ? "Edit" : "Set"}
                          </Button>
                        )}
                      </div>

                      {current?.note && !isEditing && (
                        <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                          {current.note}
                        </p>
                      )}

                      {isEditing && (
                        <div className="mt-3 space-y-2.5">
                          <NumberField
                            id={`review-target-${key}`}
                            label={meta.label}
                            value={editValueInput}
                            onValueChange={setEditValueInput}
                            unit={meta.unit}
                            error={editError ?? undefined}
                          />
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              disabled={savingTarget}
                              onClick={() => void saveTargetEdit(key)}
                            >
                              {savingTarget ? "Saving…" : "Save"}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={savingTarget}
                              onClick={() => setEditingKey(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <Button
                size="lg"
                className="w-full"
                onClick={() => navigate("/app", { replace: true })}
              >
                Continue to home
              </Button>
            </div>
          )}
        </Card>
      </div>
    </main>
  );
}

export default OnboardingWizard;
