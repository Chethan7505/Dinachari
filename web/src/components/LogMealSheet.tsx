import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  History,
  Plus,
  Search,
  Star,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  APPETITE_LABELS,
  createMeal,
  createMealTemplate,
  fetchFoodDetail,
  fetchFoodQuickPicks,
  fetchFoods,
  fetchMealDraftFromTemplate,
  fetchMealTemplates,
  fetchRecentMealsByType,
  FOOD_PREP_LABELS,
  FULLNESS_LABELS,
  MEAL_TYPE_LABELS,
  SATISFACTION_LABELS,
  toggleFoodFavorite,
  updateMeal,
  type FoodCategory,
  type FoodDetail,
  type FoodListItem,
  type HabitCreditSuggestion,
  type MealRecord,
  type MealTemplateRecord,
  type MealType,
} from "../lib/api";
import { parseDecimalInput } from "../lib/format";
import type { PrefillMealItem } from "./MessMenuSection";
import { Button, Chip, NumberField, SelectField, Sheet, TextField } from "./ui";

interface DraftItem {
  localId: string;
  food: FoodDetail;
  quantityRaw: string;
  unit: string;
}

type PickerTab = "search" | "favorites" | "recent" | "pg_easy";

const MEAL_TYPE_OPTIONS: Array<{ value: MealType; label: string }> = [
  { value: "MORNING_SNACK", label: MEAL_TYPE_LABELS.MORNING_SNACK },
  { value: "BREAKFAST", label: MEAL_TYPE_LABELS.BREAKFAST },
  { value: "LUNCH", label: MEAL_TYPE_LABELS.LUNCH },
  { value: "EVENING_SNACK", label: MEAL_TYPE_LABELS.EVENING_SNACK },
  { value: "DINNER", label: MEAL_TYPE_LABELS.DINNER },
  { value: "OTHER", label: MEAL_TYPE_LABELS.OTHER },
];

const SEARCH_CATEGORIES: Array<{ value: FoodCategory | "ALL"; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "PREPARED_DISH", label: "Dishes" },
  { value: "PROTEIN", label: "Protein" },
  { value: "PULSE", label: "Pulses" },
  { value: "DAIRY", label: "Dairy" },
  { value: "GRAIN", label: "Grains" },
  { value: "FRUIT", label: "Fruits" },
  { value: "VEGETABLE", label: "Vegetables" },
  { value: "NUTS_SEEDS", label: "Nuts & seeds" },
];

function suggestMealTypeForHour(hour: number): MealType {
  if (hour < 10) return "BREAKFAST";
  if (hour < 12) return "MORNING_SNACK";
  if (hour < 15) return "LUNCH";
  if (hour < 18) return "EVENING_SNACK";
  return "DINNER";
}

function computeItemNutrients(item: DraftItem): {
  basisAmount: number;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fibre: number | null;
} | null {
  const qty = parseDecimalInput(item.quantityRaw);
  if (qty === null || Number.isNaN(qty) || qty <= 0) return null;

  let basisAmount = qty;
  const upper = item.unit.trim().toUpperCase();
  if (upper !== "G" && upper !== "ML") {
    const serving = item.food.servings.find(
      (s) => s.label.toLowerCase() === item.unit.trim().toLowerCase()
    );
    if (!serving) return null;
    basisAmount = qty * serving.amountInBasis;
  }

  const factor = basisAmount / 100;
  const getVal = (key: string): number | null => {
    const found = item.food.nutrients.find((n) => n.nutrientKey === key);
    return found ? Number((found.amountPer100 * factor).toFixed(1)) : null;
  };

  return {
    basisAmount: Number(basisAmount.toFixed(1)),
    kcal: getVal("kcal"),
    protein: getVal("protein"),
    carbs: getVal("carbs"),
    fat: getVal("fat"),
    fibre: getVal("fibre"),
  };
}

