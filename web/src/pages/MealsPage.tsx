import { Bookmark, CalendarClock, Edit2, Plus, Sparkles, Trash2, UtensilsCrossed } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AiFoodEstimateSheet } from "../components/AiFoodEstimateSheet";
import { EatNextCard } from "../components/EatNextCard";
import { LogMealSheet, type MealDraftPrefill } from "../components/LogMealSheet";
import { MessMenuSection } from "../components/MessMenuSection";
import {
  Button,
  Card,
  ConfirmSheet,
  DateNavigator,
  EmptyState,
  HelpGuideButton,
  Skeleton,
  Toast,
} from "../components/ui";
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

type MealsTab = "today" | "menu" | "templates";

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export function MealsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get("tab") === "menu"
    ? "menu"
    : searchParams.get("tab") === "templates"
      ? "templates"
      : "today";

  const [activeTab, setActiveTab] = useState<MealsTab>(initialTab);
  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [today, setToday] = useState<string>("");
  const [data, setData] = useState<MealsDayResponse | null>(null);
  const [templates, setTemplates] = useState<MealTemplateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [eatNextRefreshKey, setEatNextRefreshKey] = useState(0);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [aiSheetOpen, setAiSheetOpen] = useState(false);
  const [editingMeal, setEditingMeal] = useState<MealRecord | null>(null);
  const [templateToLoad, setTemplateToLoad] = useState<string | null>(null);
  const [prefillDraft, setPrefillDraft] = useState<MealDraftPrefill | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<{
    type: "meal" | "template";
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [toast, setToast] = useState<{ message: string; tone?: "neutral" | "danger" } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: "neutral" | "danger" = "neutral") => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ message, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    const param = searchParams.get("tab");
    if (param === "menu") setActiveTab("menu");
    else if (param === "templates") setActiveTab("templates");
    if (searchParams.get("action") === "log") {
      setEditingMeal(null);
      setTemplateToLoad(null);
      setPrefillDraft(null);
      setSheetOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete("action");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  function handleSelectTab(tab: MealsTab) {
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    if (tab === "today") next.delete("tab");
    else next.set("tab", tab);
    setSearchParams(next, { replace: true });
  }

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
      setEatNextRefreshKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load meals");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMeals(selectedDate);
  }, [loadMeals, selectedDate]);

  function openNewMealSheet(draft?: MealDraftPrefill) {
    setEditingMeal(null);
    setTemplateToLoad(null);
    setPrefillDraft(draft ?? null);
    setSheetOpen(true);
  }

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

  return (
    <div className="space-y-6">
      {/* Header + DateNavigator */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-semibold tracking-tight">Meals</h1>
            <HelpGuideButton
              ariaLabel="How to log meals, PG mess menus, and AI estimates"
              title="How to log meals"
              intro="Pick whichever logging style is fastest for your day."
              sections={[
                {
                  heading: "1. Quick meal logging",
                  steps: [
                    "Tap 'Log a meal' and search in English, Kannada, or Hindi.",
                    "Pick realistic portions (katori, piece, scoop, bowl, or grams) and save.",
                    "Save frequent meals as Templates so you can log them in 2 taps later.",
                  ],
                },
                {
                  heading: "2. PG / Hostel Mess Menu",
                  steps: [
                    "Switch to the 'PG Mess Menu' tab and load the starter menu or add your weekly cycle.",
                    "Tap 'I ate this' for one-tap logging or 'Edit before saving' to adjust portions.",
                  ],
                },
                {
                  heading: "3. AI Estimate (description or photo)",
                  steps: [
                    "Tap 'AI Estimate', describe your plate or upload a photo, and review the matched items.",
                    "Adjust any quantities before confirming — nothing is saved until you confirm.",
                  ],
                },
              ]}
            />
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            Log meals, follow your PG mess calendar, and see practical next-meal ideas.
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
              <Button variant="secondary" size="sm" onClick={() => setAiSheetOpen(true)}>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                AI Estimate
              </Button>
              <Button size="sm" onClick={() => openNewMealSheet()}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Log a meal
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Segmented View Switcher */}
      <div
        className="inline-grid w-full grid-cols-3 gap-1 rounded-2xl bg-[var(--bg-surface-muted)] p-1 sm:w-auto"
        role="tablist"
        aria-label="Meals workspace view"
      >
        {(
          [
            { id: "today", label: "Today's meals", icon: UtensilsCrossed },
            { id: "menu", label: "PG Mess Menu", icon: CalendarClock },
            { id: "templates", label: `Templates (${templates.length})`, icon: Bookmark },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => handleSelectTab(tab.id)}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-medium transition sm:text-sm ${
                selected
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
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

      {activeTab === "menu" ? (
        <MessMenuSection
          date={data.date}
          isEditable={data.isEditable}
          onMealLogged={() => void loadMeals(data.date)}
          onEditBeforeSaving={(draft) => openNewMealSheet(draft)}
          onNotify={showToast}
        />
      ) : activeTab === "templates" ? (
        <section className="space-y-3">
          {templates.length === 0 ? (
            <EmptyState
              title="No saved meal templates yet"
              description="Tick 'Save as reusable meal template' while logging any meal to reuse it in one tap."
              action={
                data.isEditable ? (
                  <Button size="sm" onClick={() => openNewMealSheet()}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Log a meal
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {templates.map((tpl) => (
                <Card key={tpl.id} padding="md" className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {tpl.name}
                    </h2>
                    <p className="text-xs text-[var(--text-muted)]">
                      {MEAL_TYPE_LABELS[tpl.mealType]} · {tpl.items.length}{" "}
                      {tpl.items.length === 1 ? "item" : "items"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {data.isEditable && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setEditingMeal(null);
                          setPrefillDraft(null);
                          setTemplateToLoad(tpl.id);
                          setSheetOpen(true);
                        }}
                      >
                        Use
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setConfirmDelete({ type: "template", id: tpl.id, label: tpl.name });
                      }}
                      aria-label={`Delete template ${tpl.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-6">
          {/* Daily approximate nutrition summary */}
          <Card>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-base font-semibold">Day totals</h2>
              <span className="font-metric text-xs text-[var(--text-muted)]">approx.</span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 p-3">
                <div className="text-xs text-[var(--text-secondary)]">Energy</div>
                <div className="font-metric mt-0.5 text-lg font-semibold">
                  {totals.kcal !== null && totals.kcal !== undefined
                    ? `${Math.round(totals.kcal)} kcal`
                    : "—"}
                </div>
              </div>
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 p-3">
                <div className="text-xs text-[var(--text-secondary)]">Protein</div>
                <div className="font-metric mt-0.5 text-lg font-semibold">
                  {totals.protein !== null && totals.protein !== undefined
                    ? `${totals.protein} g`
                    : "—"}
                </div>
              </div>
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 p-3">
                <div className="text-xs text-[var(--text-secondary)]">Carbs</div>
                <div className="font-metric mt-0.5 text-lg font-semibold">
                  {totals.carbs !== null && totals.carbs !== undefined ? `${totals.carbs} g` : "—"}
                </div>
              </div>
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 p-3">
                <div className="text-xs text-[var(--text-secondary)]">Fat</div>
                <div className="font-metric mt-0.5 text-lg font-semibold">
                  {totals.fat !== null && totals.fat !== undefined ? `${totals.fat} g` : "—"}
                </div>
              </div>
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 p-3">
                <div className="text-xs text-[var(--text-secondary)]">Fibre</div>
                <div className="font-metric mt-0.5 text-lg font-semibold">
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

          {/* 2-column desktop split: Logged meals + Eat Next */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Logged meals */}
            <section className="space-y-3 lg:col-span-7">
              <h2 className="font-display text-base font-semibold">Logged meals</h2>

              {data.meals.length === 0 ? (
                <EmptyState
                  title="No meals logged for this day"
                  description="Log a meal directly, copy a recent meal, or tap I ate this from your PG Mess Menu."
                  action={
                    data.isEditable ? (
                      <div className="flex flex-wrap justify-center gap-2">
                        <Button size="sm" onClick={() => openNewMealSheet()}>
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          Log a meal
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleSelectTab("menu")}
                        >
                          <CalendarClock className="h-4 w-4" aria-hidden="true" />
                          Open PG menu
                        </Button>
                      </div>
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
                          <div>
                            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                              {MEAL_TYPE_LABELS[meal.mealType]}
                            </h3>
                            <p className="font-metric text-xs text-[var(--text-muted)]">
                              {formatTime(meal.loggedAt)}
                              {" · approx. "}
                              {mealKcal !== null && mealKcal !== undefined
                                ? `${Math.round(mealKcal)} kcal`
                                : "—"}
                              {mealProtein !== null && mealProtein !== undefined
                                ? ` · ${mealProtein} g protein`
                                : ""}
                            </p>
                          </div>

                          {data.isEditable && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMeal(meal);
                                  setTemplateToLoad(null);
                                  setPrefillDraft(null);
                                  setSheetOpen(true);
                                }}
                                aria-label={`Edit ${MEAL_TYPE_LABELS[meal.mealType]}`}
                                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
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
                                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>

                        <ul className="mt-3 divide-y divide-[var(--border-subtle)] text-sm">
                          {meal.items.map((item) => (
                            <li key={item.id} className="flex items-center justify-between gap-2 py-1.5">
                              <div className="min-w-0">
                                <span className="font-medium text-[var(--text-primary)]">
                                  {item.foodName}
                                </span>
                                {item.requiresCooking && (
                                  <span className="ml-2 text-xs text-[var(--amber-ink)]">
                                    Cook thoroughly
                                  </span>
                                )}
                              </div>
                              <span className="font-metric shrink-0 text-xs text-[var(--text-secondary)]">
                                {formatMealItemQuantity(item.quantity, item.unit)}
                              </span>
                            </li>
                          ))}
                        </ul>

                        {(meal.satisfaction !== null || meal.fullness !== null) && (
                          <p className="mt-3 border-t border-[var(--border-subtle)] pt-2.5 text-xs text-[var(--text-secondary)]">
                            {[
                              meal.satisfaction !== null
                                ? `Satisfaction ${meal.satisfaction}/5 (${SATISFACTION_LABELS[meal.satisfaction]})`
                                : null,
                              meal.fullness !== null
                                ? `Fullness ${meal.fullness}/5 (${FULLNESS_LABELS[meal.fullness]})`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}

                        {meal.notes && (
                          <p className="mt-2 text-xs text-[var(--text-muted)]">{meal.notes}</p>
                        )}
                      </Card>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Right column: Rule-Based What Should I Eat Next */}
            <aside className="lg:col-span-5">
              <EatNextCard
                date={data.date}
                refreshKey={eatNextRefreshKey}
                isEditable={data.isEditable}
                onLogSuggestion={(draft) => openNewMealSheet(draft)}
                onLogged={() => void loadMeals(data.date)}
                onNotify={showToast}
              />
            </aside>
          </div>
        </div>
      )}

      <LogMealSheet
        open={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
          setPrefillDraft(null);
        }}
        date={data.date}
        initialMeal={editingMeal}
        initialTemplateId={templateToLoad}
        initialDraft={prefillDraft}
        onSaved={() => void loadMeals(data.date)}
      />

      <AiFoodEstimateSheet
        open={aiSheetOpen}
        onClose={() => setAiSheetOpen(false)}
        date={data.date}
        onSaved={() => void loadMeals(data.date)}
        onFallbackManual={() => openNewMealSheet()}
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

      {toast && <Toast message={toast.message} tone={toast.tone} />}
    </div>
  );
}

export default MealsPage;
