import { Plus, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  Card,
  Chip,
  ConfirmSheet,
  EmptyState,
  NumberField,
  SelectField,
  Sheet,
  Skeleton,
  TextField,
} from "../components/ui";
import {
  createCustomFood,
  deleteCustomFood,
  fetchFoodDetail,
  fetchFoods,
  updateCustomFood,
  type CustomFoodPayload,
  type FoodBasis,
  type FoodCategory,
  type FoodDetail,
  type FoodDietType,
  type FoodListItem,
} from "../lib/api";
import { parseDecimalInput } from "../lib/format";

const CATEGORY_OPTIONS: Array<{ value: FoodCategory | "ALL"; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "PREPARED_DISH", label: "Dishes" },
  { value: "PROTEIN", label: "Protein" },
  { value: "PULSE", label: "Pulses" },
  { value: "DAIRY", label: "Dairy" },
  { value: "GRAIN", label: "Grains" },
  { value: "FRUIT", label: "Fruits" },
  { value: "VEGETABLE", label: "Vegetables" },
  { value: "NUTS_SEEDS", label: "Nuts & seeds" },
  { value: "OTHER", label: "Other" },
];

function dietLabel(diet: FoodDietType): string {
  if (diet === "VEG") return "Veg";
  if (diet === "EGG") return "Egg";
  return "Non-veg";
}

