import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BrandMark } from "../components/BrandMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { LanguageSwitcher, useI18n } from "../lib/i18n";
import {
  Badge,
  Button,
  Card,
  Chip,
  DateField,
  HelpGuideButton,
  NumberField,
  ProgressBar,
  TextField,
} from "../components/ui";
import {
  estimatePublicTargets,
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
  guestMode?: boolean;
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

type ReviewResultState = {
  assessment: OnboardingResponse["assessment"];
  startingTargets: OnboardingResponse["startingTargets"];
};

export function OnboardingWizard({
  existingProfile,
  onCompleted,
  guestMode = false,
}: OnboardingWizardProps) {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);

  const todayIso = todayIsoLocal();
  const minDobIso = `${new Date().getFullYear() - 120}-01-01`;

  // Step 1: About you — always start blank with demo watermarks (never prefill personal inputs)
  const [displayName, setDisplayName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [genderIdentity, setGenderIdentity] = useState("");
  const [sexForEquations, setSexForEquations] = useState<SexForEquations | "">("");

  // Step 2: Body — blank text boxes with neutral demo watermarks only
  const [heightUnit, setHeightUnit] = useState<"cm" | "ft">("cm");
  const [heightCmInput, setHeightCmInput] = useState("");
  const [heightFeet, setHeightFeet] = useState("");
  const [heightInches, setHeightInches] = useState("");
  const [weightKgInput, setWeightKgInput] = useState("");
  const [targetWeightKgInput, setTargetWeightKgInput] = useState("");
  const [waistCmInput, setWaistCmInput] = useState("");

  // Step 3: Activity & goal
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>("LIGHT");
  const [goalDirection, setGoalDirection] = useState<GoalDirection>("MAINTAIN");
  const [goals, setGoals] = useState<GoalTag[]>([]);

  // Step 4: Food
  const [dietType, setDietType] = useState<DietType>("VEGETARIAN");
  const [allergiesText, setAllergiesText] = useState("");
  const [foodsAvoidedText, setFoodsAvoidedText] = useState("");
  const [specialisedNeedsFlag, setSpecialisedNeedsFlag] = useState(false);

  // Step 5: Situation — hide monthly budget unless user explicitly opts into "limited budget"
  const { t, tr } = useI18n();
  const [hasLimitedBudget, setHasLimitedBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState("");
  const [livesInHostelOrPg, setLivesInHostelOrPg] = useState<boolean | null>(null);
  const [hasFridge, setHasFridge] = useState<boolean | null>(null);
  const [hasKettleOrCooking, setHasKettleOrCooking] = useState<boolean | null>(null);

  // Form errors & submission state
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Step 6: Review state from API
  const [result, setResult] = useState<ReviewResultState | null>(null);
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
    if (
      ft === null ||
      inc === null ||
      Number.isNaN(ft) ||
      Number.isNaN(inc) ||
      ft < 0 ||
      inc < 0 ||
      inc >= 12
    ) {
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
        displayName: guestMode && !displayName.trim() ? "Guest" : displayName,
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

      if (guestMode) {
        const preview = await estimatePublicTargets({
          dateOfBirth,
          timezone: "Asia/Kolkata",
          sexForEquations: sexForEquations === "" ? null : sexForEquations,
          heightCm,
          weightKg,
          activityLevel,
          goalDirection,
          goals,
          specialisedNeedsFlag,
        });

        const targetMap: Record<
          string,
          { value: number; unit: string; origin: TargetOrigin; note: string | null }
        > = {};
        for (const item of preview.startingTargets.targets) {
          targetMap[item.key] = {
            value: item.value,
            unit: item.unit,
            origin: item.origin,
            note: item.note,
          };
        }
        if (targetWeightKg !== null && !Number.isNaN(targetWeightKg)) {
          targetMap.WEIGHT_KG = {
            value: targetWeightKg,
            unit: "kg",
            origin: "USER_SET",
            note: "Preview only — sign in with Google to save your targets.",
          };
        }

        setResult(preview);
        setReviewTargets(targetMap);
        setStep(6);
        return;
      }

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
          : "Could not calculate your estimates. Please check your connection and try again."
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

    const meta = TARGET_META[key];
    if (guestMode) {
      setReviewTargets((prev) => ({
        ...prev,
        [key]: {
          value: parsed.data,
          unit: meta.unit,
          origin: "USER_SET",
          note: "Preview only — sign in with Google to save.",
        },
      }));
      setEditingKey(null);
      return;
    }

    setSavingTarget(true);
    setEditError(null);
    try {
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

  const localizedStepTitles = [
    tr("About you", "ನಿಮ್ಮ ಬಗ್ಗೆ", "आपके बारे में"),
    tr("Your body", "ನಿಮ್ಮ ದೇಹ", "आपका शरीर"),
    tr("Activity & goal", "ಚಟುವಟಿಕೆ ಮತ್ತು ಗುರಿ", "गतिविधि और लक्ष्य"),
    tr("Food preferences", "ಆಹಾರ ಆದ್ಯತೆಗಳು", "आहार प्राथमिकताएँ"),
    tr("Your situation", "ನಿಮ್ಮ ಪರಿಸ್ಥಿತಿ", "आपकी स्थिति"),
    tr("Review estimates", "ಅಂದಾಜು ಪರಿಶೀಲಿಸಿ", "अनुमान समीक्षा"),
  ];

  return (
    <main className="min-h-dvh bg-[var(--bg-canvas)] px-4 py-6 text-[var(--text-primary)]">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <BrandMark size="sm" />
            <span className="font-display text-base font-semibold tracking-tight">
              {t("brand.name")}
            </span>
            {guestMode && (
              <Badge tone="neutral">
                {tr("Guest estimator", "ಅತಿಥಿ ಕ್ಯಾಲ್ಕುಲೇಟರ್", "अतिथि कैलकुलेटर")}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            {guestMode && (
              <Link
                to="/app"
                className="text-xs font-medium text-[var(--accent-ink)] hover:underline"
              >
                {t("auth.backToPreview")}
              </Link>
            )}
            <ThemeToggle />
          </div>
        </div>

        <div className="mb-5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
            <span>
              {tr(
                `Step ${step} of ${TOTAL_STEPS}`,
                `ಹಂತ ${step} / ${TOTAL_STEPS}`,
                `चरण ${step} / ${TOTAL_STEPS}`
              )}
            </span>
            <span>{localizedStepTitles[step - 1] ?? STEP_TITLES[step - 1]}</span>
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
                    <h1 className="text-xl font-semibold">
                      {tr("About you", "ನಿಮ್ಮ ಬಗ್ಗೆ", "आपके बारे में")}
                    </h1>
                    <p className="mt-1 text-sm text-[var(--text-secondary)]">
                      {guestMode
                        ? tr(
                            "Try the calculator without signing in. Nothing is saved until you sign in with Google.",
                            "ಸೈನ್ ಇನ್ ಇಲ್ಲದೆ ಕ್ಯಾಲ್ಕುಲೇಟರ್ ಪ್ರಯತ್ನಿಸಿ. ನೀವು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡುವವರೆಗೆ ಏನನ್ನೂ ಉಳಿಸಲಾಗುವುದಿಲ್ಲ.",
                            "बिना साइन इन के कैलकुलेटर आज़माएँ। Google से साइन इन करने से पहले कुछ भी सहेजा नहीं जाता।"
                          )
                        : tr(
                            "Enter your details so we can calculate your starting energy, protein, and hydration estimates.",
                            "ನಿಮ್ಮ ಆರಂಭಿಕ ಶಕ್ತಿ, ಪ್ರೋಟೀನ್ ಮತ್ತು ನೀರಿನ ಅಂದಾಜುಗಳನ್ನು ಲೆಕ್ಕಾಚಾರ ಮಾಡಲು ನಿಮ್ಮ ವಿವರಗಳನ್ನು ನಮೂದಿಸಿ.",
                            "अपने शुरुआती ऊर्जा, प्रोटीन और पानी के अनुमान निकालने के लिए अपना विवरण दर्ज करें।"
                          )}
                    </p>
                  </div>

                  <TextField
                    id="displayName"
                    label={tr("Your name", "ನಿಮ್ಮ ಹೆಸರು", "आपका नाम")}
                    optional={guestMode}
                    placeholder={tr("e.g. Your name", "ಉದಾ. ನಿಮ್ಮ ಹೆಸರು", "उदा. आपका नाम")}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    error={fieldErrors.displayName}
                  />

                  <DateField
                    id="dateOfBirth"
                    label={tr("Date of birth", "ಜನ್ಮ ದಿನಾಂಕ", "जन्म तिथि")}
                    min={minDobIso}
                    max={todayIso}
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    readablePreview={calcAgeDisplay(dateOfBirth)}
                    error={fieldErrors.dateOfBirth}
                  />

                  <TextField
                    id="genderIdentity"
                    label={tr("Gender identity", "ಲಿಂಗ ಗುರುತು", "लिंग पहचान")}
                    optional
                    placeholder={tr("e.g. Woman, Man, Non-binary", "ಉದಾ. ಮಹಿಳೆ, ಪುರುಷ", "उदा. महिला, पुरुष")}
                    value={genderIdentity}
                    onChange={(e) => setGenderIdentity(e.target.value)}
                  />

                  <fieldset>
                    <legend className="text-sm font-medium">
                      {tr(
                        "Sex used for energy equations",
                        "ಶಕ್ತಿ ಲೆಕ್ಕಾಚಾರಕ್ಕೆ ಬಳಸುವ ಲಿಂಗ",
                        "ऊर्जा समीकरण के लिए लिंग"
                      )}{" "}
                      <span className="font-normal text-[var(--text-muted)]">
                        ({t("common.optional")})
                      </span>
                    </legend>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {tr(
                        'Used only for the Mifflin-St Jeor energy equation; choosing "Prefer not to say" gives an estimate range instead.',
                        'Mifflin-St Jeor ಶಕ್ತಿ ಲೆಕ್ಕಾಚಾರಕ್ಕೆ ಮಾತ್ರ ಬಳಸಲಾಗುತ್ತದೆ; "ಹೇಳಲು ಇಚ್ಛಿಸುವುದಿಲ್ಲ" ಆಯ್ಕೆ ಮಾಡಿದರೆ ಅಂದಾಜು ವ್ಯಾಪ್ತಿ ತೋರಿಸಲಾಗುತ್ತದೆ.',
                        'केवल Mifflin-St Jeor ऊर्जा समीकरण के लिए; "नहीं बताना चाहते" चुनने पर अनुमान सीमा दी जाती है।'
                      )}
                    </p>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {(
                        [
                          { value: "FEMALE", label: tr("Female", "ಮಹಿಳೆ", "महिला") },
                          { value: "MALE", label: tr("Male", "ಪುರುಷ", "पुरुष") },
                          { value: "", label: tr("Prefer not to say", "ಹೇಳಲು ಇಚ್ಛಿಸಲ್ಲ", "नहीं बताना") },
                        ] as const
                      ).map((opt) => (
                        <Chip
                          key={opt.value || "skip"}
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
                    <h1 className="text-xl font-semibold">
                      {tr("Body measurements", "ದೇಹದ ಅಳತೆಗಳು", "शरीर के माप")}
                    </h1>
                    <p className="mt-1 text-sm text-[var(--text-secondary)]">
                      {tr(
                        "Used only to calculate rough starting energy and protein estimates.",
                        "ಆರಂಭಿಕ ಶಕ್ತಿ ಮತ್ತು ಪ್ರೋಟೀನ್ ಅಂದಾಜುಗಳನ್ನು ಲೆಕ್ಕಾಚಾರ ಮಾಡಲು ಮಾತ್ರ ಬಳಸಲಾಗುತ್ತದೆ.",
                        "केवल शुरुआती ऊर्जा और प्रोटीन अनुमान निकालने के लिए उपयोग किया जाता है।"
                      )}
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">{tr("Height", "ಎತ್ತರ", "ऊँचाई")}</span>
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
                          label={tr("Height in centimetres", "ಸೆಂಟಿಮೀಟರ್‌ಗಳಲ್ಲಿ ಎತ್ತರ", "सेंटीमीटर में ऊँचाई")}
                          value={heightCmInput}
                          onValueChange={setHeightCmInput}
                          unit="cm"
                          placeholder="e.g. 168"
                          error={fieldErrors.heightCm}
                        />
                      </div>
                    ) : (
                      <div className="mt-1.5 space-y-1.5">
                        <div className="grid grid-cols-2 gap-3">
                          <NumberField
                            id="heightFeet"
                            label={tr("Feet", "ಅಡಿ", "फीट")}
                            integerOnly
                            value={heightFeet}
                            onValueChange={setHeightFeet}
                            unit="ft"
                            placeholder="e.g. 5"
                          />
                          <NumberField
                            id="heightInches"
                            label={tr("Inches", "ಇಂಚು", "इंच")}
                            integerOnly
                            value={heightInches}
                            onValueChange={setHeightInches}
                            unit="in"
                            placeholder="e.g. 7"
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
                    label={tr("Current weight", "ಪ್ರಸ್ತುತ ತೂಕ", "वर्तमान वज़न")}
                    value={weightKgInput}
                    onValueChange={setWeightKgInput}
                    unit="kg"
                    placeholder="e.g. 65"
                    error={fieldErrors.weightKg}
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <NumberField
                      id="targetWeightKg"
                      label={tr("Target weight", "ಗುರಿ ತೂಕ", "लक्ष्य वज़न")}
                      optional
                      value={targetWeightKgInput}
                      onValueChange={setTargetWeightKgInput}
                      unit="kg"
                      placeholder="e.g. 70"
                      error={fieldErrors.targetWeightKg}
                    />
                    <NumberField
                      id="waistCm"
                      label={tr("Waist", "ಸೊಂಟ", "कमर")}
                      optional
                      value={waistCmInput}
                      onValueChange={setWaistCmInput}
                      unit="cm"
                      placeholder="e.g. 80"
                      error={fieldErrors.waistCm}
                    />
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <div>
                    <h1 className="text-xl font-semibold">
                      {tr("Activity & goal", "ಚಟುವಟಿಕೆ ಮತ್ತು ಗುರಿ", "गतिविधि और लक्ष्य")}
                    </h1>
                    <p className="mt-1 text-sm text-[var(--text-secondary)]">
                      {tr(
                        "Pick what matches your typical week — your daily energy, protein, and water estimates adjust automatically.",
                        "ನಿಮ್ಮ ಸಾಮಾನ್ಯ ವಾರಕ್ಕೆ ಹೊಂದುವ ಆಯ್ಕೆಯನ್ನು ಆರಿಸಿ — ನಿಮ್ಮ ಶಕ್ತಿ, ಪ್ರೋಟೀನ್ ಮತ್ತು ನೀರಿನ ಅಂದಾಜುಗಳು ತಾನಾಗಿಯೇ ಹೊಂದಿಕೊಳ್ಳುತ್ತವೆ.",
                        "अपने सामान्य सप्ताह के अनुसार चुनें — आपके ऊर्जा, प्रोटीन और पानी के अनुमान अपने आप समायोजित हो जाएँगे।"
                      )}
                    </p>
                  </div>

                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">
                      {tr("Daily activity level", "ದೈನಂದಿನ ಚಟುವಟಿಕೆಯ ಮಟ್ಟ", "दैनिक गतिविधि स्तर")}
                    </legend>
                    {ACTIVITY_OPTIONS.map((opt) => {
                      const selected = activityLevel === opt.value;
                      const localizedTitle =
                        opt.value === "SEDENTARY"
                          ? tr("Sedentary", "ಕಡಿಮೆ ಚಟುವಟಿಕೆ", "कम सक्रिय")
                          : opt.value === "LIGHT"
                            ? tr("Lightly active", "ಲಘು ಚಟುವಟಿಕೆ", "हल्का सक्रिय")
                            : opt.value === "MODERATE"
                              ? tr("Moderately active", "ಮಧ್ಯಮ ಚಟುವಟಿಕೆ", "मध्यम सक्रिय")
                              : opt.value === "VERY"
                                ? tr("Very active", "ಹೆಚ್ಚು ಸಕ್ರಿಯ", "अत्यधिक सक्रिय")
                                : tr("Extra active", "ಅತಿ ಹೆಚ್ಚು ಸಕ್ರಿಯ", "अति सक्रिय");
                      const localizedExample =
                        opt.value === "SEDENTARY"
                          ? tr(
                              opt.example,
                              "ಹೆಚ್ಚಾಗಿ ಕುಳಿತುಕೊಳ್ಳುವ ಕೆಲಸ, ಕಾಲೇಜು ತರಗತಿಗಳು, ಸಣ್ಣ ನಡಿಗೆ ಮಾತ್ರ",
                              "अधिकतर बैठकर काम या पढ़ाई, केवल हल्की सैर"
                            )
                          : opt.value === "LIGHT"
                            ? tr(
                                opt.example,
                                "ಕ್ಯಾಂಪಸ್ ನಡಿಗೆ ಅಥವಾ ವಾರಕ್ಕೆ 1–3 ದಿನ ಲಘು ವ್ಯಾಯಾಮ",
                                "कैंपस/ऑफ़िस में चलना या सप्ताह में 1–3 दिन हल्का व्यायाम"
                              )
                            : opt.value === "MODERATE"
                              ? tr(
                                  opt.example,
                                  "ವೇಗದ ನಡಿಗೆ, ಕ್ರೀಡೆ ಅಥವಾ ವಾರಕ್ಕೆ 3–5 ದಿನ ವ್ಯಾಯಾಮ",
                                  "तेज़ चलना, खेल या सप्ताह में 3–5 दिन वर्कआउट"
                                )
                              : opt.value === "VERY"
                                ? tr(
                                    opt.example,
                                    "ವಾರಕ್ಕೆ 6–7 ದಿನ ಕಠಿಣ ಜಿಮ್ ತರಬೇತಿ ಅಥವಾ ದೈಹಿಕ ಕೆಲಸ",
                                    "सप्ताह में 6–7 दिन कठिन जिम या शारीरिक प्रशिक्षण"
                                  )
                                : tr(
                                    opt.example,
                                    "ದಿನಕ್ಕೆ ಎರಡು ಬಾರಿ ಕಠಿಣ ತರಬೇತಿ ಅಥವಾ ಅತಿ ಶ್ರಮದ ಕೆಲಸ",
                                    "दिन में दो बार प्रशिक्षण या बहुत कठिन शारीरिक कार्य"
                                  );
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
                          <div className="text-sm font-medium">{localizedTitle}</div>
                          <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                            {localizedExample}
                          </div>
                        </button>
                      );
                    })}
                  </fieldset>

                  <fieldset>
                    <legend className="text-sm font-medium">
                      {tr("Weight direction", "ತೂಕದ ಗುರಿ", "वज़न का लक्ष्य")}
                    </legend>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {(
                        [
                          { value: "GAIN", label: tr("Gain", "ಹೆಚ್ಚಿಸಿ", "बढ़ाना") },
                          { value: "MAINTAIN", label: tr("Maintain", "ಕಾಪಾಡಿ", "बनाए रखना") },
                          { value: "LOSE", label: tr("Lose", "ಇಳಿಸಿ", "घटाना") },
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
                      {tr("What matters most to you?", "ನಿಮಗೆ ಯಾವುದು ಮುಖ್ಯ?", "आपके लिए सबसे ज़रूरी क्या है?")}{" "}
                      <span className="font-normal text-[var(--text-muted)]">
                        ({t("common.optional")})
                      </span>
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
                          {tag.value === "CONSISTENT_ROUTINE"
                            ? tr("Consistent routine", "ಸ್ಥಿರ ದಿನಚರಿ", "नियमित दिनचर्या")
                            : tag.value === "BUILD_MUSCLE"
                              ? tr("Build strength / muscle", "ಶಕ್ತಿ / ಸ್ನಾಯು ಬೆಳವಣಿಗೆ", "ताकत / मांसपेशी बढ़ाना")
                              : tag.value === "IMPROVE_ENERGY"
                                ? tr("Steady daily energy", "ಸ್ಥಿರ ದೈನಂದಿನ ಶಕ್ತಿ", "संतुलित दैनिक ऊर्जा")
                                : tag.value === "BETTER_DIGESTION"
                                  ? tr("Better digestion", "ಉತ್ತಮ ಜೀರ್ಣಕ್ರಿಯೆ", "बेहतर पाचन")
                                  : tag.value === "WEIGHT_MANAGEMENT"
                                    ? tr("Weight management", "ತೂಕ ನಿರ್ವಹಣೆ", "वज़न प्रबंधन")
                                    : tag.value === "HYDRATION"
                                      ? tr("Better hydration", "ಉತ್ತಮ ನೀರಿನ ಸೇವನೆ", "बेहतर हाइड्रेशन")
                                      : tr("General fitness", "ಸಾಮಾನ್ಯ ಫಿಟ್‌ನೆಸ್", "सामान्य फिटनेस")}
                        </Chip>
                      ))}
                    </div>
                  </fieldset>
                </>
              )}

              {step === 4 && (
                <>
                  <div>
                    <h1 className="text-xl font-semibold">
                      {tr("Food & preferences", "ಆಹಾರ ಮತ್ತು ಆದ್ಯತೆಗಳು", "आहार और प्राथमिकताएँ")}
                    </h1>
                    <p className="mt-1 text-sm text-[var(--text-secondary)]">
                      {tr(
                        "Helps keep meal ideas practical for what you actually eat.",
                        "ನೀವು ನಿಜವಾಗಿ ತಿನ್ನುವ ಆಹಾರಕ್ಕೆ ತಕ್ಕ ಪ್ರಾಯೋಗಿಕ ಸಲಹೆಗಳನ್ನು ನೀಡಲು ಸಹಾಯ ಮಾಡುತ್ತದೆ.",
                        "आप जो वास्तव में खाते हैं, उसके अनुसार व्यावहारिक भोजन सुझाव देने में मदद करता है।"
                      )}
                    </p>
                  </div>

                  <fieldset>
                    <legend className="text-sm font-medium">
                      {tr("Diet type", "ಆಹಾರದ ಪ್ರಕಾರ", "आहार प्रकार")}
                    </legend>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {DIET_OPTIONS.map((opt) => (
                        <Chip
                          key={opt.value}
                          selected={dietType === opt.value}
                          onClick={() => setDietType(opt.value)}
                        >
                          {opt.value === "VEGETARIAN"
                            ? tr("Vegetarian", "ಸಸ್ಯಾಹಾರಿ", "शाकाहारी")
                            : opt.value === "EGGETARIAN"
                              ? tr("Eggetarian", "ಮೊಟ್ಟೆ ಸೇವಿಸುವವರು", "एगेटेरियन")
                              : opt.value === "NON_VEGETARIAN"
                                ? tr("Non-vegetarian", "ಮಾಂಸಾಹಾರಿ", "मांसाहारी")
                                : opt.value === "VEGAN"
                                  ? tr("Vegan", "ವೀಗನ್", "वीगन")
                                  : tr("Other", "ಇತರೆ", "अन्य")}
                        </Chip>
                      ))}
                    </div>
                  </fieldset>

                  <TextField
                    id="allergies"
                    label={tr("Allergies", "ಅಲರ್ಜಿಗಳು", "एलर्जी")}
                    optional
                    hint={tr("Comma-separated", "ಕಾಮಾ ಬಳಸಿ ಬೇರ್ಪಡಿಸಿ", "कॉमा से अलग करें")}
                    placeholder="e.g. peanuts, shellfish"
                    value={allergiesText}
                    onChange={(e) => setAllergiesText(e.target.value)}
                  />

                  <TextField
                    id="foodsAvoided"
                    label={tr("Foods avoided", "ತಪ್ಪಿಸುವ ಆಹಾರಗಳು", "जिन खाद्य पदार्थों से बचते हैं")}
                    optional
                    hint={tr("Comma-separated", "ಕಾಮಾ ಬಳಸಿ ಬೇರ್ಪಡಿಸಿ", "कॉमा से अलग करें")}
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
                        {tr(
                          "I have a medical condition, am pregnant, or follow a doctor-advised diet.",
                          "ನನಗೆ ವೈದ್ಯಕೀಯ ಸ್ಥಿತಿ ಇದೆ, ಗರ್ಭಿಣಿಯಾಗಿದ್ದೇನೆ ಅಥವಾ ವೈದ್ಯರು ಸೂಚಿಸಿದ ಆಹಾರ ಪದ್ಧತಿ ಅನುಸರಿಸುತ್ತೇನೆ.",
                          "मुझे कोई चिकित्सा स्थिति है, मैं गर्भवती हूँ या डॉक्टर द्वारा सुझाया गया आहार लेती/लेता हूँ।"
                        )}
                        <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
                          {tr(
                            "We only store yes/no — never any medical details.",
                            "ನಾವು ಹೌದು/ಇಲ್ಲ ಮಾತ್ರ ಉಳಿಸುತ್ತೇವೆ — ಯಾವುದೇ ವೈದ್ಯಕೀಯ ವಿವರಗಳಲ್ಲ.",
                            "हम केवल हाँ/नहीं सहेजते हैं — कोई चिकित्सा विवरण नहीं।"
                          )}
                        </span>
                      </span>
                    </label>
                  </div>
                </>
              )}

              {step === 5 && (
                <>
                  <div>
                    <h1 className="text-xl font-semibold">
                      {tr("Your situation", "ನಿಮ್ಮ ಪರಿಸ್ಥಿತಿ", "आपकी स्थिति")}
                    </h1>
                    <p className="mt-1 text-sm text-[var(--text-secondary)]">
                      {tr(
                        "Optional context for PG/hostel living and budget-friendly suggestions.",
                        "ಪಿಜಿ/ಹಾಸ್ಟೆಲ್ ವಾಸ ಮತ್ತು ಬಜೆಟ್-ಸ್ನೇಹಿ ಸಲಹೆಗಳಿಗಾಗಿ ಐಚ್ಛಿಕ ಮಾಹಿತಿ.",
                        "पीजी/हॉस्टल जीवन और बजट-अनुकूल सुझावों के लिए वैकल्पिक जानकारी।"
                      )}
                    </p>
                  </div>

                  <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3.5 space-y-3">
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={hasLimitedBudget}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setHasLimitedBudget(checked);
                          if (!checked) setBudgetInput("");
                        }}
                        className="mt-0.5 h-5 w-5 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                      />
                      <span className="text-sm font-medium text-[var(--text-primary)]">
                        {t("onboarding.limitedBudgetToggle")}
                        <span className="mt-0.5 block text-xs font-normal text-[var(--text-secondary)]">
                          {t("onboarding.limitedBudgetHint")}
                        </span>
                      </span>
                    </label>

                    {hasLimitedBudget && (
                      <NumberField
                        id="budgetInr"
                        label={t("onboarding.monthlyBudgetLabel")}
                        optional
                        integerOnly
                        value={budgetInput}
                        onValueChange={setBudgetInput}
                        unit="₹"
                        placeholder={t("onboarding.monthlyBudgetPlaceholder")}
                        hint={t("onboarding.monthlyBudgetHelp")}
                        error={fieldErrors.monthlyFoodBudgetInr}
                      />
                    )}
                  </div>

                  {(
                    [
                      {
                        label: tr(
                          "Do you live in a PG or hostel?",
                          "ನೀವು ಪಿಜಿ ಅಥವಾ ಹಾಸ್ಟೆಲ್‌ನಲ್ಲಿ ವಾಸಿಸುತ್ತಿದ್ದೀರಾ?",
                          "क्या आप पीजी या हॉस्टल में रहते हैं?"
                        ),
                        value: livesInHostelOrPg,
                        setValue: setLivesInHostelOrPg,
                      },
                      {
                        label: tr(
                          "Do you have access to a fridge?",
                          "ನಿಮಗೆ ಫ್ರಿಡ್ಜ್ ಸೌಲಭ್ಯವಿದೆಯೇ?",
                          "क्या आपके पास फ़्रिज की सुविधा है?"
                        ),
                        value: hasFridge,
                        setValue: setHasFridge,
                      },
                      {
                        label: tr(
                          "Do you have a kettle or cooking access?",
                          "ನಿಮಗೆ ಕೆಟಲ್ ಅಥವಾ ಅಡುಗೆ ಸೌಲಭ್ಯವಿದೆಯೇ?",
                          "क्या आपके पास केटल या खाना पकाने की सुविधा है?"
                        ),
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
                            { val: true, label: tr("Yes", "ಹೌದು", "हाँ") },
                            { val: false, label: tr("No", "ಇಲ್ಲ", "नहीं") },
                            { val: null, label: tr("Skip", "ಬಿಡಿ", "छोड़ें") },
                          ] as const
                        ).map((opt) => (
                          <Chip
                            key={String(opt.val)}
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
                    {tr("Back", "ಹಿಂದೆ", "पीछे")}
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
                      {tr("Skip", "ಬಿಡಿ", "छोड़ें")}
                    </Button>
                  )}
                  <Button type="submit" disabled={submitting}>
                    {submitting
                      ? tr("Calculating…", "ಲೆಕ್ಕಾಚಾರ ಮಾಡಲಾಗುತ್ತಿದೆ…", "गणना हो रही है…")
                      : step === 5
                        ? submitError
                          ? tr("Retry", "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ", "पुनः प्रयास करें")
                          : tr("Calculate my estimates", "ನನ್ನ ಅಂದಾಜು ಲೆಕ್ಕಾಚಾರ ಮಾಡಿ", "मेरे अनुमान निकालें")
                        : tr("Next", "ಮುಂದೆ", "आगे")}
                  </Button>
                </div>
              </div>
            </form>
          )}

          {step === 6 && result && (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h1 className="text-xl font-semibold">
                    {tr("Your starting estimates", "ನಿಮ್ಮ ಆರಂಭಿಕ ಅಂದಾಜುಗಳು", "आपके शुरुआती अनुमान")}
                  </h1>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {tr(
                      "These are tracking goals and rough estimates, not medical advice or a prescription. You can adjust any target below.",
                      "ಇವು ಟ್ರ್ಯಾಕಿಂಗ್ ಗುರಿಗಳು ಮತ್ತು ಅಂದಾಜುಗಳಷ್ಟೇ, ವೈದ್ಯಕೀಯ ಸಲಹೆಯಲ್ಲ. ಕೆಳಗಿನ ಯಾವುದೇ ಗುರಿಯನ್ನು ನೀವು ಬದಲಾಯಿಸಬಹುದು.",
                      "ये केवल ट्रैकिंग लक्ष्य और अनुमान हैं, चिकित्सा सलाह नहीं। आप नीचे कोई भी लक्ष्य बदल सकते हैं।"
                    )}
                  </p>
                </div>
                <HelpGuideButton
                  ariaLabel="How these nutrition estimates are calculated"
                  title="How your targets are calculated"
                  intro="Dinachari combines ICMR-NIN 2024 baseline references with sports nutrition consensus ranges (ACSM / ISSN) for active people."
                  sections={[
                    {
                      heading: "Daily Protein (0.83–1.8 g/kg/day)",
                      steps: [
                        "Sedentary adults start at the ICMR-NIN 2024 minimum RDA of 0.83 g/kg/day.",
                        "Lightly active (1.1 g/kg) and Moderately active (1.4 g/kg) scale up — plus +0.2 g/kg if you selected Build strength / muscle.",
                        "Very active / regular gym training starts at 1.6 g/kg/day (1.7 g/kg while losing weight to help retain muscle), and Extra active goes up to 1.8 g/kg/day.",
                        "For BMI ≥ 30, protein uses an adjusted reference weight so targets stay realistic.",
                      ],
                    },
                    {
                      heading: "Daily Energy & Hydration",
                      steps: [
                        "BMR uses the Mifflin-St Jeor equation multiplied by your activity factor for TDEE.",
                        "Gain adds +250 kcal/day and Lose subtracts 300 kcal/day (capped to gentle pace).",
                        "Water scales with activity (2,000 ml sedentary, 2,500 ml light/moderate, 3,000 ml very/extra active).",
                      ],
                      note: "You can edit any target anytime in Settings → Targets.",
                    },
                  ]}
                />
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

              {guestMode ? (
                <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
                  <a
                    href="/api/auth/google"
                    className="flex min-h-[48px] w-full items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 text-sm font-medium text-white shadow-sm transition hover:bg-[var(--accent-hover)]"
                  >
                    {tr(
                      "Sign in with Google to save & start logging",
                      "ಉಳಿಸಲು ಮತ್ತು ಲಾಗಿಂಗ್ ಪ್ರಾರಂಭಿಸಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ",
                      "सहेजने और लॉगिंग शुरू करने के लिए Google से साइन इन करें"
                    )}
                  </a>
                  <Button
                    variant="secondary"
                    size="md"
                    className="w-full"
                    onClick={() => navigate("/app")}
                  >
                    {t("auth.continueGuest")}
                  </Button>
                </div>
              ) : (
                <Button
                  size="lg"
                  className="w-full"
                  onClick={() => navigate("/app", { replace: true })}
                >
                  {tr("Continue to home", "ಮುಖಪುಟಕ್ಕೆ ಮುಂದುವರಿಯಿರಿ", "होम पर आगे बढ़ें")}
                </Button>
              )}
            </div>
          )}
        </Card>
      </div>
    </main>
  );
}

export default OnboardingWizard;