function RatingScaleRow({
  label,
  labels,
  value,
  onChange,
  optional = false,
}: {
  label: string;
  labels: Readonly<Record<number, string>>;
  value: number | null;
  onChange: (next: number | null) => void;
  optional?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-[var(--text-primary)]">
          {label}
          {optional && (
            <span className="ml-1 text-xs font-normal text-[var(--text-muted)]">(optional)</span>
          )}
        </span>
        <span className="text-xs font-medium text-[var(--accent-ink)]">
          {value !== null ? `${value}/5 · ${labels[value]}` : "Not rated"}
        </span>
      </div>

      <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={`${label} rating`}>
        {[1, 2, 3, 4, 5].map((n) => {
          const selected = value === n;
          return (
            <button
              key={n}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(selected ? null : n)}
              className={`flex min-h-[44px] flex-col items-center justify-center rounded-[var(--radius-control)] border px-1 py-1.5 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                selected
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
              }`}
            >
              <span className="font-metric text-sm font-semibold leading-none">{n}</span>
            </button>
          );
        })}
      </div>

      <div className="flex justify-between gap-2 text-[11px] leading-tight text-[var(--text-muted)]">
        <span>1: {labels[1]}</span>
        <span className="text-center">3: {labels[3]}</span>
        <span className="text-right">5: {labels[5]}</span>
      </div>
    </div>
  );
}

export interface MealDraftPrefill {
  mealType?: MealType;
  notes?: string | null;
  items: PrefillMealItem[];
}

export interface LogMealSheetProps {
  open: boolean;
  onClose: () => void;
  date: string;
  initialMeal?: MealRecord | null;
  initialTemplateId?: string | null;
  initialDraft?: MealDraftPrefill | null;
  onSaved: () => void;
}

