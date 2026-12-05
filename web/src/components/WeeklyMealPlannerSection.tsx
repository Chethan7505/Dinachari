import { CalendarDays, Check, ChevronLeft, ChevronRight, Copy, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  copyMealPlanWeek,
  createMealPlanEntry,
  deleteMealPlanEntry,
  fetchFoods,
  fetchMealPlans,
  fetchRecipes,
  generateMealPlanGroceries,
  updateMealPlanEntry,
  type FoodListItem,
  type GenerateGroceriesResponse,
  type MealPlanEntryRecord,
  type MealType,
  type RecipeRecord,
} from "../lib/api";
import { todayIsoLocal } from "../lib/format";
import { useI18n } from "../lib/i18n";
import { Badge, Button, Card, NumberField, SelectField, Sheet, Skeleton } from "./ui";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function getMondayIso(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const dow = dt.getUTCDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  dt.setUTCDate(dt.getUTCDate() + offset);
  return dt.toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  return dt.toISOString().slice(0, 10);
}

export function WeeklyMealPlannerSection() {
  const { tr, localizeMealType, localizeDay } = useI18n();
  const [weekStart, setWeekStart] = useState(() => getMondayIso(todayIsoLocal()));
  const [entries, setEntries] = useState<MealPlanEntryRecord[]>([]);
  const [foods, setFoods] = useState<FoodListItem[]>([]);
  const [recipes, setRecipes] = useState<RecipeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add Entry Sheet
  const [addOpen, setAddOpen] = useState(false);
  const [planDate, setPlanDate] = useState(() => todayIsoLocal());
  const [mealType, setMealType] = useState<MealType>("BREAKFAST");
  const [itemSource, setItemSource] = useState<"food" | "recipe">("food");
  const [selectedFoodId, setSelectedFoodId] = useState("");
  const [selectedRecipeId, setSelectedRecipeId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [saving, setSaving] = useState(false);

  // Auto Grocery Preview Sheet
  const [groceryPreview, setGroceryPreview] = useState<GenerateGroceriesResponse | null>(null);
  const [generatingGroceries, setGeneratingGroceries] = useState(false);
  const [confirmingGroceries, setConfirmingGroceries] = useState(false);
  const [copyingWeek, setCopyingWeek] = useState(false);

  const loadWeek = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [planRes, foodRes, recipeRes] = await Promise.all([
        fetchMealPlans(weekStart),
        fetchFoods({ limit: 80 }).catch(() => ({ foods: [] })),
        fetchRecipes().catch(() => ({ recipes: [] })),
      ]);
      setEntries(planRes.entries);
      setFoods(foodRes.foods);
      setRecipes(recipeRes.recipes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load weekly meal planner");
    } finally {
      setLoading(false);
    }
  }, [weekStart]);

  useEffect(() => {
    void loadWeek();
  }, [loadWeek]);

  const weekDays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => ({
        label: DAY_LABELS[i]!,
        iso: addDays(weekStart, i),
      })),
    [weekStart]
  );

  async function handleAddEntry() {
    setError(null);
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) return;

    const food = itemSource === "food" ? foods.find((f) => f.id === selectedFoodId) : null;
    const recipe = itemSource === "recipe" ? recipes.find((r) => r.id === selectedRecipeId) : null;
    if (!food && !recipe) return;

    setSaving(true);
    try {
      await createMealPlanEntry({
        planDate,
        mealType,
        foodId: food?.id ?? null,
        recipeId: recipe?.id ?? null,
        quantity: qty,
        unitLabel: food?.defaultServing?.label ?? recipe?.servingLabel ?? "1 serving",
      });
      setAddOpen(false);
      await loadWeek();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add meal plan entry");
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyPreviousWeek() {
    setCopyingWeek(true);
    setNotice(null);
    setError(null);
    try {
      const prevStart = addDays(weekStart, -7);
      const res = await copyMealPlanWeek(prevStart, weekStart);
      setNotice(
        res.copiedCount > 0
          ? tr(
              `Copied ${res.copiedCount} planned item(s) from last week.`,
              `ಕಳೆದ ವಾರದಿಂದ ${res.copiedCount} ಯೋಜಿತ ಆಹಾರಗಳನ್ನು ನಕಲಿಸಲಾಗಿದೆ.`,
              `पिछले सप्ताह से ${res.copiedCount} नियोजित आइटम कॉपी किए गए।`
            )
          : tr(
              "No planned meals found in the previous week to copy.",
              "ನಕಲಿಸಲು ಕಳೆದ ವಾರದಲ್ಲಿ ಯೋಜಿತ ಊಟಗಳಿಲ್ಲ.",
              "कॉपी करने के लिए पिछले सप्ताह कोई नियोजित भोजन नहीं मिला।"
            )
      );
      await loadWeek();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not copy week");
    } finally {
      setCopyingWeek(false);
    }
  }

  async function handlePreviewGroceries() {
    setGeneratingGroceries(true);
    setError(null);
    setNotice(null);
    try {
      const preview = await generateMealPlanGroceries(weekStart, "preview");
      setGroceryPreview(preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not preview groceries");
    } finally {
      setGeneratingGroceries(false);
    }
  }

  async function handleConfirmGroceries() {
    setConfirmingGroceries(true);
    setError(null);
    try {
      const res = await generateMealPlanGroceries(weekStart, "confirm");
      setGroceryPreview(null);
      setNotice(
        tr(
          `Added ${res.createdCount} item(s) to your Grocery List (${res.skippedExistingCount} already pending).`,
          `ನಿಮ್ಮ ದಿನಸಿ ಪಟ್ಟಿಗೆ ${res.createdCount} ವಸ್ತುಗಳನ್ನು ಸೇರಿಸಲಾಗಿದೆ (${res.skippedExistingCount} ಈಗಾಗಲೇ ಇವೆ).`,
          `आपकी किराना सूची में ${res.createdCount} आइटम जोड़े गए (${res.skippedExistingCount} पहले से मौजूद)।`
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create grocery items");
    } finally {
      setConfirmingGroceries(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text-primary)]">
              <CalendarDays className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              {tr("Weekly Meal Planner & Auto Groceries", "ಸಾಪ್ತಾಹಿಕ ಊಟ ಯೋಜನೆ ಮತ್ತು ಸ್ವಯಂ ದಿನಸಿ", "साप्ताहिक भोजन योजना और ऑटो किराना")}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {tr(
                "Optionally plan your week's PG extras or kettle meals, then auto-generate missing groceries minus pantry stock.",
                "ವಾರದ ಹೆಚ್ಚುವರಿ ಊಟ ಅಥವಾ ಕೆಟಲ್ ಅಡುಗೆಗಳನ್ನು ಯೋಜಿಸಿ ಮತ್ತು ಪ್ಯಾಂಟ್ರಿ ದಾಸ್ತಾನು ಕಳೆದು ದಿನಸಿ ಪಟ್ಟಿ ರಚಿಸಿ.",
                "सप्ताह के अतिरिक्त या केटल भोजन की योजना बनाएँ और पैंट्री स्टॉक घटाकर किराना सूची ऑटो-जेनरेट करें।"
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 px-2 py-1 text-xs">
              <button
                type="button"
                aria-label={tr("Previous week", "ಹಿಂದಿನ ವಾರ", "पिछला सप्ताह")}
                onClick={() => setWeekStart((w) => addDays(w, -7))}
                className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-[var(--bg-surface)]"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="font-metric px-1 font-medium">
                {weekStart} → {addDays(weekStart, 6)}
              </span>
              <button
                type="button"
                aria-label={tr("Next week", "ಮುಂದಿನ ವಾರ", "अगला सप्ताह")}
                onClick={() => setWeekStart((w) => addDays(w, 7))}
                className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-[var(--bg-surface)]"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <Button size="sm" variant="secondary" disabled={copyingWeek} onClick={() => void handleCopyPreviousWeek()}>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {tr("Copy last week", "ಕಳೆದ ವಾರ ನಕಲಿಸಿ", "पिछला सप्ताह कॉपी करें")}
            </Button>

            <Button size="sm" disabled={generatingGroceries} onClick={() => void handlePreviewGroceries()}>
              <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
              {tr("Generate groceries", "ದಿನಸಿ ಪಟ್ಟಿ ರಚಿಸಿ", "किराना सूची बनाएँ")}
            </Button>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-xs text-[var(--danger)]">
            {error}
          </p>
        )}
        {notice && (
          <div
            role="status"
            className="mt-3 rounded-[var(--radius-control)] bg-[var(--accent-soft)]/60 px-3 py-2 text-xs text-[var(--accent-ink)]"
          >
            {notice}
          </div>
        )}
      </Card>

      {loading ? (
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {weekDays.map((day) => {
            const dayEntries = entries.filter((e) => e.planDate === day.iso);
            return (
              <Card key={day.iso} padding="sm" className="flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
                  <div>
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {localizeDay(day.label)}
                    </span>
                    <span className="font-metric ml-2 text-xs text-[var(--text-muted)]">
                      {day.iso}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setPlanDate(day.iso);
                      setItemSource("food");
                      setSelectedFoodId(foods[0]?.id ?? "");
                      setSelectedRecipeId(recipes[0]?.id ?? "");
                      setQuantity("1");
                      setAddOpen(true);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {tr("Plan", "ಯೋಜಿಸಿ", "जोड़ें")}
                  </Button>
                </div>

                {dayEntries.length === 0 ? (
                  <p className="py-2 text-xs text-[var(--text-muted)]">
                    {tr("Nothing planned — flexible day.", "ಯಾವುದೇ ಯೋಜನೆ ಇಲ್ಲ — ಮುಕ್ತ ದಿನ.", "कुछ तय नहीं — लचीला दिन।")}
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {dayEntries.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-surface-muted)]/60 px-2.5 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-[var(--text-primary)] truncate">
                              {entry.foodName ?? entry.recipeName ?? "Planned meal"}
                            </span>
                            {entry.status === "LOGGED" && (
                              <Badge tone="accent">{tr("Done", "ಮುಗಿದಿದೆ", "पूर्ण")}</Badge>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            {localizeMealType(entry.mealType)} · {entry.quantity} × {entry.unitLabel}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            aria-label={tr("Mark done", "ಮುಗಿದಿದೆ ಎಂದು ಗುರುತಿಸಿ", "पूर्ण चिह्नित करें")}
                            onClick={() =>
                              void updateMealPlanEntry(entry.id, {
                                status: entry.status === "LOGGED" ? "PLANNED" : "LOGGED",
                              }).then(loadWeek)
                            }
                            className={`flex h-8 w-8 items-center justify-center rounded-md hover:bg-[var(--bg-surface)] ${
                              entry.status === "LOGGED" ? "text-[var(--accent)]" : "text-[var(--text-muted)]"
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={tr("Delete planned item", "ಯೋಜಿತ ವಸ್ತು ಅಳಿಸಿ", "नियोजित आइटम हटाएँ")}
                            onClick={() => void deleteMealPlanEntry(entry.id).then(loadWeek)}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--danger)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Add Planned Item Sheet */}
      <Sheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={tr("Add to weekly plan", "ಸಾಪ್ತಾಹಿಕ ಯೋಜನೆಗೆ ಸೇರಿಸಿ", "साप्ताहिक योजना में जोड़ें")}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              {tr("Cancel", "ರದ್ದು", "रद्द करें")}
            </Button>
            <Button disabled={saving} onClick={() => void handleAddEntry()}>
              {saving
                ? tr("Adding...", "ಸೇರಿಸಲಾಗುತ್ತಿದೆ...", "जोड़ा जा रहा है...")
                : tr("Add meal", "ಊಟ ಸೇರಿಸಿ", "भोजन जोड़ें")}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              id="plan-meal-type"
              label={tr("Meal slot", "ಊಟದ ಸಮಯ", "भोजन समय")}
              value={mealType}
              onChange={(e) => setMealType(e.target.value as MealType)}
            >
              {(["BREAKFAST", "MORNING_SNACK", "LUNCH", "EVENING_SNACK", "DINNER", "OTHER"] as MealType[]).map(
                (mt) => (
                  <option key={mt} value={mt}>
                    {localizeMealType(mt)}
                  </option>
                )
              )}
            </SelectField>

            <SelectField
              id="plan-source"
              label={tr("Source", "ಮೂಲ", "स्रोत")}
              value={itemSource}
              onChange={(e) => setItemSource(e.target.value as "food" | "recipe")}
            >
              <option value="food">{tr("Food library", "ಆಹಾರ ಕೋಶ", "खाद्य लाइब्रेरी")}</option>
              {recipes.length > 0 && (
                <option value="recipe">{tr("My recipes", "ನನ್ನ ಪಾಕವಿಧಾನಗಳು", "मेरी रेसिपीज़")}</option>
              )}
            </SelectField>
          </div>

          {itemSource === "food" ? (
            <SelectField
              id="plan-food"
              label={tr("Select food", "ಆಹಾರ ಆಯ್ಕೆಮಾಡಿ", "भोजन चुनें")}
              value={selectedFoodId}
              onChange={(e) => setSelectedFoodId(e.target.value)}
            >
              {foods.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </SelectField>
          ) : (
            <SelectField
              id="plan-recipe"
              label={tr("Select recipe", "ಪಾಕವಿಧಾನ ಆಯ್ಕೆಮಾಡಿ", "रेसिपी चुनें")}
              value={selectedRecipeId}
              onChange={(e) => setSelectedRecipeId(e.target.value)}
            >
              {recipes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </SelectField>
          )}

          <NumberField
            id="plan-qty"
            label={tr("Servings / Quantity", "ಪ್ರಮಾಣ", "मात्रा / सर्विंग्स")}
            value={quantity}
            onValueChange={setQuantity}
            placeholder="1"
          />
        </div>
      </Sheet>

      {/* Auto Grocery Preview Sheet */}
      <Sheet
        open={Boolean(groceryPreview)}
        onClose={() => setGroceryPreview(null)}
        title={tr("Auto-generated grocery preview", "ಸ್ವಯಂ ದಿನಸಿ ಪಟ್ಟಿ ಪೂರ್ವವೀಕ್ಷಣೆ", "ऑटो किराना सूची पूर्वावलोकन")}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setGroceryPreview(null)}>
              {tr("Close", "ಮುಚ್ಚಿ", "बंद करें")}
            </Button>
            {groceryPreview && groceryPreview.items.length > 0 && (
              <Button disabled={confirmingGroceries} onClick={() => void handleConfirmGroceries()}>
                {confirmingGroceries
                  ? tr("Adding...", "ಸೇರಿಸಲಾಗುತ್ತಿದೆ...", "जोड़ा जा रहा है...")
                  : tr("Add to Grocery List", "ದಿನಸಿ ಪಟ್ಟಿಗೆ ಸೇರಿಸಿ", "किराना सूची में जोड़ें")}
              </Button>
            )}
          </div>
        }
      >
        {groceryPreview && (
          <div className="space-y-3 text-xs">
            <p className="text-[var(--text-secondary)]">
              {tr(
                "Missing quantities after subtracting your current pantry stock:",
                "ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಪ್ಯಾಂಟ್ರಿ ದಾಸ್ತಾನು ಕಳೆದ ನಂತರ ಅಗತ್ಯವಿರುವ ಪ್ರಮಾಣ:",
                "आपके मौजूदा पैंट्री स्टॉक को घटाने के बाद आवश्यक मात्रा:"
              )}
            </p>
            {groceryPreview.items.length === 0 ? (
              <p className="rounded-lg bg-[var(--bg-surface-muted)] p-3 text-[var(--text-secondary)]">
                {tr(
                  "You already have everything in stock (or no planned meals for this week yet).",
                  "ಎಲ್ಲಾ ವಸ್ತುಗಳು ಈಗಾಗಲೇ ದಾಸ್ತಾನಿನಲ್ಲಿವೆ (ಅಥವಾ ಈ ವಾರಕ್ಕೆ ಯಾವುದೇ ಯೋಜಿತ ಊಟವಿಲ್ಲ).",
                  "सभी आइटम पहले से स्टॉक में हैं (या इस सप्ताह कोई नियोजित भोजन नहीं है)।"
                )}
              </p>
            ) : (
              <>
                <ul className="space-y-1.5">
                  {groceryPreview.items.map((item) => (
                    <li
                      key={`${item.name}-${item.unit}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] px-3 py-2"
                    >
                      <div>
                        <div className="font-medium text-[var(--text-primary)]">{item.name}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {tr("Need", "ಅಗತ್ಯ", "ज़रूरत")} {item.neededQuantity} {item.unit} ·{" "}
                          {tr("In stock", "ದಾಸ್ತಾನು", "स्टॉक में")} {item.inStockQuantity} {item.unit}
                        </div>
                      </div>
                      <div className="text-right font-metric">
                        <div className="font-semibold text-[var(--accent-ink)]">
                          + {item.toBuyQuantity} {item.unit}
                        </div>
                        {item.estimatedCostInr !== null && (
                          <div className="text-[11px] text-[var(--text-muted)]">
                            ~₹{item.estimatedCostInr}
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
                {groceryPreview.totalEstimatedCostInr > 0 && (
                  <div className="flex items-center justify-between rounded-lg bg-[var(--accent-soft)]/50 px-3 py-2 font-medium text-[var(--accent-ink)]">
                    <span>{tr("Estimated total (from price history)", "ಅಂದಾಜು ಮೊತ್ತ", "अनुमानित कुल")}</span>
                    <span className="font-metric">~₹{groceryPreview.totalEstimatedCostInr}</span>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}
