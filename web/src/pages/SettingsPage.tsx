import { useCallback, useEffect, useState } from "react";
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
  deleteAccount,
  exportAccountData,
  fetchHealthSummary,
  fetchProfile,
  fetchTargets,
  updateProfile,
  updateTarget,
  type AuthUser,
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

  const { t } = useI18n();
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

  // Data & Privacy
  const [exportingData, setExportingData] = useState(false);
  const [privacyError, setPrivacyError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);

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

  const targetKeys = Object.keys(TARGET_META) as TargetKey[];
  const setTargetKeys = targetKeys.filter((k) => Boolean(targets[k]) || editingKey === k);
  const unsetTargetKeys = targetKeys.filter((k) => !targets[k] && editingKey !== k);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("settings.title")}</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Manage your profile, daily targets, notifications, theme, and account.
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
          <h2 className="text-base font-semibold">Profile &amp; Living Setup</h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Update your preferences anytime without redoing onboarding.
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
                label="Display name"
                value={displayNameInput}
                onChange={(e) => setDisplayNameInput(e.target.value)}
                placeholder="e.g. Your name"
              />
              <NumberField
                id="profile-height"
                label="Height"
                unit="cm"
                value={heightInput}
                onValueChange={setHeightInput}
                placeholder="e.g. 168"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <SelectField
                id="profile-diet"
                label="Diet type"
                value={dietTypeInput}
                onChange={(e) => setDietTypeInput(e.target.value as DietType)}
              >
                {DIET_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </SelectField>
              <SelectField
                id="profile-activity"
                label="Activity level"
                value={activityLevelInput}
                onChange={(e) => setActivityLevelInput(e.target.value as ActivityLevel)}
              >
                {ACTIVITY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </SelectField>
              <SelectField
                id="profile-goal-dir"
                label="Weight direction"
                value={goalDirectionInput}
                onChange={(e) => setGoalDirectionInput(e.target.value as GoalDirection)}
              >
                {GOAL_DIRECTION_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </SelectField>
            </div>

            <div className="space-y-3">
              <TextField
                id="profile-timezone"
                label="Timezone"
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
                label="Allergies"
                optional
                hint="Comma-separated"
                value={allergiesInput}
                onChange={(e) => setAllergiesInput(e.target.value)}
                placeholder="e.g. peanuts, lactose"
              />
              <TextField
                id="profile-avoided"
                label="Foods avoided"
                optional
                hint="Comma-separated"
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
                Hostel / PG living
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={hasFridge}
                  onChange={(e) => setHasFridge(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                Have fridge access
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={hasKettle}
                  onChange={(e) => setHasKettle(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                Have kettle / cooking access
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={specialisedNeeds}
                  onChange={(e) => setSpecialisedNeeds(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                Prefer general ranges (skip calculated calorie targets)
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
                  Also recalculate suggested daily targets from my updated profile (keeps any
                  targets you set yourself unchanged).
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
                {savingProfile ? "Saving…" : "Save profile"}
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Section 2: Targets */}
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Targets</h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Tracking goals and estimates — not medical advice.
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
        <h2 className="text-base font-semibold">Appearance</h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Choose Light, Dark, or match your device setting.
        </p>
        <div className="mt-4">
          <ThemeSelector />
        </div>
      </Card>

      {/* Section 5: Account */}
      <Card>
        <h2 className="text-base font-semibold">Account</h2>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-[var(--text-secondary)]">Name</dt>
            <dd className="font-medium">{user.name}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-[var(--text-secondary)]">Email</dt>
            <dd className="truncate font-medium">{user.email}</dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
          <Link
            to="/onboarding"
            className="inline-flex min-h-[44px] items-center text-sm font-medium text-[var(--accent-ink)] underline underline-offset-4 hover:opacity-80"
          >
            Redo onboarding
          </Link>

          <Button variant="danger" size="sm" onClick={onLogout} disabled={loggingOut}>
            {loggingOut ? "Logging out…" : "Log out"}
          </Button>
        </div>
      </Card>

      {/* Section 6: Data & Privacy */}
      <Card>
        <h2 className="text-base font-semibold">Data &amp; Privacy</h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Download a full copy of your Dinachari records or permanently delete your account.
        </p>

        {privacyError && (
          <p role="alert" className="mt-3 text-xs text-[var(--danger)]">
            {privacyError}
          </p>
        )}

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
            {exportingData ? "Exporting..." : "Export my data (JSON)"}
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
            Delete my account
          </Button>
        </div>
      </Card>

      <Sheet
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete your account?"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              Cancel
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
              {deletingAccount ? "Deleting..." : "Permanently delete"}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-[var(--text-secondary)]">
            This permanently deletes your profile, meals, habits, health logs, supplements, workouts, inventory, and expenses. This cannot be undone.
          </p>
          <TextField
            id="delete-confirm-input"
            label='Type "DELETE" to confirm'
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
