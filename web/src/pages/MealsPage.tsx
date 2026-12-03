import { Bookmark, Edit2, Plus, Sparkles, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { AiFoodEstimateSheet } from "../components/AiFoodEstimateSheet";
import { LogMealSheet } from "../components/LogMealSheet";
import { Badge, Button, Card, ConfirmSheet, DateNavigator, EmptyState, Skeleton } from "../components/ui";
import {
  deleteMeal,
  deleteMealTemplate,
  fetchDashboard,
  fetchMeals,
  fetchMealTemplates,
  FULLNESS_LABELS,
  MEAL_TYPE_LABELS,
  SATISFACTION_LABELS,
  type MealRecord,
  type MealsDayResponse,
  type MealTemplateRecord,
} from "../lib/api";
import { formatMealItemQuantity } from "../lib/format";

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export function MealsPage() {
  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [today, setToday] = useState<string>("");
  const [data, setData] = useState<MealsDayResponse | null>(null);
  const [templates, setTemplates] = useState<MealTemplateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [aiSheetOpen, setAiSheetOpen] = useState(false);
  const [editingMeal, setEditingMeal] = useState<MealRecord | null>(null);
  const [templateToLoad, setTemplateToLoad] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    type: "meal" | "template";
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadMeals = useCallback(async (date?: string) => {
    setLoading(true);
    setError(null);
    try {
      const [mealsRes, dashRes, tplRes] = await Promise.all([
        fetchMeals(date),
        fetchDashboard(date),
        fetchMealTemplates(),
      ]);
      setData(mealsRes);
      setToday(dashRes.today);
      setTemplates(tplRes.templates);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load meals");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMeals(selectedDate);
  }, [loadMeals, selectedDate]);

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      if (confirmDelete.type === "meal") {
        await deleteMeal(confirmDelete.id);
      } else {
        await deleteMealTemplate(confirmDelete.id);
      }
      setConfirmDelete(null);
      await loadMeals(data?.date);
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : confirmDelete.type === "meal"
            ? "Could not delete meal"
            : "Could not delete template"
      );
    } finally {
      setDeleting(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <Card className="text-center">
        <p role="alert" className="text-sm text-[var(--danger)]">
          {error}
        </p>
        <Button className="mt-4" onClick={() => void loadMeals(selectedDate)}>
          Try again
        </Button>
      </Card>
    );
  }

  if (!data) return null;

  const totals = data.dayTotals.totals;
  const approxTag = "approx.";

  return (
    <div className="space-y-6">
      {/* Header + DateNavigator */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Meals</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Track what you ate and how each meal felt.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DateNavigator
            date={data.date}
            today={today || data.date}
            canGoNext={Boolean(today && data.date < today)}
            onChange={(next) => setSelectedDate(next)}
          />
          {data.isEditable && (
            <>
              <Button
                variant="secondary"
                onClick={() => setAiSheetOpen(true)}
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                AI Estimate
              </Button>
              <Button
                onClick={() => {
                  setEditingMeal(null);
                  setTemplateToLoad(null);
                  setSheetOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Log a meal
              </Button>
            </>
          )}
        </div>
      </div>

      {!data.isEditable && (
        <div
          role="status"
          className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]"
        >
          Viewing read-only — days older than 14 days cannot be edited.
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {error}
        </p>
      )}

      {/* Daily approximate nutrition summary */}
      <Card>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Day totals</h2>
          <Badge tone="neutral">{approxTag}</Badge>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Energy</div>
            <div className="mt-0.5 text-lg font-semibold">
              {totals.kcal !== null && totals.kcal !== undefined
                ? `${Math.round(totals.kcal)} kcal`
                : "—"}
            </div>
          </div>
          <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Protein</div>
            <div className="mt-0.5 text-lg font-semibold">
              {totals.protein !== null && totals.protein !== undefined ? `${totals.protein} g` : "—"}
            </div>
          </div>
          <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Carbs</div>
            <div className="mt-0.5 text-lg font-semibold">
              {totals.carbs !== null && totals.carbs !== undefined ? `${totals.carbs} g` : "—"}
            </div>
          </div>
          <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Fat</div>
            <div className="mt-0.5 text-lg font-semibold">
              {totals.fat !== null && totals.fat !== undefined ? `${totals.fat} g` : "—"}
            </div>
          </div>
          <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
            <div className="text-xs text-[var(--text-secondary)]">Fibre</div>
            <div className="mt-0.5 text-lg font-semibold">
              {totals.fibre !== null && totals.fibre !== undefined ? `${totals.fibre} g` : "—"}
            </div>
          </div>
        </div>

        {data.dayTotals.hasApproximations && (
          <p className="mt-2.5 text-xs text-[var(--text-muted)]">
            Some logged items are missing one or more nutrient values; totals are approximate.
          </p>
        )}
      </Card>

      {/* Saved templates */}
      {templates.length > 0 && data.isEditable && (
        <section className="space-y-2.5">
          <h2 className="text-base font-semibold">Saved templates</h2>
          <div className="flex flex-wrap gap-2">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm"
              >
                <button
                  type="button"
                  onClick={() => {
                    setEditingMeal(null);
                    setTemplateToLoad(tpl.id);
                    setSheetOpen(true);
                  }}
                  className="flex items-center gap-1.5 font-medium hover:text-[var(--accent-ink)]"
                >
                  <Bookmark className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                  {tpl.name}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setConfirmDelete({ type: "template", id: tpl.id, label: tpl.name });
                  }}
                  aria-label={`Delete template ${tpl.name}`}
                  className="ml-1 rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Meal timeline */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold">Logged meals</h2>

        {data.meals.length === 0 ? (
          <EmptyState
            title="No meals logged for this day"
            description="Log your first meal to track approximate nutrients and meal feelings."
            action={
              data.isEditable ? (
                <Button
                  onClick={() => {
                    setEditingMeal(null);
                    setTemplateToLoad(null);
                    setSheetOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Log your first meal
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-3">
            {data.meals.map((meal) => {
              const mealKcal = meal.mealTotals.totals.kcal;
              const mealProtein = meal.mealTotals.totals.protein;

              return (
                <Card key={meal.id}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge tone="accent">{MEAL_TYPE_LABELS[meal.mealType]}</Badge>
                      <span className="text-xs text-[var(--text-secondary)]">
                        {formatTime(meal.loggedAt)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-[var(--text-secondary)]">
                        approx. {mealKcal !== null && mealKcal !== undefined ? `${Math.round(mealKcal)} kcal` : "—"}
                        {mealProtein !== null && mealProtein !== undefined ? ` · ${mealProtein} g protein` : ""}
                      </span>

                      {data.isEditable && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMeal(meal);
                              setTemplateToLoad(null);
                              setSheetOpen(true);
                            }}
                            aria-label={`Edit ${MEAL_TYPE_LABELS[meal.mealType]}`}
                            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                          >
                            <Edit2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setConfirmDelete({
                                type: "meal",
                                id: meal.id,
                                label: MEAL_TYPE_LABELS[meal.mealType],
                              });
                            }}
                            aria-label={`Delete ${MEAL_TYPE_LABELS[meal.mealType]}`}
                            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Food items */}
                  <ul className="mt-3 divide-y divide-[var(--border-subtle)] text-sm">
                    {meal.items.map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-2 py-1.5">
                        <div>
                          <span className="font-medium">{item.foodName}</span>
                          {item.requiresCooking && (
                            <span className="ml-2 text-xs text-[var(--amber-ink)]">
                              Cook thoroughly
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-[var(--text-secondary)]">
                          {formatMealItemQuantity(item.quantity, item.unit)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {/* Separate Satisfaction & Fullness badges */}
                  {(meal.satisfaction !== null || meal.fullness !== null) && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {meal.satisfaction !== null && (
                        <Badge tone="neutral">
                          Satisfaction: {meal.satisfaction}/5 ({SATISFACTION_LABELS[meal.satisfaction]})
                        </Badge>
                      )}
                      {meal.fullness !== null && (
                        <Badge tone="neutral">
                          Fullness: {meal.fullness}/5 ({FULLNESS_LABELS[meal.fullness]})
                        </Badge>
                      )}
                    </div>
                  )}

                  {meal.notes && (
                    <p className="mt-2.5 text-xs text-[var(--text-secondary)]">{meal.notes}</p>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <LogMealSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        date={data.date}
        initialMeal={editingMeal}
        initialTemplateId={templateToLoad}
        onSaved={() => void loadMeals(data.date)}
      />

      <AiFoodEstimateSheet
        open={aiSheetOpen}
        onClose={() => setAiSheetOpen(false)}
        date={data.date}
        onSaved={() => void loadMeals(data.date)}
        onFallbackManual={() => {
          setEditingMeal(null);
          setTemplateToLoad(null);
          setSheetOpen(true);
        }}
      />

      <ConfirmSheet
        open={Boolean(confirmDelete)}
        onClose={() => {
          if (!deleting) setConfirmDelete(null);
        }}
        title={confirmDelete?.type === "meal" ? "Delete meal?" : "Delete meal template?"}
        description={
          confirmDelete?.type === "meal"
            ? `Delete this ${confirmDelete.label.toLowerCase()} log? Its items will be removed from today's totals.`
            : `Delete the saved template "${confirmDelete?.label ?? ""}"?`
        }
        confirmLabel={confirmDelete?.type === "meal" ? "Delete meal" : "Delete template"}
        busy={deleting}
        error={deleteError}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}

export default MealsPage;
