import { Bookmark, CalendarClock, CalendarDays, Edit2, Plus, Sparkles, Trash2, UtensilsCrossed } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AiFoodEstimateSheet } from "../components/AiFoodEstimateSheet";
import { EatNextCard } from "../components/EatNextCard";
import { LogMealSheet, type MealDraftPrefill } from "../components/LogMealSheet";
import { MessMenuSection } from "../components/MessMenuSection";
import { WeeklyMealPlannerSection } from "../components/WeeklyMealPlannerSection";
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
import { useI18n } from "../lib/i18n";

type MealsTab = "today" | "menu" | "planner" | "templates";

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export function MealsPage() {
  const { tr, localizeMealType } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab: MealsTab = searchParams.get("tab") === "menu"
    ? "menu"
    : searchParams.get("tab") === "planner"
      ? "planner"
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
    else if (param === "planner") setActiveTab("planner");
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
          {tr("Try again", "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ", "फिर से कोशिश करें")}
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
            <h1 className="font-display text-2xl font-semibold tracking-tight">
              {tr("Meals", "ಊಟಗಳು", "भोजन")}
            </h1>
            <HelpGuideButton
              ariaLabel={tr("How to log meals, PG mess menus, and AI estimates", "ಊಟ, ಪಿಜಿ ಮೆನು ಮತ್ತು AI ಅಂದಾಜು ದಾಖಲಿಸುವುದು ಹೇಗೆ", "भोजन, पीजी मेस मेनू और AI अनुमान कैसे दर्ज करें")}
              title={tr("How to log meals", "ಊಟ ದಾಖಲಿಸುವುದು ಹೇಗೆ", "भोजन कैसे दर्ज करें")}
              intro={tr("Pick whichever logging style is fastest for your day.", "ನಿಮ್ಮ ದಿನಕ್ಕೆ ಅತ್ಯಂತ ವೇಗವಾದ ವಿಧಾನವನ್ನು ಆಯ್ಕೆಮಾಡಿ.", "अपने दिन के लिए जो तरीका सबसे तेज़ हो, उसे चुनें।")}
              sections={[
                {
                  heading: tr("1. Quick meal logging", "1. ವೇಗದ ಊಟ ದಾಖಲೆ", "1. त्वरित भोजन लॉगिंग"),
                  steps: [
                    tr(
                      "Tap 'Log a meal' and search in English, Kannada, or Hindi.",
                      "'ಊಟ ದಾಖಲಿಸಿ' ಒತ್ತಿ ಮತ್ತು ಇಂಗ್ಲಿಷ್, ಕನ್ನಡ ಅಥವಾ ಹಿಂದಿಯಲ್ಲಿ ಹುಡುಕಿ.",
                      "'भोजन दर्ज करें' दबाएं और अंग्रेजी, कन्नड़ या हिंदी में खोजें।"
                    ),
                    tr(
                      "Pick realistic portions (katori, piece, scoop, bowl, or grams) and save.",
                      "ವಾಸ್ತವಿಕ ಪ್ರಮಾಣಗಳನ್ನು (ಬಟ್ಟಲು, ತುಂಡು, ಸ್ಕೂಪ್ ಅಥವಾ ಗ್ರಾಂ) ಆಯ್ಕೆ ಮಾಡಿ ಉಳಿಸಿ.",
                      "सही मात्रा (कटोरी, पीस, स्कूप, बाउल या ग्राम) चुनें और सहेजें।"
                    ),
                    tr(
                      "Save frequent meals as Templates so you can log them in 2 taps later.",
                      "ನಿಯಮಿತ ಊಟಗಳನ್ನು ಟೆಂಪ್ಲೇಟ್ ಆಗಿ ಉಳಿಸಿ, ನಂತರ 2 ಟ್ಯಾಪ್‌ಗಳಲ್ಲಿ ದಾಖಲಿಸಬಹುದು.",
                      "बार-बार खाए जाने वाले भोजन को टेम्पलेट के रूप में सहेजें।"
                    ),
                  ],
                },
                {
                  heading: tr("2. PG / Hostel Mess Menu", "2. ಪಿಜಿ / ಹಾಸ್ಟೆಲ್ ಮೆನು", "2. पीजी / हॉस्टल मेस मेनू"),
                  steps: [
                    tr(
                      "Switch to the 'PG Mess Menu' tab and load the starter menu or add your weekly cycle.",
                      "'ಪಿಜಿ ಮೆನು' ಟ್ಯಾಬ್‌ಗೆ ಹೋಗಿ ಸ್ಟಾರ್ಟರ್ ಮೆನು ಲೋಡ್ ಮಾಡಿ ಅಥವಾ ನಿಮ್ಮ ವಾರದ ಮೆನು ಸೇರಿಸಿ.",
                      "'पीजी मेस मेनू' टैब पर जाएं और स्टार्टर मेनू लोड करें या अपना साप्ताहिक मेनू जोड़ें।"
                    ),
                    tr(
                      "Tap 'I ate this' for one-tap logging or 'Edit before saving' to adjust portions.",
                      "ಒಂದೇ ಟ್ಯಾಪ್‌ನಲ್ಲಿ ದಾಖಲಿಸಲು 'ಇದನ್ನು ತಿಂದೆ' ಒತ್ತಿ ಅಥವಾ ಪ್ರಮಾಣ ಬದಲಾಯಿಸಿ.",
                      "एक टैप में दर्ज करने के लिए 'मैंने यह खाया' दबाएं या मात्रा बदलें।"
                    ),
                  ],
                },
                {
                  heading: tr("3. AI Estimate (description or photo)", "3. AI ಅಂದಾಜು (ವಿವರಣೆ ಅಥವಾ ಫೋಟೋ)", "3. AI अनुमान (विवरण या फ़ोटो)"),
                  steps: [
                    tr(
                      "Tap 'AI Estimate', describe your plate or upload a photo, and review the matched items.",
                      "'AI ಅಂದಾಜು' ಒತ್ತಿ, ನಿಮ್ಮ ಊಟವನ್ನು ವಿವರಿಸಿ ಅಥವಾ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಪರಿಶೀಲಿಸಿ.",
                      "'AI अनुमान' दबाएं, अपनी थाली का विवरण दें या फ़ोटो अपलोड करें।"
                    ),
                    tr(
                      "Adjust any quantities before confirming — nothing is saved until you confirm.",
                      "ದೃಢೀಕರಿಸುವ ಮೊದಲು ಪ್ರಮಾಣಗಳನ್ನು ಸರಿಪಡಿಸಿ — ನೀವು ದೃಢೀಕರಿಸುವವರೆಗೆ ಏನೂ ಉಳಿಸಲಾಗುವುದಿಲ್ಲ.",
                      "पुष्टि करने से पहले मात्रा बदलें — पुष्टि से पहले कुछ भी सहेजा नहीं जाता।"
                    ),
                  ],
                },
              ]}
            />
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            {tr(
              "Log meals, follow your PG mess calendar, and see practical next-meal ideas.",
              "ಊಟಗಳನ್ನು ದಾಖಲಿಸಿ, ನಿಮ್ಮ ಪಿಜಿ ಮೆನು ಅನುಸರಿಸಿ ಮತ್ತು ಮುಂದಿನ ಊಟದ ಸಲಹೆಗಳನ್ನು ನೋಡಿ.",
              "भोजन दर्ज करें, अपने पीजी मेस कैलेंडर का पालन करें और अगले भोजन के सुझाव देखें।"
            )}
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
                {tr("AI Estimate", "AI ಅಂದಾಜು", "AI अनुमान")}
              </Button>
              <Button size="sm" onClick={() => openNewMealSheet()}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                {tr("Log a meal", "ಊಟ ದಾಖಲಿಸಿ", "भोजन दर्ज करें")}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Segmented View Switcher */}
      <div
        className="inline-grid w-full grid-cols-2 gap-1 rounded-2xl bg-[var(--bg-surface-muted)] p-1 sm:w-auto sm:grid-cols-4"
        role="tablist"
        aria-label={tr("Meals workspace view", "ಊಟದ ವಿಭಾಗಗಳು", "भोजन अनुभाग")}
      >
        {(
          [
            { id: "today", label: tr("Today's meals", "ಇಂದಿನ ಊಟಗಳು", "आज का भोजन"), icon: UtensilsCrossed },
            { id: "menu", label: tr("PG Mess Menu", "ಪಿಜಿ ಮೆನು", "पीजी मेस मेनू"), icon: CalendarClock },
            { id: "planner", label: tr("Weekly Plan", "ವಾರದ ಯೋಜನೆ", "साप्ताहिक योजना"), icon: CalendarDays },
            {
              id: "templates",
              label: `${tr("Templates", "ಟೆಂಪ್ಲೇಟ್‌ಗಳು", "टेम्पलेट")} (${templates.length})`,
              icon: Bookmark,
            },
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
          {tr(
            "Viewing read-only — days older than 14 days cannot be edited.",
            "ಓದಲು ಮಾತ್ರ — 14 ದಿನಗಳಿಗಿಂತ ಹಳೆಯ ದಾಖಲೆಗಳನ್ನು ತಿದ್ದುಪಡಿ ಮಾಡಲು ಸಾಧ್ಯವಿಲ್ಲ.",
            "केवल पढ़ने के लिए — 14 दिन से पुराने दिन संपादित नहीं किए जा सकते।"
          )}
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
      ) : activeTab === "planner" ? (
        <WeeklyMealPlannerSection />
      ) : activeTab === "templates" ? (
        <section className="space-y-3">
          {templates.length === 0 ? (
            <EmptyState
              title={tr("No saved meal templates yet", "ಯಾವುದೇ ಉಳಿಸಿದ ಊಟದ ಟೆಂಪ್ಲೇಟ್‌ಗಳಿಲ್ಲ", "अभी कोई सहेजा हुआ भोजन टेम्पलेट नहीं है")}
              description={tr(
                "Tick 'Save as reusable meal template' while logging any meal to reuse it in one tap.",
                "ಯಾವುದೇ ಊಟವನ್ನು ದಾಖಲಿಸುವಾಗ 'ಟೆಂಪ್ಲೇಟ್ ಆಗಿ ಉಳಿಸಿ' ಆಯ್ಕೆ ಮಾಡಿ ಒಂದೇ ಟ್ಯಾಪ್‌ನಲ್ಲಿ ಮರುಬಳಕೆ ಮಾಡಿ.",
                "किसी भी भोजन को दर्ज करते समय 'टेम्पलेट के रूप में सहेजें' चुनें ताकि इसे एक टैप में दोबारा उपयोग कर सकें।"
              )}
              action={
                data.isEditable ? (
                  <Button size="sm" onClick={() => openNewMealSheet()}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    {tr("Log a meal", "ಊಟ ದಾಖಲಿಸಿ", "भोजन दर्ज करें")}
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
                      {localizeMealType(tpl.mealType)} · {tpl.items.length}{" "}
                      {tpl.items.length === 1
                        ? tr("item", "ಪದಾರ್ಥ", "आइटम")
                        : tr("items", "ಪದಾರ್ಥಗಳು", "आइटम")}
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
                        {tr("Use", "ಬಳಸಿ", "उपयोग करें")}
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
              <h2 className="font-display text-base font-semibold">
                {tr("Day totals", "ದಿನದ ಒಟ್ಟು", "दिन का कुल")}
              </h2>
              <span className="font-metric text-xs text-[var(--text-muted)]">
                {tr("approx.", "ಅಂದಾಜು", "लगभग")}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 p-3">
                <div className="text-xs text-[var(--text-secondary)]">
                  {tr("Energy", "ಶಕ್ತಿ", "ऊर्जा")}
                </div>
                <div className="font-metric mt-0.5 text-lg font-semibold">
                  {totals.kcal !== null && totals.kcal !== undefined
                    ? `${Math.round(totals.kcal)} kcal`
                    : "—"}
                </div>
              </div>
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 p-3">
                <div className="text-xs text-[var(--text-secondary)]">
                  {tr("Protein", "ಪ್ರೋಟೀನ್", "प्रोटीन")}
                </div>
                <div className="font-metric mt-0.5 text-lg font-semibold">
                  {totals.protein !== null && totals.protein !== undefined
                    ? `${totals.protein} g`
                    : "—"}
                </div>
              </div>
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 p-3">
                <div className="text-xs text-[var(--text-secondary)]">
                  {tr("Carbs", "ಕಾರ್ಬ್ಸ್", "कार्ब्स")}
                </div>
                <div className="font-metric mt-0.5 text-lg font-semibold">
                  {totals.carbs !== null && totals.carbs !== undefined ? `${totals.carbs} g` : "—"}
                </div>
              </div>
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 p-3">
                <div className="text-xs text-[var(--text-secondary)]">
                  {tr("Fat", "ಕೊಬ್ಬು", "वसा")}
                </div>
                <div className="font-metric mt-0.5 text-lg font-semibold">
                  {totals.fat !== null && totals.fat !== undefined ? `${totals.fat} g` : "—"}
                </div>
              </div>
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/75 p-3">
                <div className="text-xs text-[var(--text-secondary)]">
                  {tr("Fibre", "ನಾರು", "फाइबर")}
                </div>
                <div className="font-metric mt-0.5 text-lg font-semibold">
                  {totals.fibre !== null && totals.fibre !== undefined ? `${totals.fibre} g` : "—"}
                </div>
              </div>
            </div>

            {data.dayTotals.hasApproximations && (
              <p className="mt-2.5 text-xs text-[var(--text-muted)]">
                {tr(
                  "Some logged items are missing one or more nutrient values; totals are approximate.",
                  "ಕೆಲವು ಪದಾರ್ಥಗಳ ಪೋಷಕಾಂಶ ಮಾಹಿತಿ ಅಪೂರ್ಣವಾಗಿದೆ; ಒಟ್ಟು ಅಂದಾಜು ಮಾತ್ರ.",
                  "कुछ दर्ज खाद्य पदार्थों में कुछ पोषक मान उपलब्ध नहीं हैं; कुल अनुमानित है।"
                )}
              </p>
            )}
          </Card>

          {/* 2-column desktop split: Logged meals + Eat Next */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Logged meals */}
            <section className="space-y-3 lg:col-span-7">
              <h2 className="font-display text-base font-semibold">
                {tr("Logged meals", "ದಾಖಲಿಸಿದ ಊಟಗಳು", "दर्ज किए गए भोजन")}
              </h2>

              {data.meals.length === 0 ? (
                <EmptyState
                  title={tr("No meals logged for this day", "ಈ ದಿನಕ್ಕೆ ಯಾವುದೇ ಊಟ ದಾಖಲಾಗಿಲ್ಲ", "इस दिन के लिए कोई भोजन दर्ज नहीं है")}
                  description={tr(
                    "Log a meal directly, copy a recent meal, or tap I ate this from your PG Mess Menu.",
                    "ನೇರವಾಗಿ ಊಟ ದಾಖಲಿಸಿ, ಹಿಂದಿನ ಊಟ ನಕಲಿಸಿ ಅಥವಾ ಪಿಜಿ ಮೆನುವಿನಿಂದ 'ಇದನ್ನು ತಿಂದೆ' ಒತ್ತಿ.",
                    "सीधे भोजन दर्ज करें, हालिया भोजन कॉपी करें या पीजी मेस मेनू से 'मैंने यह खाया' चुनें।"
                  )}
                  action={
                    data.isEditable ? (
                      <div className="flex flex-wrap justify-center gap-2">
                        <Button size="sm" onClick={() => openNewMealSheet()}>
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          {tr("Log a meal", "ಊಟ ದಾಖಲಿಸಿ", "भोजन दर्ज करें")}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleSelectTab("menu")}
                        >
                          <CalendarClock className="h-4 w-4" aria-hidden="true" />
                          {tr("Open PG menu", "ಪಿಜಿ ಮೆನು ತೆರೆಯಿರಿ", "पीजी मेनू खोलें")}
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
                              {localizeMealType(meal.mealType)}
                            </h3>
                            <p className="font-metric text-xs text-[var(--text-muted)]">
                              {formatTime(meal.loggedAt)}
                              {` · ${tr("approx.", "ಅಂದಾಜು", "लगभग")} `}
                              {mealKcal !== null && mealKcal !== undefined
                                ? `${Math.round(mealKcal)} kcal`
                                : "—"}
                              {mealProtein !== null && mealProtein !== undefined
                                ? ` · ${mealProtein} g ${tr("protein", "ಪ್ರೋಟೀನ್", "प्रोटीन")}`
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
        title={
          confirmDelete?.type === "meal"
            ? tr("Delete meal?", "ಊಟ ಅಳಿಸುವುದೇ?", "भोजन हटाएं?")
            : tr("Delete meal template?", "ಊಟದ ಟೆಂಪ್ಲೇಟ್ ಅಳಿಸುವುದೇ?", "भोजन टेम्पलेट हटाएं?")
        }
        description={
          confirmDelete?.type === "meal"
            ? tr(
                `Delete this ${confirmDelete.label.toLowerCase()} log? Its items will be removed from today's totals.`,
                `ಈ ${confirmDelete.label} ದಾಖಲೆಯನ್ನು ಅಳಿಸುವುದೇ? ಇದರ ಪದಾರ್ಥಗಳು ಇಂದಿನ ಒಟ್ಟಿನಿಂದ ತೆಗೆದುಹಾಕಲ್ಪಡುತ್ತವೆ.`,
                `क्या यह ${confirmDelete.label} लॉग हटाएं? इसके आइटम आज के कुल से हट जाएंगे।`
              )
            : tr(
                `Delete the saved template "${confirmDelete?.label ?? ""}"?`,
                `"${confirmDelete?.label ?? ""}" ಟೆಂಪ್ಲೇಟ್ ಅಳಿಸುವುದೇ?`,
                `क्या सहेजा हुआ टेम्पलेट "${confirmDelete?.label ?? ""}" हटाएं?`
              )
        }
        confirmLabel={
          confirmDelete?.type === "meal"
            ? tr("Delete meal", "ಊಟ ಅಳಿಸಿ", "भोजन हटाएं")
            : tr("Delete template", "ಟೆಂಪ್ಲೇಟ್ ಅಳಿಸಿ", "टेम्पलेट हटाएं")
        }
        busy={deleting}
        error={deleteError}
        onConfirm={() => void handleConfirmDelete()}
      />

      {toast && <Toast message={toast.message} tone={toast.tone} />}
    </div>
  );
}

export default MealsPage;
