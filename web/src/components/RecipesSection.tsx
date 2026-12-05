import { ChefHat, Plus, Search, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  createRecipe,
  deleteRecipe,
  fetchFoods,
  fetchRecipes,
  FOOD_PREP_LABELS,
  type FoodListItem,
  type FoodPrepType,
  type RecipeRecord,
} from "../lib/api";
import { parseDecimalInput } from "../lib/format";
import {
  Button,
  Card,
  ConfirmSheet,
  EmptyState,
  NumberField,
  SelectField,
  Sheet,
  Skeleton,
  TextField,
} from "./ui";

interface DraftIngredient {
  foodId: string;
  foodName: string;
  quantity: string;
  unitLabel: string;
  perServingKcal: number | null;
  perServingProtein: number | null;
}

interface RecipesSectionProps {
  onRecipeSaved?: () => Promise<void> | void;
}

export function RecipesSection({ onRecipeSaved }: RecipesSectionProps) {
  const [recipes, setRecipes] = useState<RecipeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [builderOpen, setBuilderOpen] = useState(false);
  const [name, setName] = useState("");
  const [prepType, setPrepType] = useState<FoodPrepType>("KETTLE");
  const [servingsCount, setServingsCount] = useState("1");
  const [servingLabel, setServingLabel] = useState("1 bowl");
  const [notes, setNotes] = useState("");
  const [ingredients, setIngredients] = useState<DraftIngredient[]>([]);

  const [searchQ, setSearchQ] = useState("");
  const [searchResults, setSearchResults] = useState<FoodListItem[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<RecipeRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadRecipes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchRecipes();
      setRecipes(res.recipes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load recipes");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRecipes();
  }, [loadRecipes]);

  useEffect(() => {
    if (!builderOpen) return;
    const timer = window.setTimeout(() => {
      void fetchFoods({ q: searchQ.trim() || undefined, limit: 10 })
        .then((res) => setSearchResults(res.foods))
        .catch(() => setSearchResults([]));
    }, 140);
    return () => window.clearTimeout(timer);
  }, [builderOpen, searchQ]);

  function openBuilder() {
    setName("");
    setPrepType("KETTLE");
    setServingsCount("1");
    setServingLabel("1 bowl");
    setNotes("");
    setIngredients([]);
    setSearchQ("");
    setFormError(null);
    setBuilderOpen(true);
  }

  function addIngredient(food: FoodListItem) {
    if (ingredients.some((i) => i.foodId === food.id)) return;
    setIngredients((prev) => [
      ...prev,
      {
        foodId: food.id,
        foodName: food.name,
        quantity: "1",
        unitLabel: food.defaultServing?.label ?? (food.basis === "ML" ? "100 ml" : "100 g"),
        perServingKcal: food.perDefaultServing.kcal,
        perServingProtein: food.perDefaultServing.protein,
      },
    ]);
  }

  const servingsNum = Math.max(1, parseDecimalInput(servingsCount) || 1);
  const livePreview = ingredients.reduce(
    (acc, item) => {
      const qty = parseDecimalInput(item.quantity);
      const safeQty = qty && qty > 0 ? qty : 0;
      if (item.perServingKcal !== null) acc.kcal += item.perServingKcal * safeQty;
      if (item.perServingProtein !== null) acc.protein += item.perServingProtein * safeQty;
      return acc;
    },
    { kcal: 0, protein: 0 }
  );

  async function handleSaveRecipe() {
    setFormError(null);
    if (!name.trim()) {
      setFormError("Give your recipe a name (e.g. Kettle Oats + Peanuts Bowl).");
      return;
    }
    const parsedServings = parseDecimalInput(servingsCount);
    if (parsedServings === null || Number.isNaN(parsedServings) || parsedServings <= 0) {
      setFormError("Servings count must be positive.");
      return;
    }
    if (ingredients.length === 0) {
      setFormError("Add at least one ingredient.");
      return;
    }

    const mappedIngredients: Array<{ foodId: string; quantity: number; unitLabel: string }> = [];
    for (const ing of ingredients) {
      const q = parseDecimalInput(ing.quantity);
      if (q === null || Number.isNaN(q) || q <= 0) {
        setFormError(`Enter a positive quantity for ${ing.foodName}.`);
        return;
      }
      mappedIngredients.push({
        foodId: ing.foodId,
        quantity: q,
        unitLabel: ing.unitLabel.trim() || "1 serving",
      });
    }

    setSaving(true);
    try {
      await createRecipe({
        name: name.trim(),
        prepType,
        servingsCount: parsedServings,
        servingLabel: servingLabel.trim() || "1 bowl",
        notes: notes.trim() || null,
        ingredients: mappedIngredients,
      });
      setBuilderOpen(false);
      await loadRecipes();
      await onRecipeSaved?.();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save recipe");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await deleteRecipe(confirmDelete.id);
      setConfirmDelete(null);
      await loadRecipes();
      await onRecipeSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete recipe");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--text-secondary)]">
          Combine PG-room or kettle ingredients into one reusable dish. Saved recipes also appear
          in your Food Library and Meal Logger with approximate per-serving nutrition.
        </p>
        <Button size="sm" onClick={openBuilder}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New PG / kettle recipe
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-xs text-[var(--danger)]">
          {error}
        </p>
      )}

      {loading ? (
        <div className="grid gap-3 lg:grid-cols-2">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : recipes.length === 0 ? (
        <EmptyState
          title="No custom recipes yet"
          description="Save go-to combos like Oats + Milk + Peanuts or Kettle Boiled Eggs + Banana so you can log them in one tap."
          action={
            <Button size="sm" variant="secondary" onClick={openBuilder}>
              <ChefHat className="h-4 w-4" aria-hidden="true" />
              Build your first recipe
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {recipes.map((recipe) => (
            <Card key={recipe.id} padding="md">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                    {recipe.name}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    {FOOD_PREP_LABELS[recipe.prepType]} · {recipe.servingsCount} ×{" "}
                    {recipe.servingLabel} (approx. {Math.round(recipe.servingGrams)} g)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(recipe)}
                  aria-label={`Delete recipe ${recipe.name}`}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-3 text-xs">
                <span className="font-metric font-semibold text-[var(--accent-ink)]">
                  approx.{" "}
                  {recipe.perServing.kcal !== null
                    ? `${Math.round(recipe.perServing.kcal)} kcal`
                    : "—"}
                </span>
                <span className="font-metric text-[var(--text-secondary)]">
                  {recipe.perServing.protein !== null
                    ? `${recipe.perServing.protein.toFixed(1)} g protein`
                    : "Protein unknown"}
                </span>
                <span className="text-[var(--text-muted)]">per {recipe.servingLabel}</span>
              </div>

              <p className="mt-2 line-clamp-2 text-xs text-[var(--text-muted)]">
                {recipe.ingredients
                  .map((i) => `${i.quantity} × ${i.unitLabel} ${i.foodName}`)
                  .join(" + ")}
              </p>
            </Card>
          ))}
        </div>
      )}

      {/* Recipe Builder Sheet */}
      <Sheet open={builderOpen} onClose={() => setBuilderOpen(false)} title="Build PG / Kettle Recipe">
        <div className="max-h-[75dvh] space-y-4 overflow-y-auto pr-1 text-sm">
          {formError && (
            <p
              role="alert"
              className="rounded-[var(--radius-control)] border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
            >
              {formError}
            </p>
          )}

          <TextField
            id="recipe-name"
            label="Recipe name"
            placeholder="e.g. Kettle Protein Oats Bowl"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <div className="grid grid-cols-3 gap-2.5">
            <SelectField
              id="recipe-prep"
              label="Prep"
              value={prepType}
              onChange={(e) => setPrepType(e.target.value as FoodPrepType)}
            >
              <option value="NO_COOK">No-cook</option>
              <option value="KETTLE">Kettle</option>
              <option value="READY_TO_EAT">Ready</option>
              <option value="STOVE">Stove</option>
            </SelectField>
            <NumberField
              id="recipe-servings"
              label="Servings"
              value={servingsCount}
              onValueChange={setServingsCount}
            />
            <TextField
              id="recipe-serving-label"
              label="Serving label"
              value={servingLabel}
              onChange={(e) => setServingLabel(e.target.value)}
            />
          </div>

          {/* Search & add ingredients */}
          <div className="space-y-2">
            <label htmlFor="recipe-ing-search" className="block text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Add ingredients
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                id="recipe-ing-search"
                type="search"
                placeholder="Search oats, milk, peanut butter, banana, egg…"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                className="min-h-[42px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 pr-3 pl-9 text-sm"
              />
            </div>
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-1.5">
              {searchResults.map((f) => {
                const alreadyAdded = ingredients.some((i) => i.foodId === f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    disabled={alreadyAdded}
                    onClick={() => addIngredient(f)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-[var(--bg-surface)] disabled:opacity-50"
                  >
                    <span className="truncate font-medium text-[var(--text-primary)]">{f.name}</span>
                    <span className="shrink-0 text-[var(--accent-ink)]">
                      {alreadyAdded ? "Added" : "+ Add"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected ingredients */}
          {ingredients.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  Selected ({ingredients.length})
                </span>
                <span className="font-metric text-[var(--accent-ink)]">
                  approx. {Math.round(livePreview.kcal / servingsNum)} kcal ·{" "}
                  {(livePreview.protein / servingsNum).toFixed(1)} g P / serving
                </span>
              </div>
              <ul className="space-y-2">
                {ingredients.map((ing) => (
                  <li
                    key={ing.foodId}
                    className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium">{ing.foodName}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{ing.unitLabel}</div>
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Quantity for ${ing.foodName}`}
                      value={ing.quantity}
                      onChange={(e) =>
                        setIngredients((prev) =>
                          prev.map((row) =>
                            row.foodId === ing.foodId ? { ...row, quantity: e.target.value } : row
                          )
                        )
                      }
                      className="font-metric w-16 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 text-center text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setIngredients((prev) => prev.filter((row) => row.foodId !== ing.foodId))
                      }
                      aria-label={`Remove ${ing.foodName}`}
                      className="rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--danger)]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <TextField
            id="recipe-notes"
            label="Notes"
            optional
            placeholder="e.g. Soak oats 10 mins in hot kettle water"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" onClick={() => setBuilderOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => void handleSaveRecipe()} disabled={saving}>
              {saving ? "Saving…" : "Save recipe"}
            </Button>
          </div>
        </div>
      </Sheet>

      <ConfirmSheet
        open={Boolean(confirmDelete)}
        onClose={() => {
          if (!deleting) setConfirmDelete(null);
        }}
        title="Delete recipe?"
        description={`Delete "${confirmDelete?.name ?? ""}"? Past meals logged with it will remain intact.`}
        confirmLabel="Delete recipe"
        busy={deleting}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
