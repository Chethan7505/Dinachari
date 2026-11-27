import { BookmarkPlus, Check, Plus, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  APPETITE_LABELS,
  createMeal,
  createMealTemplate,
  fetchFoodDetail,
  fetchFoods,
  fetchMealDraftFromTemplate,
  fetchMealTemplates,
  FULLNESS_LABELS,
  MEAL_TYPE_LABELS,
  SATISFACTION_LABELS,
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
import { Badge, Button, Chip, NumberField, SelectField, Sheet, TextField } from "./ui";

interface DraftItem {
  localId: string;
  food: FoodDetail;
  quantityRaw: string;
  unit: string;
}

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
  if (hour < 9) return "MORNING_SNACK";
  if (hour < 11) return "BREAKFAST";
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

export interface LogMealSheetProps {
  open: boolean;
  onClose: () => void;
  date: string;
  initialMeal?: MealRecord | null;
  initialTemplateId?: string | null;
  onSaved: () => void;
}

export function LogMealSheet({
  open,
  onClose,
  date,
  initialMeal = null,
  initialTemplateId = null,
  onSaved,
}: LogMealSheetProps) {
  const isEditing = Boolean(initialMeal);

  const [mealType, setMealType] = useState<MealType>(() =>
    suggestMealTypeForHour(new Date().getHours())
  );
  const [items, setItems] = useState<DraftItem[]>([]);
  const [satisfaction, setSatisfaction] = useState<number | null>(null);
  const [fullness, setFullness] = useState<number | null>(null);
  const [appetite, setAppetite] = useState<number | null>(null);
  const [notes, setNotes] = useState("");

  // Food search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchCategory, setSearchCategory] = useState<FoodCategory | "ALL">("ALL");
  const [searchResults, setSearchResults] = useState<FoodListItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [addingFoodId, setAddingFoodId] = useState<string | null>(null);

  // Templates
  const [templates, setTemplates] = useState<MealTemplateRecord[]>([]);
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [templateName, setTemplateName] = useState("");

  // Save & post-save habit credits
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMealId, setSavedMealId] = useState<string | null>(null);
  const [creditSuggestions, setCreditSuggestions] = useState<HabitCreditSuggestion[] | null>(null);
  const [selectedCredits, setSelectedCredits] = useState<Record<string, boolean>>({});
  const [confirmingCredits, setConfirmingCredits] = useState(false);

  const applyTemplateDraft = useCallback(async (templateId: string) => {
    try {
      const { draft } = await fetchMealDraftFromTemplate(templateId);
      setMealType(draft.mealType);
      const loaded: DraftItem[] = [];
      for (const item of draft.items) {
        const { food } = await fetchFoodDetail(item.foodId);
        loaded.push({
          localId: crypto.randomUUID(),
          food,
          quantityRaw: String(item.quantity),
          unit: item.unit,
        });
      }
      setItems(loaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load template");
    }
  }, []);

  // Initialize form when opened
  useEffect(() => {
    if (!open) return;
    setError(null);
    setSavedMealId(null);
    setCreditSuggestions(null);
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
  }, [open, initialMeal, initialTemplateId, applyTemplateDraft]);

  // Food search debounce
  useEffect(() => {
    if (!open || creditSuggestions) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void fetchFoods({
        q: searchQuery.trim() || undefined,
        category: searchCategory === "ALL" ? undefined : searchCategory,
        limit: 15,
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
  }, [open, searchQuery, searchCategory, creditSuggestions]);

  async function handleAddFood(foodId: string) {
    setAddingFoodId(foodId);
    setError(null);
    try {
      const { food } = await fetchFoodDetail(foodId);
      const defaultServing = food.servings.find((s) => s.isDefault) ?? food.servings[0];
      const unit = defaultServing ? defaultServing.label : food.basis.toLowerCase();
      const quantityRaw = defaultServing ? "1" : "100";
      setItems((prev) => [
        ...prev,
        {
          localId: crypto.randomUUID(),
          food,
          quantityRaw,
          unit,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add food");
    } finally {
      setAddingFoodId(null);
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

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={
        creditSuggestions
          ? "Tick matching habits?"
          : isEditing
            ? "Edit meal"
            : "Log a meal"
      }
    >
      {creditSuggestions ? (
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
                  {h.alreadyDone && <Badge tone="accent">Already ticked today</Badge>}
                </label>
              );
            })}
          </div>

          {error && (
            <p role="alert" className="text-xs text-[var(--danger)]">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={onClose} disabled={confirmingCredits}>
              Skip
            </Button>
            <Button onClick={() => void handleConfirmCredits()} disabled={confirmingCredits}>
              <Check className="h-4 w-4" aria-hidden="true" />
              {confirmingCredits ? "Confirming..." : "Confirm habits"}
            </Button>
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

          {/* Food search */}
          <div className="space-y-2.5 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3">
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
                className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] pr-3 pl-9 text-sm focus:border-[var(--accent)] focus:outline-none"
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

            <div className="max-h-40 space-y-1.5 overflow-y-auto">
              {searching ? (
                <p className="py-2 text-xs text-[var(--text-muted)]">Searching...</p>
              ) : searchResults.length === 0 ? (
                <p className="py-2 text-xs text-[var(--text-muted)]">No matching foods found.</p>
              ) : (
                searchResults.map((food) => (
                  <div
                    key={food.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{food.name}</div>
                      <div className="text-xs text-[var(--text-secondary)]">
                        {food.defaultServing ? food.defaultServing.label : `100 ${food.basis.toLowerCase()}`}
                        {food.perDefaultServing.kcal !== null
                          ? ` · ~${Math.round(food.perDefaultServing.kcal)} kcal`
                          : ""}
                        {food.perDefaultServing.protein !== null
                          ? ` · ~${food.perDefaultServing.protein} g protein`
                          : ""}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={addingFoodId === food.id}
                      onClick={() => void handleAddFood(food.id)}
                      aria-label={`Add ${food.name}`}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Added items */}
          {items.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Added foods ({items.length})</h3>
                <span className="text-xs text-[var(--text-secondary)]">
                  approx. {liveTotals.kcal} kcal · {liveTotals.protein} g protein
                </span>
              </div>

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
                          className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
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
                        <div className="text-xs text-[var(--text-secondary)]">
                          approx. {itemCalc.basisAmount} {item.food.basis.toLowerCase()}
                          {itemCalc.kcal !== null ? ` · ${Math.round(itemCalc.kcal)} kcal` : ""}
                          {itemCalc.protein !== null ? ` · ${itemCalc.protein} g protein` : ""}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Satisfaction & Fullness — strictly separate */}
          <div className="space-y-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-sm font-medium">Satisfaction</span>
                {satisfaction !== null && (
                  <span className="text-xs text-[var(--text-secondary)]">
                    {SATISFACTION_LABELS[satisfaction]}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Satisfaction rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Chip
                    key={n}
                    selected={satisfaction === n}
                    onClick={() => setSatisfaction(satisfaction === n ? null : n)}
                  >
                    {n}
                  </Chip>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-sm font-medium">Fullness</span>
                {fullness !== null && (
                  <span className="text-xs text-[var(--text-secondary)]">
                    {FULLNESS_LABELS[fullness]}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Fullness rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Chip
                    key={n}
                    selected={fullness === n}
                    onClick={() => setFullness(fullness === n ? null : n)}
                  >
                    {n}
                  </Chip>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-sm font-medium text-[var(--text-secondary)]">
                  Appetite before meal (optional)
                </span>
                {appetite !== null && (
                  <span className="text-xs text-[var(--text-secondary)]">
                    {APPETITE_LABELS[appetite]}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Appetite rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Chip
                    key={n}
                    selected={appetite === n}
                    onClick={() => setAppetite(appetite === n ? null : n)}
                  >
                    {n}
                  </Chip>
                ))}
              </div>
            </div>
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

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={() => void handleSave()} disabled={saving}>
              {saving ? "Saving..." : isEditing ? "Save changes" : "Log meal"}
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
