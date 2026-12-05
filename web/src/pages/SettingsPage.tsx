import { Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { NotificationSettingsSection } from "../components/NotificationSettingsSection";
import { ThemeSelector } from "../components/ThemeToggle";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  HelpGuideButton,
  NumberField,
  SelectField,
  Sheet,
  Skeleton,
  TextField,
} from "../components/ui";
import {
  cleanupAccountData,
  deleteAccount,
  exportAccountData,
  fetchHealthSummary,
  fetchProfile,
  fetchTargets,
  restoreAccountBackup,
  updateProfile,
  updateTarget,
  type AccountCleanupTarget,
  type AuthUser,
  type BackupRestorePreviewResponse,
  type BackupRestoreResultResponse,
  type NutritionTargetRow,
  type TargetKey,
  type UserProfile,
} from "../lib/api";
import { formatQuantity, parseDecimalInput, todayIsoLocal } from "../lib/format";
import { LanguageSwitcher, useI18n } from "../lib/i18n";
import {
  targetEditValueSchema,
  type ActivityLevel,
  type DietType,
  type GoalDirection,
} from "../lib/onboardingSchema";
import { originLabel, TARGET_META } from "./OnboardingWizard";

interface SettingsPageProps {
  user: AuthUser;
  onUserUpdated?: (patch: Partial<AuthUser>) => void;
  onLogout: () => void;
  loggingOut: boolean;
}

const DIET_OPTIONS: Array<{ value: DietType; label: string }> = [
  { value: "VEGETARIAN", label: "Vegetarian" },
  { value: "EGGETARIAN", label: "Eggetarian" },
  { value: "NON_VEGETARIAN", label: "Non-vegetarian" },
  { value: "VEGAN", label: "Vegan" },
  { value: "OTHER", label: "Other" },
];

const ACTIVITY_OPTIONS: Array<{ value: ActivityLevel; label: string }> = [
  { value: "SEDENTARY", label: "Sedentary (desk/study)" },
  { value: "LIGHT", label: "Lightly active" },
  { value: "MODERATE", label: "Moderately active" },
  { value: "VERY", label: "Very active" },
  { value: "EXTREME", label: "Extremely active" },
];

const GOAL_DIRECTION_OPTIONS: Array<{ value: GoalDirection; label: string }> = [
  { value: "GAIN", label: "Gradual weight gain" },
  { value: "MAINTAIN", label: "Maintain current weight" },
  { value: "LOSE", label: "Gradual weight loss" },
];