export function LogMealSheet({
  open,
  onClose,
  date,
  initialMeal = null,
  initialTemplateId = null,
  initialDraft = null,
  onSaved,
}: LogMealSheetProps) {
  const isEditing = Boolean(initialMeal);

  const [step, setStep] = useState<"form" | "search" | "credits">("form");
  const [mealType, setMealType] = useState<MealType>(() =>
    suggestMealTypeForHour(new Date().getHours())
  );
  const [items, setItems] = useState<DraftItem[]>([]);
  const [satisfaction, setSatisfaction] = useState<number | null>(null);
  const [fullness, setFullness] = useState<number | null>(null);
  const [appetite, setAppetite] = useState<number | null>(null);
  const [notes, setNotes] = useState("");

  // Multi-add food picker state
  const [pickerTab, setPickerTab] = useState<PickerTab>("search");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchCategory, setSearchCategory] = useState<FoodCategory | "ALL">("ALL");
  const [searchResults, setSearchResults] = useState<FoodListItem[]>([]);
  const [quickFavorites, setQuickFavorites] = useState<FoodListItem[]>([]);
  const [quickRecent, setQuickRecent] = useState<FoodListItem[]>([]);
  const [pgEasyFoods, setPgEasyFoods] = useState<FoodListItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedFoodIds, setSelectedFoodIds] = useState<string[]>([]);
  const [committingMultiAdd, setCommittingMultiAdd] = useState(false);

  // Recent meals & templates for one-tap copy
  const [templates, setTemplates] = useState<MealTemplateRecord[]>([]);
  const [recentMeals, setRecentMeals] = useState<MealRecord[]>([]);
  const [copyingMealId, setCopyingMealId] = useState<string | null>(null);
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [templateName, setTemplateName] = useState("");

  // Save & post-save habit credits
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMealId, setSavedMealId] = useState<string | null>(null);
  const [creditSuggestions, setCreditSuggestions] = useState<HabitCreditSuggestion[]>([]);
  const [selectedCredits, setSelectedCredits] = useState<Record<string, boolean>>({});
  const [confirmingCredits, setConfirmingCredits] = useState(false);

  const applyTemplateDraft = useCallback(async (templateId: string) => {
    try {
      const { draft } = await fetchMealDraftFromTemplate(templateId);
      setMealType(draft.mealType);
      const loaded: DraftItem[] = await Promise.all(
        draft.items.map(async (item) => {
          const { food } = await fetchFoodDetail(item.foodId);
          return {
            localId: crypto.randomUUID(),
            food,
            quantityRaw: String(item.quantity),
            unit: item.unit,
          };
        })
      );
      setItems(loaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load template");
    }
  }, []);

  const applyRecentMeal = useCallback(async (meal: MealRecord) => {
    setCopyingMealId(meal.id);
    setError(null);
    try {
      const loaded: DraftItem[] = await Promise.all(
        meal.items.map(async (item) => {
          const { food } = await fetchFoodDetail(item.foodId);
          return {
            localId: crypto.randomUUID(),
            food,
            quantityRaw: String(item.quantity),
            unit: item.unit,
          };
        })
      );
      setItems(loaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not copy meal");
    } finally {
      setCopyingMealId(null);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setStep("form");
    setPickerTab("search");
    setSelectedFoodIds([]);
    setError(null);
    setSavedMealId(null);
    setCreditSuggestions([]);
    setSaveAsTemplate(false);
    setTemplateName("");

    void fetchMealTemplates()
      .then((res) => setTemplates(res.templates))
      .catch(() => {});

    if (initialMeal) {
      setMealType(initialMeal.mealType);
      setSatisfaction(initialMeal.satisfaction);
      setFullness(initialMeal.fullness);
      setAppetite(initialMeal.appetite);
      setNotes(initialMeal.notes ?? "");

      void Promise.all(
        initialMeal.items.map(async (item) => {
          const { food } = await fetchFoodDetail(item.foodId);
          return {
            localId: crypto.randomUUID(),
            food,
            quantityRaw: String(item.quantity),
            unit: item.unit,
          };
        })
      )
        .then(setItems)
        .catch(() => setError("Could not load meal items"));
    } else if (initialDraft) {
      setMealType(initialDraft.mealType ?? suggestMealTypeForHour(new Date().getHours()));
      setSatisfaction(null);
      setFullness(null);
      setAppetite(null);
      setNotes(initialDraft.notes ?? "");
      setItems([]);

      void Promise.all(
        initialDraft.items.map(async (item) => {
          const { food } = await fetchFoodDetail(item.foodId);
          return {
            localId: crypto.randomUUID(),
            food,
            quantityRaw: String(item.quantity),
            unit: item.unitLabel,
          };
        })
      )
        .then(setItems)
        .catch(() => setError("Could not load suggested foods"));
    } else {
      setMealType(suggestMealTypeForHour(new Date().getHours()));
      setItems([]);
      setSatisfaction(null);
      setFullness(null);
      setAppetite(null);
      setNotes("");

      if (initialTemplateId) {
        void applyTemplateDraft(initialTemplateId);
      }
    }
  }, [open, initialMeal, initialTemplateId, initialDraft, applyTemplateDraft]);

  // Fetch recent meals of this meal type for one-tap copy
  useEffect(() => {
    if (!open || isEditing) {
      setRecentMeals([]);
      return;
    }
    let active = true;
    void fetchRecentMealsByType(mealType, date)
      .then((res) => {
        if (active) setRecentMeals(res.meals);
      })
      .catch(() => {
        if (active) setRecentMeals([]);
      });
    return () => {
      active = false;
    };
  }, [open, isEditing, mealType, date]);

  // Load quick-picks (favorites & recent) and PG no-cook/kettle foods when opening search step
  useEffect(() => {
    if (!open || step !== "search") return;
    let active = true;
    void fetchFoodQuickPicks()
      .then((res) => {
        if (active) {
          setQuickFavorites(res.favorites);
          setQuickRecent(res.recent);
        }
      })
      .catch(() => {});

    void Promise.all([
      fetchFoods({ prepType: "NO_COOK", limit: 20 }),
      fetchFoods({ prepType: "KETTLE", limit: 20 }),
    ])
      .then(([noCook, kettle]) => {
        if (!active) return;
        const map = new Map<string, FoodListItem>();
        for (const f of [...noCook.foods, ...kettle.foods]) {
          map.set(f.id, f);
        }
        setPgEasyFoods([...map.values()]);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [open, step]);

  // Live search when on the "search" tab
  useEffect(() => {
    if (!open || step !== "search" || pickerTab !== "search") return;
    let active = true;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void fetchFoods({
        q: searchQuery.trim() || undefined,
        category: searchCategory === "ALL" ? undefined : searchCategory,
        limit: 30,
      })
        .then((res) => {
          if (active) setSearchResults(res.foods);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, step, pickerTab, searchQuery, searchCategory]);

  function toggleSelectFood(foodId: string) {
    setSelectedFoodIds((prev) =>
      prev.includes(foodId) ? prev.filter((id) => id !== foodId) : [...prev, foodId]
    );
  }

  async function handleToggleFavorite(food: FoodListItem) {
    const nextFav = !food.isFavorite;
    const patchList = (list: FoodListItem[]) =>
      list.map((f) => (f.id === food.id ? { ...f, isFavorite: nextFav } : f));
    setSearchResults(patchList);
    setQuickRecent(patchList);
    setPgEasyFoods(patchList);
    setQuickFavorites((prev) =>
      nextFav
        ? [{ ...food, isFavorite: true }, ...prev.filter((f) => f.id !== food.id)]
        : prev.filter((f) => f.id !== food.id)
    );
    try {
      await toggleFoodFavorite(food.id, nextFav);
    } catch {
      // ignore — next load will reconcile
    }
  }

  async function handleCommitSelectedFoods() {
    if (selectedFoodIds.length === 0) {
      setStep("form");
      return;
    }
    setCommittingMultiAdd(true);
    setError(null);
    try {
      const details = await Promise.all(
        selectedFoodIds.map((id) => fetchFoodDetail(id).then((r) => r.food))
      );
      const newDrafts: DraftItem[] = details.map((food) => {
        const defaultServing = food.servings.find((s) => s.isDefault) ?? food.servings[0];
        return {
          localId: crypto.randomUUID(),
          food,
          quantityRaw: defaultServing ? "1" : "100",
          unit: defaultServing ? defaultServing.label : food.basis.toLowerCase(),
        };
      });
      setItems((prev) => [...prev, ...newDrafts]);
      setSelectedFoodIds([]);
      setStep("form");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add selected foods");
    } finally {
      setCommittingMultiAdd(false);
    }
  }

  function updateItem(localId: string, patch: Partial<Pick<DraftItem, "quantityRaw" | "unit">>) {
    setItems((prev) => prev.map((it) => (it.localId === localId ? { ...it, ...patch } : it)));
  }

  function removeItem(localId: string) {
    setItems((prev) => prev.filter((it) => it.localId !== localId));
  }

  const liveTotals = useMemo(() => {
    let kcal = 0;
    let protein = 0;
    let carbs = 0;
    let fat = 0;
    let fibre = 0;
    let missingCount = 0;

    for (const item of items) {
      const computed = computeItemNutrients(item);
      if (!computed) continue;
      if (computed.kcal !== null) kcal += computed.kcal;
      else missingCount += 1;
      if (computed.protein !== null) protein += computed.protein;
      else missingCount += 1;
      if (computed.carbs !== null) carbs += computed.carbs;
      if (computed.fat !== null) fat += computed.fat;
      if (computed.fibre !== null) fibre += computed.fibre;
    }

    return {
      kcal: Math.round(kcal),
      protein: Number(protein.toFixed(1)),
      carbs: Number(carbs.toFixed(1)),
      fat: Number(fat.toFixed(1)),
      fibre: Number(fibre.toFixed(1)),
      missingCount,
    };
  }, [items]);

  async function handleSave() {
    setError(null);
    if (items.length === 0) {
      setError("Add at least one food item to log this meal.");
      return;
    }

    const parsedItems: Array<{ foodId: string; quantity: number; unit: string }> = [];
    for (const item of items) {
      const qty = parseDecimalInput(item.quantityRaw);
      if (qty === null || Number.isNaN(qty) || qty <= 0) {
        setError(`Enter a valid positive quantity for ${item.food.name}.`);
        return;
      }
      parsedItems.push({ foodId: item.food.id, quantity: qty, unit: item.unit });
    }

    if (saveAsTemplate && !templateName.trim()) {
      setError("Enter a name for the meal template.");
      return;
    }

    setSaving(true);
    try {
      if (isEditing && initialMeal) {
        await updateMeal(initialMeal.id, {
          satisfaction,
          fullness,
          appetite,
          notes: notes.trim() || null,
          items: parsedItems,
        });
        onSaved();
        onClose();
        return;
      }

      const res = await createMeal({
        mealType,
        date,
        satisfaction,
        fullness,
        appetite,
        notes: notes.trim() || null,
        clientRequestId: crypto.randomUUID(),
        items: parsedItems,
      });

      if (saveAsTemplate && templateName.trim()) {
        await createMealTemplate({
          name: templateName.trim(),
          mealType,
          items: parsedItems,
        }).catch(() => {});
      }

      onSaved();

      const actionable = (res.habitCredits ?? []).filter((h) => h.suggested || h.alreadyDone);
      if (actionable.length > 0) {
        setSavedMealId(res.meal.id);
        setCreditSuggestions(actionable);
        const initialChecked: Record<string, boolean> = {};
        for (const h of actionable) {
          initialChecked[h.habitKey] = h.suggested && !h.alreadyDone;
        }
        setSelectedCredits(initialChecked);
        setStep("credits");
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save meal");
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmCredits() {
    if (!savedMealId) {
      onClose();
      return;
    }
    const keys = Object.entries(selectedCredits)
      .filter(([, checked]) => checked)
      .map(([k]) => k);

    if (keys.length === 0) {
      onClose();
      return;
    }

    setConfirmingCredits(true);
    try {
      await updateMeal(savedMealId, { confirmedHabitKeys: keys });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm habits");
    } finally {
      setConfirmingCredits(false);
    }
  }

  const displayedPickerFoods =
    pickerTab === "favorites"
      ? quickFavorites
      : pickerTab === "recent"
        ? quickRecent
        : pickerTab === "pg_easy"
          ? pgEasyFoods
          : searchResults;

  const sheetTitle =
    step === "credits"
      ? "Tick matching habits?"
      : step === "search"
        ? "Add foods to meal"
        : isEditing
          ? "Edit meal"
          : "Log a meal";

  const sheetFooter =
    step === "credits" ? (
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={confirmingCredits}>
          Skip
        </Button>
        <Button onClick={() => void handleConfirmCredits()} disabled={confirmingCredits}>
          <Check className="h-4 w-4" aria-hidden="true" />
          {confirmingCredits ? "Confirming..." : "Confirm habits"}
        </Button>
      </div>
    ) : step === "search" ? (
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" onClick={() => setStep("form")}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </Button>
        <Button
          variant="primary"
          disabled={selectedFoodIds.length === 0 || committingMultiAdd}
          onClick={() => void handleCommitSelectedFoods()}
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          {committingMultiAdd
            ? "Adding…"
            : selectedFoodIds.length > 0
              ? `Add ${selectedFoodIds.length} ${selectedFoodIds.length === 1 ? "item" : "items"}`
              : "Select foods"}
        </Button>
      </div>
    ) : (
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button onClick={() => void handleSave()} disabled={saving}>
          {saving ? "Saving..." : isEditing ? "Save changes" : "Log meal"}
        </Button>
      </div>
    );

  return (
    <Sheet open={open} onClose={onClose} title={sheetTitle} footer={sheetFooter}>
      {step === "credits" ? (
        <div className="space-y-4">
          <p className="text-sm text-[var(--text-secondary)]">
            Based on the foods in this meal, confirm any daily or weekly habits you&apos;d like to tick:
          </p>

          <div className="space-y-2">
            {creditSuggestions.map((h) => {
              const checked = Boolean(selectedCredits[h.habitKey]);
              return (
                <label
                  key={h.habitKey}
                  className={`flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-control)] border px-3.5 py-2.5 text-sm ${
                    checked
                      ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={h.alreadyDone}
                      onChange={(e) =>
                        setSelectedCredits((prev) => ({
                          ...prev,
                          [h.habitKey]: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    <span className="font-medium">{h.label}</span>
                  </div>
                  {h.alreadyDone && (
                    <span className="text-xs font-medium text-[var(--accent-ink)]">
                      Already ticked
                    </span>
                  )}
                </label>
              );
            })}
          </div>

          {error && (
            <p role="alert" className="text-xs text-[var(--danger)]">
              {error}
            </p>
          )}
        </div>
      ) : step === "search" ? (
        <div className="space-y-3">
          {/* Segmented picker tabs */}
          <div
            className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--bg-surface-muted)] p-1"
            role="tablist"
            aria-label="Food picker source"
          >
            {(
              [
                { id: "search", label: "Search" },
                { id: "favorites", label: `Faves (${quickFavorites.length})` },
                { id: "recent", label: "Recent" },
                { id: "pg_easy", label: "PG Easy" },
              ] as const
            ).map((t) => {
              const active = pickerTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPickerTab(t.id)}
                  className={`min-h-[38px] rounded-lg px-2 text-xs font-medium transition ${
                    active
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          {pickerTab === "search" && (
            <>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search foods (idli, dal, egg, curd...)"
                  aria-label="Search foods to add"
                  autoFocus
                  className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] pr-3 pl-9 text-base focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SEARCH_CATEGORIES.map((c) => (
                  <Chip
                    key={c.value}
                    selected={searchCategory === c.value}
                    onClick={() => setSearchCategory(c.value)}
                  >
                    {c.label}
                  </Chip>
                ))}
              </div>
            </>
          )}

          <p className="text-xs text-[var(--text-muted)]">
            Tap multiple dishes to build a plate in one pass, then confirm below.
          </p>

          <div className="space-y-1.5">
            {pickerTab === "search" && searching ? (
              <p className="py-4 text-center text-xs text-[var(--text-muted)]">Searching...</p>
            ) : displayedPickerFoods.length === 0 ? (
              <p className="py-5 text-center text-xs text-[var(--text-muted)]">
                {pickerTab === "favorites"
                  ? "No favourite foods yet — tap the star on any food to pin it here."
                  : pickerTab === "recent"
                    ? "Your recently logged foods will appear here."
                    : "No matching foods found."}
              </p>
            ) : (
              displayedPickerFoods.map((food) => {
                const isSelected = selectedFoodIds.includes(food.id);
                return (
                  <div
                    key={food.id}
                    className={`flex items-center justify-between gap-2 rounded-[var(--radius-control)] border px-3 py-2.5 text-sm transition ${
                      isSelected
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]/55"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void handleToggleFavorite(food)}
                      aria-label={
                        food.isFavorite
                          ? `Remove ${food.name} from favourites`
                          : `Save ${food.name} to favourites`
                      }
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)]"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          food.isFavorite
                            ? "fill-[var(--secondary)] text-[var(--secondary)]"
                            : ""
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleSelectFood(food.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate font-medium text-[var(--text-primary)]">
                        {food.name}
                      </div>
                      <div className="font-metric text-xs text-[var(--text-secondary)]">
                        {food.defaultServing
                          ? food.defaultServing.label
                          : `100 ${food.basis.toLowerCase()}`}
                        {food.prepType ? ` · ${FOOD_PREP_LABELS[food.prepType]}` : ""}
                        {food.perDefaultServing.kcal !== null
                          ? ` · ~${Math.round(food.perDefaultServing.kcal)} kcal`
                          : ""}
                        {food.perDefaultServing.protein !== null
                          ? ` · ~${food.perDefaultServing.protein}g P`
                          : ""}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleSelectFood(food.id)}
                      aria-pressed={isSelected}
                      aria-label={isSelected ? `Deselect ${food.name}` : `Select ${food.name}`}
                      className={`flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg border text-xs font-medium transition ${
                        isSelected
                          ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                          : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                      }`}
                    >
                      {isSelected ? (
                        <Check className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Meal type + quick template loader */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField
              id="meal-type-select"
              label="Meal type"
              value={mealType}
              onChange={(e) => setMealType(e.target.value as MealType)}
              disabled={isEditing}
            >
              {MEAL_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </SelectField>

            {!isEditing && templates.length > 0 && (
              <SelectField
                id="meal-template-select"
                label="Load template"
                value=""
                onChange={(e) => {
                  if (e.target.value) void applyTemplateDraft(e.target.value);
                }}
              >
                <option value="">Choose a saved template...</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </SelectField>
            )}
          </div>

          {/* One-tap Copy recent meal strip */}
          {!isEditing && recentMeals.length > 0 && items.length === 0 && (
            <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/55 p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                Copy a recent {MEAL_TYPE_LABELS[mealType].toLowerCase()}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recentMeals.map((rm) => {
                  const summary = rm.items
                    .slice(0, 2)
                    .map((i) => i.foodName)
                    .join(" + ");
                  const extra = rm.items.length > 2 ? ` +${rm.items.length - 2}` : "";
                  return (
                    <button
                      key={rm.id}
                      type="button"
                      disabled={copyingMealId === rm.id}
                      onClick={() => void applyRecentMeal(rm)}
                      className="min-h-[38px] rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent-ink)] disabled:opacity-55"
                    >
                      {copyingMealId === rm.id ? "Loading…" : `${summary}${extra}`}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Foods section — opens multi-add picker */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Foods ({items.length})</h3>
                {items.length > 0 && (
                  <p className="font-metric text-xs text-[var(--text-secondary)]">
                    approx. {liveTotals.kcal} kcal · {liveTotals.protein} g protein
                  </p>
                )}
              </div>
              <Button size="sm" variant="secondary" onClick={() => setStep("search")}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add foods
              </Button>
            </div>

            {items.length === 0 ? (
              <p className="rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] p-4 text-center text-xs text-[var(--text-secondary)]">
                No foods added yet. Tap &ldquo;Add foods&rdquo; to select one or more items at once.
              </p>
            ) : (
              <>
                {liveTotals.missingCount > 0 && (
                  <p className="text-xs text-[var(--text-muted)]">
                    approx. totals — some items are missing nutrient data
                  </p>
                )}

                <div className="space-y-2">
                  {items.map((item) => {
                    const unitOptions = [
                      ...item.food.servings.map((s) => ({ value: s.label, label: s.label })),
                      {
                        value: item.food.basis.toLowerCase(),
                        label: item.food.basis.toLowerCase(),
                      },
                    ];
                    const itemCalc = computeItemNutrients(item);

                    return (
                      <div
                        key={item.localId}
                        className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-medium">{item.food.name}</div>
                            {item.food.requiresCooking && (
                              <p className="text-xs font-medium text-[var(--amber-ink)]">
                                Cook thoroughly before eating
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => removeItem(item.localId)}
                            aria-label={`Remove ${item.food.name}`}
                            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <NumberField
                            id={`qty-${item.localId}`}
                            label="Quantity"
                            value={item.quantityRaw}
                            onValueChange={(v) => updateItem(item.localId, { quantityRaw: v })}
                          />
                          <SelectField
                            id={`unit-${item.localId}`}
                            label="Unit"
                            value={item.unit}
                            onChange={(e) => updateItem(item.localId, { unit: e.target.value })}
                          >
                            {unitOptions.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </SelectField>
                        </div>

                        {itemCalc && (
                          <div className="font-metric text-xs text-[var(--text-secondary)]">
                            approx. {itemCalc.basisAmount} {item.food.basis.toLowerCase()}
                            {itemCalc.kcal !== null ? ` · ${Math.round(itemCalc.kcal)} kcal` : ""}
                            {itemCalc.protein !== null ? ` · ${itemCalc.protein} g protein` : ""}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Satisfaction & Fullness — strictly separate, with full descriptive labels */}
          <div className="space-y-4">
            <RatingScaleRow
              label="Satisfaction"
              labels={SATISFACTION_LABELS}
              value={satisfaction}
              onChange={setSatisfaction}
            />

            <RatingScaleRow
              label="Fullness"
              labels={FULLNESS_LABELS}
              value={fullness}
              onChange={setFullness}
            />

            <RatingScaleRow
              label="Appetite before meal"
              labels={APPETITE_LABELS}
              value={appetite}
              onChange={setAppetite}
              optional
            />
          </div>

          <TextField
            id="meal-notes"
            label="Notes"
            optional
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="How was the meal?"
          />

          {!isEditing && items.length > 0 && (
            <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-3">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={saveAsTemplate}
                  onChange={(e) => setSaveAsTemplate(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <BookmarkPlus className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                Save as reusable meal template
              </label>
              {saveAsTemplate && (
                <TextField
                  id="meal-template-name"
                  label="Template name"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="e.g. Hostel breakfast"
                />
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-[var(--danger)]">
              {error}
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}