export function FoodsPage() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FoodCategory | "ALL">("ALL");
  const [foods, setFoods] = useState<FoodListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedFood, setSelectedFood] = useState<FoodDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingFoodId, setEditingFoodId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState("");
  const [categoryInput, setCategoryInput] = useState<FoodCategory>("OTHER");
  const [dietInput, setDietInput] = useState<FoodDietType>("VEG");
  const [basisInput, setBasisInput] = useState<FoodBasis>("G");
  const [kcalInput, setKcalInput] = useState("");
  const [proteinInput, setProteinInput] = useState("");
  const [carbsInput, setCarbsInput] = useState("");
  const [fatInput, setFatInput] = useState("");
  const [fibreInput, setFibreInput] = useState("");
  const [servingLabelInput, setServingLabelInput] = useState("1 serving");
  const [servingAmountInput, setServingAmountInput] = useState("100");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteFood, setConfirmDeleteFood] = useState<FoodDetail | null>(null);
  const [deletingFood, setDeletingFood] = useState(false);
  const [deleteFoodError, setDeleteFoodError] = useState<string | null>(null);

  const loadFoods = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchFoods({
        q: query.trim() || undefined,
        category: category === "ALL" ? undefined : category,
        limit: 60,
      });
      setFoods(res.foods);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load foods");
    } finally {
      setLoading(false);
    }
  }, [query, category]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadFoods();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadFoods]);

  async function openDetail(id: string) {
    setDetailLoading(true);
    try {
      const res = await fetchFoodDetail(id);
      setSelectedFood(res.food);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load food details");
    } finally {
      setDetailLoading(false);
    }
  }

  function openCreateForm() {
    setEditingFoodId(null);
    setNameInput("");
    setCategoryInput("OTHER");
    setDietInput("VEG");
    setBasisInput("G");
    setKcalInput("");
    setProteinInput("");
    setCarbsInput("");
    setFatInput("");
    setFibreInput("");
    setServingLabelInput("1 serving");
    setServingAmountInput("100");
    setFormError(null);
    setFormOpen(true);
  }

  function openEditForm(food: FoodDetail) {
    const findVal = (key: string) => {
      const match = food.nutrients.find((n) => n.nutrientKey === key);
      return match ? String(match.amountPer100) : "";
    };
    const defaultServing =
      food.servings.find((s) => s.isDefault) ?? food.servings[0];

    setEditingFoodId(food.id);
    setNameInput(food.name);
    setCategoryInput(food.category);
    setDietInput(food.dietType);
    setBasisInput(food.basis);
    setKcalInput(findVal("kcal"));
    setProteinInput(findVal("protein"));
    setCarbsInput(findVal("carbs"));
    setFatInput(findVal("fat"));
    setFibreInput(findVal("fibre"));
    setServingLabelInput(defaultServing?.label ?? "1 serving");
    setServingAmountInput(String(defaultServing?.amountInBasis ?? 100));
    setFormError(null);
    setSelectedFood(null);
    setFormOpen(true);
  }

  async function handleSaveCustomFood(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    const kcal = parseDecimalInput(kcalInput);
    const protein = parseDecimalInput(proteinInput);
    const carbs = parseDecimalInput(carbsInput);
    const fat = parseDecimalInput(fatInput);
    const fibre = parseDecimalInput(fibreInput);
    const servingAmt = parseDecimalInput(servingAmountInput);

    if (!nameInput.trim()) {
      setFormError("Please enter a food name.");
      return;
    }
    if (kcal === null || Number.isNaN(kcal) || kcal < 0 || kcal > 1000) {
      setFormError("Enter valid energy (kcal per 100, between 0 and 1000).");
      return;
    }
    if (protein === null || Number.isNaN(protein) || protein < 0 || protein > 100) {
      setFormError("Enter valid protein (g per 100, between 0 and 100).");
      return;
    }
    if (!servingLabelInput.trim() || servingAmt === null || Number.isNaN(servingAmt) || servingAmt <= 0) {
      setFormError("Enter a valid serving label and positive amount.");
      return;
    }

    const payload: CustomFoodPayload = {
      name: nameInput.trim(),
      category: categoryInput,
      dietType: dietInput,
      basis: basisInput,
      reference: "Package nutrition label / user entry",
      confidence: "LABEL",
      nutrients: {
        kcal,
        protein,
        carbs: carbs !== null && !Number.isNaN(carbs) ? carbs : null,
        fat: fat !== null && !Number.isNaN(fat) ? fat : null,
        fibre: fibre !== null && !Number.isNaN(fibre) ? fibre : null,
      },
      servings: [
        {
          label: servingLabelInput.trim(),
          amountInBasis: servingAmt,
          isDefault: true,
        },
      ],
    };

    setSaving(true);
    try {
      if (editingFoodId) {
        await updateCustomFood(editingFoodId, payload);
      } else {
        await createCustomFood(payload);
      }
      setFormOpen(false);
      await loadFoods();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save custom food");
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDeleteFood() {
    if (!confirmDeleteFood) return;
    setDeletingFood(true);
    setDeleteFoodError(null);
    try {
      await deleteCustomFood(confirmDeleteFood.id);
      setConfirmDeleteFood(null);
      setSelectedFood(null);
      await loadFoods();
    } catch (err) {
      setDeleteFoodError(err instanceof Error ? err.message : "Could not delete custom food");
    } finally {
      setDeletingFood(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Foods</h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Search shared foods or add your own from a package label.
          </p>
        </div>
        <Button size="sm" onClick={openCreateForm}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add custom food
        </Button>
      </div>

      <div className="relative">
        <Search
          className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--text-muted)]"
          aria-hidden="true"
        />
        <input
          type="search"
          aria-label="Search foods"
          placeholder="Search idli, bele saru, egg, paneer…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2.5 pr-3.5 pl-10 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {CATEGORY_OPTIONS.map((opt) => (
          <Chip
            key={opt.value}
            pill
            selected={category === opt.value}
            onClick={() => setCategory(opt.value)}
            className="shrink-0 text-xs"
          >
            {opt.label}
          </Chip>
        ))}
      </div>

      {loading ? (
        <div className="space-y-2.5">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : error ? (
        <Card className="text-center">
          <p role="alert" className="text-sm text-[var(--danger)]">
            {error}
          </p>
          <Button className="mt-3" size="sm" onClick={() => void loadFoods()}>
            Try again
          </Button>
        </Card>
      ) : foods.length === 0 ? (
        <EmptyState
          title="No matching foods"
          description="Try another spelling or add a custom food from a package label."
          action={
            <Button variant="secondary" size="sm" onClick={openCreateForm}>
              Add custom food
            </Button>
          }
        />
      ) : (
        <ul className="space-y-2">
          {foods.map((food) => (
            <li key={food.id}>
              <button
                type="button"
                onClick={() => void openDetail(food.id)}
                className="flex min-h-[64px] w-full items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left transition hover:bg-[var(--bg-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-semibold">{food.name}</span>
                    <Badge>{dietLabel(food.dietType)}</Badge>
                    {food.ownerUserId && <Badge tone="accent">Yours</Badge>}
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-secondary)]">
                    {food.defaultServing
                      ? `${food.defaultServing.label} (${food.defaultServing.amountInBasis} ${food.basis.toLowerCase()})`
                      : `Per 100 ${food.basis.toLowerCase()}`}
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <div className="text-sm font-semibold text-[var(--accent-ink)]">
                    {food.perDefaultServing.kcal !== null
                      ? `${food.perDefaultServing.kcal} kcal`
                      : "—"}
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {food.perDefaultServing.protein !== null
                      ? `${food.perDefaultServing.protein} g protein`
                      : "Protein unknown"}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Food detail Sheet */}
      <Sheet
        open={Boolean(selectedFood) || detailLoading}
        onClose={() => setSelectedFood(null)}
        title={selectedFood?.name ?? "Loading food…"}
      >
        {detailLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : (
          selectedFood && (
            <div className="max-h-[70dvh] space-y-4 overflow-y-auto pr-1 text-sm">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge>{dietLabel(selectedFood.dietType)}</Badge>
                {selectedFood.nutrition?.confidence === "ESTIMATED_RECIPE" && (
                  <Badge tone="amber">Approximate</Badge>
                )}
                {selectedFood.ownerUserId && <Badge tone="accent">Custom food</Badge>}
              </div>

              {selectedFood.notes && (
                <p className="text-xs text-[var(--text-secondary)]">{selectedFood.notes}</p>
              )}

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Servings
                </h3>
                <ul className="mt-1.5 space-y-1 text-xs">
                  {selectedFood.servings.map((s) => (
                    <li key={s.id} className="flex justify-between">
                      <span>{s.label}</span>
                      <span className="text-[var(--text-secondary)]">
                        {s.amountInBasis} {selectedFood.basis.toLowerCase()}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Per 100 {selectedFood.basis.toLowerCase()}
                </h3>
                <ul className="mt-1.5 divide-y divide-[var(--border-subtle)] text-xs">
                  {selectedFood.nutrients.map((n) => (
                    <li key={n.id} className="flex justify-between py-1.5">
                      <span>{n.nutrient.name}</span>
                      <span className="font-medium">
                        {n.amountPer100} {n.nutrient.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {selectedFood.nutrition && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Source: {selectedFood.nutrition.reference}
                </p>
              )}

              {selectedFood.ownerUserId && (
                <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openEditForm(selectedFood)}
                  >
                    Edit food
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      const target = selectedFood;
                      setSelectedFood(null);
                      setDeleteFoodError(null);
                      setConfirmDeleteFood(target);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </Button>
                </div>
              )}
            </div>
          )
        )}
      </Sheet>

      {/* Add/Edit Custom Food Sheet */}
      <Sheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingFoodId ? "Edit custom food" : "Add custom food"}
      >
        <form
          onSubmit={handleSaveCustomFood}
          noValidate
          className="max-h-[72dvh] space-y-3.5 overflow-y-auto pr-1"
        >
          <TextField
            id="custom-food-name"
            label="Food name"
            placeholder="e.g. Nandini Paneer"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
          />

          <div className="grid grid-cols-2 gap-3">
            <SelectField
              id="custom-food-category"
              label="Category"
              value={categoryInput}
              onChange={(e) => setCategoryInput(e.target.value as FoodCategory)}
            >
              {CATEGORY_OPTIONS.filter((c) => c.value !== "ALL").map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </SelectField>

            <SelectField
              id="custom-food-diet"
              label="Diet type"
              value={dietInput}
              onChange={(e) => setDietInput(e.target.value as FoodDietType)}
            >
              <option value="VEG">Veg</option>
              <option value="EGG">Egg</option>
              <option value="NON_VEG">Non-veg</option>
            </SelectField>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <SelectField
              id="custom-food-basis"
              label="Label basis"
              value={basisInput}
              onChange={(e) => setBasisInput(e.target.value as FoodBasis)}
            >
              <option value="G">Per 100 g</option>
              <option value="ML">Per 100 ml</option>
            </SelectField>

            <NumberField
              id="custom-food-kcal"
              label={`Energy (per 100 ${basisInput.toLowerCase()})`}
              value={kcalInput}
              onValueChange={setKcalInput}
              unit="kcal"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <NumberField
              id="custom-food-protein"
              label="Protein"
              value={proteinInput}
              onValueChange={setProteinInput}
              unit="g"
            />
            <NumberField
              id="custom-food-carbs"
              label="Carbs"
              optional
              value={carbsInput}
              onValueChange={setCarbsInput}
              unit="g"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <NumberField
              id="custom-food-fat"
              label="Fat"
              optional
              value={fatInput}
              onValueChange={setFatInput}
              unit="g"
            />
            <NumberField
              id="custom-food-fibre"
              label="Fibre"
              optional
              value={fibreInput}
              onValueChange={setFibreInput}
              unit="g"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TextField
              id="custom-food-serving-label"
              label="Default serving"
              value={servingLabelInput}
              onChange={(e) => setServingLabelInput(e.target.value)}
            />
            <NumberField
              id="custom-food-serving-amt"
              label="Serving size"
              value={servingAmountInput}
              onValueChange={setServingAmountInput}
              unit={basisInput.toLowerCase()}
            />
          </div>

          {formError && (
            <p role="alert" className="text-xs text-[var(--danger)]">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setFormOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : editingFoodId ? "Save changes" : "Save food"}
            </Button>
          </div>
        </form>
      </Sheet>

      <ConfirmSheet
        open={Boolean(confirmDeleteFood)}
        onClose={() => {
          if (!deletingFood) setConfirmDeleteFood(null);
        }}
        title="Delete custom food?"
        description={`Delete "${confirmDeleteFood?.name ?? ""}" from your food library? Past meals using it will remain intact.`}
        confirmLabel="Delete food"
        busy={deletingFood}
        error={deleteFoodError}
        onConfirm={() => void handleConfirmDeleteFood()}
      />
    </div>
  );
}

export default FoodsPage;