function parseCommaList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function SettingsPage({ user, onUserUpdated, onLogout, loggingOut }: SettingsPageProps) {
  // Profile & Living Setup (H9 / P02)
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const { t, tr } = useI18n();
  const [displayNameInput, setDisplayNameInput] = useState(user.name);
  const [heightInput, setHeightInput] = useState("");
  const [dietTypeInput, setDietTypeInput] = useState<DietType>("VEGETARIAN");
  const [activityLevelInput, setActivityLevelInput] = useState<ActivityLevel>("MODERATE");
  const [goalDirectionInput, setGoalDirectionInput] = useState<GoalDirection>("MAINTAIN");
  const [hasLimitedBudget, setHasLimitedBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState("");
  const [timezoneInput, setTimezoneInput] = useState("Asia/Kolkata");
  const [livesInPg, setLivesInPg] = useState(false);
  const [hasFridge, setHasFridge] = useState(false);
  const [hasKettle, setHasKettle] = useState(false);
  const [allergiesInput, setAllergiesInput] = useState("");
  const [foodsAvoidedInput, setFoodsAvoidedInput] = useState("");
  const [specialisedNeeds, setSpecialisedNeeds] = useState(false);
  const [recalculateTargets, setRecalculateTargets] = useState(false);

  // Targets
  const [targets, setTargets] = useState<Partial<Record<TargetKey, NutritionTargetRow>>>({});
  const [latestWeightKg, setLatestWeightKg] = useState<number | null>(null);
  const [loadingTargets, setLoadingTargets] = useState(true);
  const [targetsError, setTargetsError] = useState<string | null>(null);

  const [editingKey, setEditingKey] = useState<TargetKey | null>(null);
  const [editValueInput, setEditValueInput] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingTarget, setSavingTarget] = useState(false);

  // Data & Privacy (including P20 JSON Backup Preview & Restore)
  const [exportingData, setExportingData] = useState(false);
  const [privacyError, setPrivacyError] = useState<string | null>(null);
  const [restoreFileName, setRestoreFileName] = useState<string | null>(null);
  const [restorePayload, setRestorePayload] = useState<Record<string, unknown> | null>(null);
  const [restorePreview, setRestorePreview] = useState<BackupRestorePreviewResponse | null>(null);
  const [restoreResult, setRestoreResult] = useState<BackupRestoreResultResponse | null>(null);
  const [previewingRestore, setPreviewingRestore] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const restoreFileInputRef = useRef<HTMLInputElement | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [cleaningTarget, setCleaningTarget] = useState<AccountCleanupTarget | null>(null);
  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    setLoadingProfile(true);
    setProfileError(null);
    try {
      const { profile: p } = await fetchProfile();
      setProfile(p);
      setDisplayNameInput(user.name);
      setHeightInput(p.heightCm != null ? String(p.heightCm) : "");
      setDietTypeInput((p.dietType as DietType) ?? "VEGETARIAN");
      setActivityLevelInput((p.activityLevel as ActivityLevel) ?? "MODERATE");
      setGoalDirectionInput((p.goalDirection as GoalDirection) ?? "MAINTAIN");
      setHasLimitedBudget(p.monthlyFoodBudgetInr != null);
      setBudgetInput(p.monthlyFoodBudgetInr != null ? String(p.monthlyFoodBudgetInr) : "");
      setTimezoneInput(p.timezone || "Asia/Kolkata");
      setLivesInPg(Boolean(p.livesInHostelOrPg));
      setHasFridge(Boolean(p.hasFridge));
      setHasKettle(Boolean(p.hasKettleOrCooking));
      setAllergiesInput((p.allergies ?? []).join(", "));
      setFoodsAvoidedInput((p.foodsAvoided ?? []).join(", "));
      setSpecialisedNeeds(Boolean(p.specialisedNeedsFlag));
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Could not load profile");
    } finally {
      setLoadingProfile(false);
    }
  }, [user.name]);

  const loadTargets = useCallback(async () => {
    setLoadingTargets(true);
    setTargetsError(null);
    try {
      const data = await fetchTargets();
      setTargets(data.current);
    } catch (err) {
      setTargetsError(err instanceof Error ? err.message : "Could not load targets");
    } finally {
      setLoadingTargets(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
    void loadTargets();
    void fetchHealthSummary()
      .then((res) => setLatestWeightKg(res.latestWeightKg))
      .catch(() => {});
  }, [loadProfile, loadTargets]);

  async function handleSaveProfile() {
    setProfileError(null);
    setProfileSavedMsg(null);

    const trimmedName = displayNameInput.trim();
    if (!trimmedName) {
      setProfileError("Display name cannot be empty.");
      return;
    }

    const parsedHeight = heightInput.trim() ? parseDecimalInput(heightInput) : undefined;
    if (
      parsedHeight !== undefined &&
      (parsedHeight === null || Number.isNaN(parsedHeight) || parsedHeight < 80 || parsedHeight > 250)
    ) {
      setProfileError("Height must be between 80 and 250 cm.");
      return;
    }

    const parsedBudget = budgetInput.trim() ? parseDecimalInput(budgetInput) : null;
    if (
      parsedBudget !== null &&
      (Number.isNaN(parsedBudget) || parsedBudget < 0 || parsedBudget > 1_000_000)
    ) {
      setProfileError("Monthly food budget cannot be negative (max ₹10,00,000).");
      return;
    }

    setSavingProfile(true);
    try {
      const res = await updateProfile({
        displayName: trimmedName,
        ...(parsedHeight !== undefined ? { heightCm: parsedHeight } : {}),
        dietType: dietTypeInput,
        activityLevel: activityLevelInput,
        goalDirection: goalDirectionInput,
        monthlyFoodBudgetInr: parsedBudget !== null ? Math.round(parsedBudget) : null,
        timezone: timezoneInput.trim() || "Asia/Kolkata",
        livesInHostelOrPg: livesInPg,
        hasFridge,
        hasKettleOrCooking: hasKettle,
        allergies: parseCommaList(allergiesInput),
        foodsAvoided: parseCommaList(foodsAvoidedInput),
        specialisedNeedsFlag: specialisedNeeds,
        recalculateTargets,
      });

      setProfile(res.profile);
      onUserUpdated?.({ name: res.displayName });

      if (res.recalculation) {
        await loadTargets();
        const updatedCount = res.recalculation.updatedTargetKeys.length;
        const keptCount = res.recalculation.skippedUserSetKeys.length;
        setProfileSavedMsg(
          `Saved profile. Recalculated ${updatedCount} suggested target(s)${
            keptCount > 0 ? ` and preserved ${keptCount} custom target(s)` : ""
          }.`
        );
      } else {
        setProfileSavedMsg("Profile and living setup saved.");
      }
      setRecalculateTargets(false);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Could not save profile");
    } finally {
      setSavingProfile(false);
    }
  }

  function startEditing(key: TargetKey) {
    const existing = targets[key];
    setEditingKey(key);
    setEditValueInput(existing ? String(existing.value) : "");
    setEditError(null);
  }

  async function saveEdit(key: TargetKey) {
    const parsedNum = parseDecimalInput(editValueInput);
    const parsed = targetEditValueSchema.safeParse(parsedNum ?? Number.NaN);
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
        note: "Updated in Settings",
      });
      setTargets((prev) => ({ ...prev, [key]: target }));
      setEditingKey(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Could not save target");
    } finally {
      setSavingTarget(false);
    }
  }

  async function handleSelectBackupFile(file: File | null) {
    if (!file) return;
    setPrivacyError(null);
    setRestoreResult(null);
    setRestorePreview(null);
    setRestoreFileName(file.name);
    setPreviewingRestore(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(
          tr(
            "Invalid backup JSON file.",
            "ಅಮಾನ್ಯ ಬ್ಯಾಕಪ್ JSON ಫೈಲ್.",
            "अमान्य बैकअप JSON फ़ाइल।"
          )
        );
      }
      const res = await restoreAccountBackup(parsed, "preview");
      if (res.mode === "preview") {
        setRestorePayload(parsed);
        setRestorePreview(res);
      }
    } catch (err) {
      setRestorePayload(null);
      setPrivacyError(
        err instanceof Error
          ? err.message
          : tr("Could not preview backup file.", "ಬ್ಯಾಕಪ್ ಫೈಲ್ ಪೂರ್ವವೀಕ್ಷಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.", "बैकअप फ़ाइल का पूर्वावलोकन नहीं हो सका।")
      );
    } finally {
      setPreviewingRestore(false);
      if (restoreFileInputRef.current) restoreFileInputRef.current.value = "";
    }
  }

  async function handleConfirmBackupRestore() {
    if (!restorePayload) return;
    setPrivacyError(null);
    setRestoringBackup(true);
    try {
      const res = await restoreAccountBackup(restorePayload, "restore");
      if (res.mode === "restore") {
        setRestoreResult(res);
        setRestorePreview(null);
        setRestorePayload(null);
        await Promise.all([loadProfile(), loadTargets()]);
      }
    } catch (err) {
      setPrivacyError(
        err instanceof Error
          ? err.message
          : tr("Could not restore backup.", "ಬ್ಯಾಕಪ್ ಮರುಸ್ಥಾಪಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.", "बैकअप पुनर्स्थापित नहीं किया जा सका।")
      );
    } finally {
      setRestoringBackup(false);
    }
  }

  const targetKeys = Object.keys(TARGET_META) as TargetKey[];
  const setTargetKeys = targetKeys.filter((k) => Boolean(targets[k]) || editingKey === k);
  const unsetTargetKeys = targetKeys.filter((k) => !targets[k] && editingKey !== k);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("settings.title")}</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          {tr(
            "Manage your profile, daily targets, notifications, theme, and account.",
            "ನಿಮ್ಮ ಪ್ರೊಫೈಲ್, ದೈನಂದಿನ ಗುರಿಗಳು, ಸೂಚನೆಗಳು, ಥೀಮ್ ಮತ್ತು ಖಾತೆಯನ್ನು ನಿರ್ವಹಿಸಿ.",
            "अपनी प्रोफ़ाइल, दैनिक लक्ष्य, सूचनाएँ, थीम और खाता प्रबंधित करें।"
          )}
        </p>
      </div>

      {/* Section 1: Profile & Living Setup */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">{t("common.language")}</h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {t("settings.languageDesc")}
            </p>
          </div>
          <LanguageSwitcher />
        </div>
      </Card>

      <Card>
        <div>
          <h2 className="text-base font-semibold">
            {tr("Profile & Living Setup", "ಪ್ರೊಫೈಲ್ ಮತ್ತು ವಾಸದ ವ್ಯವಸ್ಥೆ", "प्रोफ़ाइल और रहने की व्यवस्था")}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {tr(
              "Update your preferences anytime without redoing onboarding.",
              "ಆನ್‌ಬೋರ್ಡಿಂಗ್ ಪುನಃ ಮಾಡದೆ ನಿಮ್ಮ ಆದ್ಯತೆಗಳನ್ನು ಯಾವಾಗ ಬೇಕಾದರೂ ನವೀಕರಿಸಿ.",
              "ऑनबोर्डिंग दोबारा किए बिना अपनी प्राथमिकताएँ कभी भी अपडेट करें।"
            )}
          </p>
        </div>

        {loadingProfile ? (
          <div className="mt-4 space-y-3">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                id="profile-display-name"
                label={tr("Display name", "ಪ್ರದರ್ಶನ ಹೆಸರು", "प्रदर्शित नाम")}
                value={displayNameInput}
                onChange={(e) => setDisplayNameInput(e.target.value)}
                placeholder={tr("e.g. Your name", "ಉದಾ. ನಿಮ್ಮ ಹೆಸರು", "उदा. आपका नाम")}
              />
              <NumberField
                id="profile-height"
                label={tr("Height", "ಎತ್ತರ", "ऊँचाई")}
                unit="cm"
                value={heightInput}
                onValueChange={setHeightInput}
                placeholder="e.g. 168"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <SelectField
                id="profile-diet"
                label={tr("Diet type", "ಆಹಾರದ ಪ್ರಕಾರ", "आहार प्रकार")}
                value={dietTypeInput}
                onChange={(e) => setDietTypeInput(e.target.value as DietType)}
              >
                {DIET_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.value === "VEGETARIAN"
                      ? tr("Vegetarian", "ಸಸ್ಯಾಹಾರಿ", "शाकाहारी")
                      : o.value === "EGGETARIAN"
                        ? tr("Eggetarian", "ಮೊಟ್ಟೆ ಸೇವಿಸುವವರು", "एगेटेरियन (अंडा सहित)")
                        : o.value === "NON_VEGETARIAN"
                          ? tr("Non-vegetarian", "ಮಾಂಸಾಹಾರಿ", "मांसाहारी")
                          : o.value === "VEGAN"
                            ? tr("Vegan", "ವೀಗನ್", "वीगन")
                            : tr("Other", "ಇತರೆ", "अन्य")}
                  </option>
                ))}
              </SelectField>
              <SelectField
                id="profile-activity"
                label={tr("Activity level", "ಚಟುವಟಿಕೆಯ ಮಟ್ಟ", "गतिविधि स्तर")}
                value={activityLevelInput}
                onChange={(e) => setActivityLevelInput(e.target.value as ActivityLevel)}
              >
                {ACTIVITY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.value === "SEDENTARY"
                      ? tr("Sedentary (desk/study)", "ಕಡಿಮೆ ಚಟುವಟಿಕೆ (ಡೆಸ್ಕ್/ಅಧ್ಯಯನ)", "कम सक्रिय (डेस्क/पढ़ाई)")
                      : o.value === "LIGHT"
                        ? tr("Lightly active", "ಲಘು ಚಟುವಟಿಕೆ", "हल्का सक्रिय")
                        : o.value === "MODERATE"
                          ? tr("Moderately active", "ಮಧ್ಯಮ ಚಟುವಟಿಕೆ", "मध्यम सक्रिय")
                          : o.value === "VERY"
                            ? tr("Very active", "ಹೆಚ್ಚು ಸಕ್ರಿಯ", "अत्यधिक सक्रिय")
                            : tr("Extremely active", "ಅತಿ ಹೆಚ್ಚು ಸಕ್ರಿಯ", "अति सक्रिय")}
                  </option>
                ))}
              </SelectField>
              <SelectField
                id="profile-goal-dir"
                label={tr("Weight direction", "ತೂಕದ ಗುರಿ", "वज़न का लक्ष्य")}
                value={goalDirectionInput}
                onChange={(e) => setGoalDirectionInput(e.target.value as GoalDirection)}
              >
                {GOAL_DIRECTION_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.value === "GAIN"
                      ? tr("Gradual weight gain", "ಕ್ರಮೇಣ ತೂಕ ಹೆಚ್ಚಳ", "धीरे-धीरे वज़न बढ़ाना")
                      : o.value === "MAINTAIN"
                        ? tr("Maintain current weight", "ಪ್ರಸ್ತುತ ತೂಕ ಕಾಪಾಡಿ", "वर्तमान वज़न बनाए रखना")
                        : tr("Gradual weight loss", "ಕ್ರಮೇಣ ತೂಕ ಇಳಿಕೆ", "धीरे-धीरे वज़न घटाना")}
                  </option>
                ))}
              </SelectField>
            </div>

            <div className="space-y-3">
              <TextField
                id="profile-timezone"
                label={tr("Timezone", "ಸಮಯ ವಲಯ", "समय क्षेत्र")}
                value={timezoneInput}
                onChange={(e) => setTimezoneInput(e.target.value)}
                placeholder="e.g. Asia/Kolkata"
              />

              <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3 space-y-3">
                <label className="flex cursor-pointer items-start gap-2.5 text-sm text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={hasLimitedBudget}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setHasLimitedBudget(checked);
                      if (!checked) setBudgetInput("");
                    }}
                    className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                  />
                  <span>
                    <span className="font-medium">{t("onboarding.limitedBudgetToggle")}</span>
                    <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
                      {t("onboarding.limitedBudgetHint")}
                    </span>
                  </span>
                </label>

                {hasLimitedBudget && (
                  <NumberField
                    id="profile-budget"
                    label={t("onboarding.monthlyBudgetLabel")}
                    unit="₹"
                    optional
                    integerOnly
                    value={budgetInput}
                    onValueChange={setBudgetInput}
                    placeholder={t("onboarding.monthlyBudgetPlaceholder")}
                  />
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                id="profile-allergies"
                label={tr("Allergies", "ಅಲರ್ಜಿಗಳು", "एलर्जी")}
                optional
                hint={tr("Comma-separated", "ಕಾಮಾ ಬಳಸಿ ಬೇರ್ಪಡಿಸಿ", "कॉमा से अलग करें")}
                value={allergiesInput}
                onChange={(e) => setAllergiesInput(e.target.value)}
                placeholder="e.g. peanuts, lactose"
              />
              <TextField
                id="profile-avoided"
                label={tr("Foods avoided", "ತಪ್ಪಿಸುವ ಆಹಾರಗಳು", "जिन खाद्य पदार्थों से बचते हैं")}
                optional
                hint={tr("Comma-separated", "ಕಾಮಾ ಬಳಸಿ ಬೇರ್ಪಡಿಸಿ", "कॉमा से अलग करें")}
                value={foodsAvoidedInput}
                onChange={(e) => setFoodsAvoidedInput(e.target.value)}
                placeholder="e.g. mushrooms, bitter gourd"
              />
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-xs text-[var(--text-secondary)]">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={livesInPg}
                  onChange={(e) => setLivesInPg(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                {tr("Hostel / PG living", "ಹಾಸ್ಟೆಲ್ / ಪಿಜಿ ವಾಸ", "हॉस्टल / पीजी में रहना")}
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={hasFridge}
                  onChange={(e) => setHasFridge(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                {tr("Have fridge access", "ಫ್ರಿಡ್ಜ್ ಸೌಲಭ್ಯವಿದೆ", "फ़्रिज की सुविधा है")}
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={hasKettle}
                  onChange={(e) => setHasKettle(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                {tr("Have kettle / cooking access", "ಕೆಟಲ್ / ಅಡುಗೆ ಸೌಲಭ್ಯವಿದೆ", "केटल / खाना पकाने की सुविधा है")}
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={specialisedNeeds}
                  onChange={(e) => setSpecialisedNeeds(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                {tr(
                  "Prefer general ranges (skip calculated calorie targets)",
                  "ಸಾಮಾನ್ಯ ವ್ಯಾಪ್ತಿಗಳನ್ನು ಬಯಸುತ್ತೇನೆ (ಲೆಕ್ಕಾಚಾರದ ಕ್ಯಾಲೋರಿ ಗುರಿ ಬಿಡಿ)",
                  "सामान्य सीमाएँ पसंद करें (गणना किए गए कैलोरी लक्ष्य छोड़ें)"
                )}
              </label>
            </div>

            {profile && (
              <label className="flex cursor-pointer items-start gap-2 rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={recalculateTargets}
                  onChange={(e) => setRecalculateTargets(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                />
                <span>
                  {tr(
                    "Also recalculate suggested daily targets from my updated profile (keeps any targets you set yourself unchanged).",
                    "ನನ್ನ ನವೀಕರಿಸಿದ ಪ್ರೊಫೈಲ್‌ನಿಂದ ಸೂಚಿತ ದೈನಂದಿನ ಗುರಿಗಳನ್ನು ಮರುಲೆಕ್ಕಾಚಾರ ಮಾಡಿ (ನೀವು ಸ್ವತಃ ಹೊಂದಿಸಿದ ಗುರಿಗಳು ಬದಲಾಗುವುದಿಲ್ಲ).",
                    "मेरी अपडेट प्रोफ़ाइल से सुझाए गए दैनिक लक्ष्य भी फिर से गणना करें (आपके खुद के सेट किए लक्ष्य नहीं बदलेंगे)।"
                  )}
                </span>
              </label>
            )}

            {profileError && (
              <p role="alert" className="text-xs text-[var(--danger)]">
                {profileError}
              </p>
            )}
            {profileSavedMsg && (
              <p role="status" className="text-xs text-[var(--accent-ink)]">
                {profileSavedMsg}
              </p>
            )}

            <div className="flex justify-end">
              <Button size="sm" disabled={savingProfile} onClick={() => void handleSaveProfile()}>
                {savingProfile
                  ? tr("Saving…", "ಉಳಿಸಲಾಗುತ್ತಿದೆ…", "सहेजा जा रहा है…")
                  : tr("Save profile", "ಪ್ರೊಫೈಲ್ ಉಳಿಸಿ", "प्रोफ़ाइल सहेजें")}
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Section 2: Targets */}
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">{tr("Targets", "ಗುರಿಗಳು", "दैनिक लक्ष्य")}</h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {tr(
                "Tracking goals and estimates — not medical advice.",
                "ಟ್ರ್ಯಾಕಿಂಗ್ ಗುರಿಗಳು ಮತ್ತು ಅಂದಾಜುಗಳು — ವೈದ್ಯಕೀಯ ಸಲಹೆಯಲ್ಲ.",
                "ट्रैकिंग लक्ष्य और अनुमान — चिकित्सा सलाह नहीं।"
              )}
            </p>
          </div>
          <HelpGuideButton
            ariaLabel="How daily nutrition targets are calculated"
            title="How your targets work"
            intro="Your protein, calorie, fibre, and water targets adjust to your activity level and goal direction."
            sections={[
              {
                heading: "Protein targets (0.83–1.8 g/kg/day)",
                steps: [
                  "Sedentary baseline uses ICMR-NIN 2024 RDA (0.83 g/kg/day).",
                  "Light (1.1 g/kg), Moderate (1.4 g/kg), Very active / Gym (1.6–1.7 g/kg), and Extra active (1.8 g/kg) follow ACSM/ISSN sports nutrition consensus ranges.",
                  "Tap Edit on Protein to pick a quick g/kg preset or enter your own number.",
                ],
              },
              {
                heading: "Recalculating after profile changes",
                steps: [
                  "Change your Activity level or Weight direction in Profile & Living Setup above.",
                  "Tick 'Also recalculate suggested daily targets' and tap Save profile.",
                  "Any target you manually edited ('Your setting') stays untouched unless you edit it here.",
                ],
              },
            ]}
          />
        </div>

        {loadingTargets ? (
          <div className="mt-4 space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : targetsError ? (
          <div className="mt-4 space-y-3">
            <p role="alert" className="text-sm text-[var(--danger)]">
              {targetsError}
            </p>
            <Button variant="secondary" size="sm" onClick={() => void loadTargets()}>
              Try again
            </Button>
          </div>
        ) : setTargetKeys.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="No targets set yet"
              description="Set your own daily targets below or revisit onboarding."
              action={
                <Button variant="secondary" size="sm" onClick={() => startEditing("KCAL")}>
                  Set daily energy
                </Button>
              }
            />
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--border-subtle)]">
            {setTargetKeys.map((key) => {
              const row = targets[key];
              const meta = TARGET_META[key];
              const isEditing = editingKey === key;

              return (
                <li key={key} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium">{meta.label}</div>
                      {row && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge>{originLabel(row.origin)}</Badge>
                          <Badge tone="accent">estimate</Badge>
                        </div>
                      )}
                      {row?.note && !isEditing && (
                        <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                          {row.note}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      {row && !isEditing && (
                        <span className="font-metric text-sm font-semibold text-[var(--accent-ink)]">
                          {formatQuantity(row.value, row.unit)}
                        </span>
                      )}
                      {!isEditing && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => startEditing(key)}
                        >
                          {row ? "Edit" : "Set"}
                        </Button>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <div className="mt-3 space-y-2.5">
                      {key === "PROTEIN_G" && (
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                            Quick presets
                            {latestWeightKg ? ` (based on ${latestWeightKg} kg)` : ""}:
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                { label: "Baseline 0.83 g/kg", rate: 0.83, fallback: 55 },
                                { label: "Active 1.2 g/kg", rate: 1.2, fallback: 80 },
                                { label: "Gym 1.6 g/kg", rate: 1.6, fallback: 110 },
                                { label: "High 1.8 g/kg", rate: 1.8, fallback: 125 },
                              ] as const
                            ).map((preset) => {
                              const grams = latestWeightKg
                                ? Math.round(latestWeightKg * preset.rate)
                                : preset.fallback;
                              return (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() => setEditValueInput(String(grams))}
                                  className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-ink)]"
                                >
                                  {preset.label} · {grams}g
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      <NumberField
                        id={`settings-target-${key}`}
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
                          onClick={() => void saveEdit(key)}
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
                </li>
              );
            })}
          </ul>
        )}

        {!loadingTargets && !targetsError && unsetTargetKeys.length > 0 && (
          <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              Add an optional target
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {unsetTargetKeys.map((key) => (
                <Button
                  key={key}
                  size="sm"
                  variant="secondary"
                  onClick={() => startEditing(key)}
                >
                  + {TARGET_META[key].label}
                </Button>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Section 3: Notifications & Reminders */}
      <NotificationSettingsSection />

      {/* Section 4: Appearance */}
      <Card>
        <h2 className="text-base font-semibold">
          {tr("Appearance", "ನೋಟ / ಥೀಮ್", "दिखावट / थीम")}
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          {tr(
            "Choose Light, Dark, or match your device setting.",
            "ಲೈಟ್, ಡಾರ್ಕ್ ಅಥವಾ ನಿಮ್ಮ ಸಾಧನದ ಸೆಟ್ಟಿಂಗ್ ಆಯ್ಕೆಮಾಡಿ.",
            "लाइट, डार्क या डिवाइस सेटिंग चुनें।"
          )}
        </p>
        <div className="mt-4">
          <ThemeSelector />
        </div>
      </Card>

      {/* Section 5: Account */}
      <Card>
        <h2 className="text-base font-semibold">{tr("Account", "ಖಾತೆ", "खाता")}</h2>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-[var(--text-secondary)]">{tr("Name", "ಹೆಸರು", "नाम")}</dt>
            <dd className="font-medium">{user.name}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-[var(--text-secondary)]">{tr("Email", "ಇಮೇಲ್", "ईमेल")}</dt>
            <dd className="truncate font-medium">{user.email}</dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
          <Link
            to="/onboarding"
            className="inline-flex min-h-[44px] items-center text-sm font-medium text-[var(--accent-ink)] underline underline-offset-4 hover:opacity-80"
          >
            {tr("Redo onboarding", "ಆನ್‌ಬೋರ್ಡಿಂಗ್ ಮರುಮಾಡಿ", "ऑनबोर्डिंग फिर से करें")}
          </Link>

          <Button variant="danger" size="sm" onClick={onLogout} disabled={loggingOut}>
            {loggingOut
              ? tr("Logging out…", "ಲಾಗ್ ಔಟ್ ಆಗುತ್ತಿದೆ…", "लॉग आउट हो रहा है…")
              : tr("Log out", "ಲಾಗ್ ಔಟ್", "लॉग आउट")}
          </Button>
        </div>
      </Card>

      {/* Section 6: Data & Privacy (including P20 JSON Backup Preview & Restore) */}
      <Card>
        <h2 className="text-base font-semibold">
          {tr("Data & Privacy", "ಡೇಟಾ ಮತ್ತು ಗೌಪ್ಯತೆ", "डेटा और गोपनीयता")}
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          {tr(
            "Download a full JSON backup, safely preview & restore missing records from a backup, or permanently delete your account.",
            "ಪೂರ್ಣ JSON ಬ್ಯಾಕಪ್ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ, ಬ್ಯಾಕಪ್‌ನಿಂದ ಬಿಟ್ಟಿರುವ ದಾಖಲೆಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಮರುಸ್ಥಾಪಿಸಿ ಅಥವಾ ನಿಮ್ಮ ಖಾತೆಯನ್ನು ಶಾಶ್ವತವಾಗಿ ಅಳಿಸಿ.",
            "अपना पूरा JSON बैकअप डाउनलोड करें, बैकअप से छूटे हुए रिकॉर्ड सुरक्षित रूप से पुनर्स्थापित करें या अपना खाता स्थायी रूप से हटाएँ।"
          )}
        </p>

        {privacyError && (
          <p role="alert" className="mt-3 text-xs text-[var(--danger)]">
            {privacyError}
          </p>
        )}

        <input
          ref={restoreFileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => void handleSelectBackupFile(e.target.files?.[0] ?? null)}
        />

        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={exportingData}
            onClick={async () => {
              setPrivacyError(null);
              setExportingData(true);
              try {
                const payload = await exportAccountData();
                const blob = new Blob([JSON.stringify(payload, null, 2)], {
                  type: "application/json",
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `dinachari-export-${todayIsoLocal()}.json`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
              } catch (err) {
                setPrivacyError(err instanceof Error ? err.message : "Could not export data");
              } finally {
                setExportingData(false);
              }
            }}
          >
            {exportingData
              ? tr("Exporting...", "ರಫ್ತು ಆಗುತ್ತಿದೆ...", "निर्यात हो रहा है...")
              : tr("Export my data (JSON)", "ನನ್ನ ಡೇಟಾ ರಫ್ತು ಮಾಡಿ (JSON)", "मेरा डेटा निर्यात करें (JSON)")}
          </Button>

          <Button
            size="sm"
            variant="secondary"
            disabled={previewingRestore || restoringBackup}
            onClick={() => restoreFileInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            {previewingRestore
              ? tr("Reading backup...", "ಬ್ಯಾಕಪ್ ಓದಲಾಗುತ್ತಿದೆ...", "बैकअप पढ़ा जा रहा है...")
              : tr("Restore from backup (JSON)", "ಬ್ಯಾಕಪ್‌ನಿಂದ ಮರುಸ್ಥಾಪಿಸಿ (JSON)", "बैकअप से पुनर्स्थापित करें (JSON)")}
          </Button>

          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              setDeleteConfirmText("");
              setPrivacyError(null);
              setDeleteOpen(true);
            }}
          >
            {tr("Delete my account", "ನನ್ನ ಖಾತೆ ಅಳಿಸಿ", "मेरा खाता हटाएँ")}
          </Button>
        </div>

        {/* P20 Backup Preview Panel */}
        {restorePreview && (
          <div className="mt-4 space-y-3 rounded-[var(--radius-control)] border border-[var(--accent)]/35 bg-[var(--bg-surface-muted)]/60 p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-[var(--text-primary)]">
                {tr("Backup preview", "ಬ್ಯಾಕಪ್ ಪೂರ್ವವೀಕ್ಷಣೆ", "बैकअप पूर्वावलोकन")}
                {restoreFileName ? ` · ${restoreFileName}` : ""}
              </div>
              <Badge tone="accent">
                {tr("Safe merge (skips duplicates)", "ಸುರಕ್ಷಿತ ವಿಲೀನ", "सुरक्षित मर्ज")}
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-2">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {tr("Weight logs", "ತೂಕ ದಾಖಲೆ", "वज़न रिकॉर्ड")}
                </div>
                <div className="font-metric mt-0.5 font-semibold">
                  {restorePreview.counts.weightEntries}
                </div>
              </div>
              <div className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-2">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {tr("Sleep & check-ins", "ನಿದ್ರೆ & ಚೆಕ್-ಇನ್", "नींद व चेक-इन")}
                </div>
                <div className="font-metric mt-0.5 font-semibold">
                  {restorePreview.counts.sleepEntries +
                    restorePreview.counts.outdoorEntries +
                    restorePreview.counts.dailyCheckins}
                </div>
              </div>
              <div className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-2">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {tr("Hydration", "ನೀರು ದಾಖಲೆ", "हाइड्रेशन")}
                </div>
                <div className="font-metric mt-0.5 font-semibold">
                  {restorePreview.counts.hydrationEntries}
                </div>
              </div>
              <div className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-2">
                <div className="text-[11px] text-[var(--text-muted)]">
                  {tr("Expenses & groceries", "ಖರ್ಚು & ದಿನಸಿ", "खर्च व किराना")}
                </div>
                <div className="font-metric mt-0.5 font-semibold">
                  {restorePreview.counts.expenseEntries + restorePreview.counts.groceryListItems}
                </div>
              </div>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              {tr(
                `Found ${restorePreview.totalItems} restorable record(s). Existing records will not be overwritten.`,
                `${restorePreview.totalItems} ಮರುಸ್ಥಾಪಿಸಬಹುದಾದ ದಾಖಲೆ(ಗಳು) ಕಂಡುಬಂದಿವೆ. ಈಗಿರುವ ದಾಖಲೆಗಳನ್ನು ತಿದ್ದಲಾಗುವುದಿಲ್ಲ.`,
                `${restorePreview.totalItems} पुनर्स्थापित करने योग्य रिकॉर्ड मिले। मौजूदा रिकॉर्ड ओवरराइट नहीं होंगे।`
              )}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                size="sm"
                variant="ghost"
                disabled={restoringBackup}
                onClick={() => {
                  setRestorePreview(null);
                  setRestorePayload(null);
                }}
              >
                {t("common.cancel")}
              </Button>
              <Button
                size="sm"
                disabled={restoringBackup || restorePreview.totalItems === 0}
                onClick={() => void handleConfirmBackupRestore()}
              >
                {restoringBackup
                  ? tr("Restoring...", "ಮರುಸ್ಥಾಪಿಸಲಾಗುತ್ತಿದೆ...", "पुनर्स्थापित हो रहा है...")
                  : tr("Restore missing records", "ಬಿಟ್ಟ ದಾಖಲೆಗಳನ್ನು ಮರುಸ್ಥಾಪಿಸಿ", "छूटे रिकॉर्ड पुनर्स्थापित करें")}
              </Button>
            </div>
          </div>
        )}

        {restoreResult && (
          <div
            role="status"
            className="mt-3 rounded-[var(--radius-control)] border border-[var(--accent)]/35 bg-[var(--accent-soft)]/50 px-3.5 py-2.5 text-xs text-[var(--accent-ink)]"
          >
            {tr(
              `Backup restore complete: ${restoreResult.totalRestored} record(s) restored, ${restoreResult.totalSkipped} already existed.`,
              `ಬ್ಯಾಕಪ್ ಮರುಸ್ಥಾಪನೆ ಪೂರ್ಣ: ${restoreResult.totalRestored} ದಾಖಲೆ(ಗಳು) ಮರುಸ್ಥಾಪಿಸಲಾಗಿದೆ, ${restoreResult.totalSkipped} ಈಗಾಗಲೇ ಇದ್ದವು.`,
              `बैकअप पुनर्स्थापन पूर्ण: ${restoreResult.totalRestored} रिकॉर्ड पुनर्स्थापित हुए, ${restoreResult.totalSkipped} पहले से मौजूद थे।`
            )}
          </div>
        )}

        {/* P20 Granular Data Retention & Log Cleanup Controls */}
        <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
          <div className="text-xs font-semibold text-[var(--text-primary)]">
            {tr("Granular log cleanup", "ಆಯ್ದ ಲಾಗ್ ಸ್ವಚ್ಛತೆ", "चयनात्मक लॉग सफ़ाई")}
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {tr(
              "Clear auxiliary history logs without affecting your meals, workouts, weight, or profile.",
              "ನಿಮ್ಮ ಊಟ, ವ್ಯಾಯಾಮ, ತೂಕ ಅಥವಾ ಪ್ರೊಫೈಲ್‌ಗೆ ತೊಂದರೆಯಾಗದಂತೆ ಹೆಚ್ಚುವರಿ ಲಾಗ್‌ಗಳನ್ನು ತೆರವುಗೊಳಿಸಿ.",
              "अपने भोजन, वर्कआउट, वज़न या प्रोफ़ाइल को प्रभावित किए बिना अतिरिक्त इतिहास लॉग साफ़ करें।"
            )}
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {(
              [
                {
                  target: "wearable_imports" as const,
                  label: tr("Clear wearable import history", "ವಾಚ್ ಆಮದು ಇತಿಹಾಸ ತೆರವುಗೊಳಿಸಿ", "वॉच इम्पोर्ट इतिहास साफ़ करें"),
                },
                {
                  target: "notification_logs" as const,
                  label: tr("Clear old notification logs", "ಹಳೆಯ ಸೂಚನೆ ಲಾಗ್ ತೆರವುಗೊಳಿಸಿ", "पुराने नोटिफ़िकेशन लॉग साफ़ करें"),
                },
                {
                  target: "ai_usage_logs" as const,
                  label: tr("Clear AI estimate logs", "AI ಅಂದಾಜು ಲಾಗ್ ತೆರವುಗೊಳಿಸಿ", "AI अनुमान लॉग साफ़ करें"),
                },
              ]
            ).map((btn) => (
              <Button
                key={btn.target}
                size="sm"
                variant="secondary"
                disabled={cleaningTarget !== null}
                onClick={async () => {
                  setPrivacyError(null);
                  setCleanupNotice(null);
                  setCleaningTarget(btn.target);
                  try {
                    const res = await cleanupAccountData(btn.target);
                    setCleanupNotice(
                      tr(
                        `Cleared ${res.deletedCount} log record(s).`,
                        `${res.deletedCount} ಲಾಗ್ ದಾಖಲೆ(ಗಳನ್ನು) ತೆರವುಗೊಳಿಸಲಾಗಿದೆ.`,
                        `${res.deletedCount} लॉग रिकॉर्ड साफ़ किए गए।`
                      )
                    );
                  } catch (err) {
                    setPrivacyError(err instanceof Error ? err.message : "Could not clear logs");
                  } finally {
                    setCleaningTarget(null);
                  }
                }}
              >
                {cleaningTarget === btn.target
                  ? tr("Clearing...", "ತೆರವುಗೊಳಿಸಲಾಗುತ್ತಿದೆ...", "साफ़ हो रहा है...")
                  : btn.label}
              </Button>
            ))}
          </div>
          {cleanupNotice && (
            <p role="status" className="mt-2 text-xs text-[var(--accent-ink)]">
              {cleanupNotice}
            </p>
          )}
        </div>
      </Card>

      <Sheet
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={tr("Delete your account?", "ನಿಮ್ಮ ಖಾತೆಯನ್ನು ಅಳಿಸುವುದೇ?", "क्या आप अपना खाता हटाना चाहते हैं?")}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              disabled={deleteConfirmText !== "DELETE" || deletingAccount}
              onClick={async () => {
                setDeletingAccount(true);
                setPrivacyError(null);
                try {
                  await deleteAccount(deleteConfirmText);
                  window.location.href = "/";
                } catch (err) {
                  setPrivacyError(err instanceof Error ? err.message : "Could not delete account");
                  setDeletingAccount(false);
                }
              }}
            >
              {deletingAccount
                ? tr("Deleting...", "ಅಳಿಸಲಾಗುತ್ತಿದೆ...", "हटाया जा रहा है...")
                : tr("Permanently delete", "ಶಾಶ್ವತವಾಗಿ ಅಳಿಸಿ", "स्थायी रूप से हटाएँ")}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-[var(--text-secondary)]">
            {tr(
              "This permanently deletes your profile, meals, habits, health logs, supplements, workouts, inventory, and expenses. This cannot be undone.",
              "ಇದು ನಿಮ್ಮ ಪ್ರೊಫೈಲ್, ಊಟ, ಅಭ್ಯಾಸಗಳು, ಆರೋಗ್ಯ ದಾಖಲೆಗಳು, ಸಪ್ಲಿಮೆಂಟ್‌ಗಳು, ವ್ಯಾಯಾಮ, ಪ್ಯಾಂಟ್ರಿ ಮತ್ತು ಖರ್ಚುಗಳನ್ನು ಶಾಶ್ವತವಾಗಿ ಅಳಿಸುತ್ತದೆ.",
              "यह आपकी प्रोफ़ाइल, भोजन, आदतें, स्वास्थ्य लॉग, सप्लीमेंट्स, वर्कआउट, पैंट्री और खर्चों को स्थायी रूप से हटा देगा।"
            )}
          </p>
          <TextField
            id="delete-confirm-input"
            label={tr('Type "DELETE" to confirm', 'ಖಚಿತಪಡಿಸಲು "DELETE" ಎಂದು ಟೈಪ್ ಮಾಡಿ', 'पुष्टि करने के लिए "DELETE" लिखें')}
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder="DELETE"
          />
          {privacyError && (
            <p role="alert" className="text-xs text-[var(--danger)]">
              {privacyError}
            </p>
          )}
        </div>
      </Sheet>
    </div>
  );
}
export default SettingsPage;
