import {
  CalendarClock,
  Check,
  Pencil,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  deleteMessMenuSlot,
  fetchFoods,
  fetchMessMenu,
  FOOD_PREP_LABELS,
  logMessMenuSlot,
  MEAL_TYPE_LABELS,
  saveMessMenu,
  saveMessMenuSlot,
  seedStarterPgMenu,
  type FoodListItem,
  type MealType,
  type MessMenuResponse,
  type MessMenuSlotRecord,
} from "../lib/api";
import { Button, Card, SelectField, Sheet, Skeleton, TextField } from "./ui";
import { useI18n } from "../lib/i18n";

const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const DAY_FULL = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

const MESS_SLOTS_ORDER: MealType[] = [
  "BREAKFAST",
  "LUNCH",
  "EVENING_SNACK",
  "DINNER",
];

export interface PrefillMealItem {
  foodId: string;
  foodName: string;
  quantity: number;
  unitLabel: string;
}

interface MessMenuSectionProps {
  date: string;
  isEditable: boolean;
  onMealLogged: () => void;
  onEditBeforeSaving: (payload: {
    mealType: MealType;
    notes?: string | null;
    items: PrefillMealItem[];
  }) => void;
  onNotify?: (message: string, tone?: "neutral" | "danger") => void;
}

interface SlotDraftItem {
  foodId: string;
  foodName: string;
  quantity: number;
  unitLabel: string;
}

export function MessMenuSection({
  date,
  isEditable,
  onMealLogged,
  onEditBeforeSaving,
  onNotify,
}: MessMenuSectionProps) {
  const { tr, localizeMealType, localizeDay } = useI18n();
  const [data, setData] = useState<MessMenuResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedWeek, setSelectedWeek] = useState(0);
  const [selectedDay, setSelectedDay] = useState(0);
  const [seededOnce, setSeededOnce] = useState(false);

  const [seeding, setSeeding] = useState(false);
  const [loggingSlotId, setLoggingSlotId] = useState<string | null>(null);

  // Settings sheet state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuName, setMenuName] = useState("");
  const [cycleWeeks, setCycleWeeks] = useState(1);
  const [cycleStartDate, setCycleStartDate] = useState(date);
  const [savingSettings, setSavingSettings] = useState(false);

  // Slot editor sheet state
  const [editingSlot, setEditingSlot] = useState<{
    weekIndex: number;
    dayOfWeek: number;
    mealType: MealType;
    existingSlotId: string | null;
  } | null>(null);
  const [slotNotes, setSlotNotes] = useState("");
  const [slotItems, setSlotItems] = useState<SlotDraftItem[]>([]);
  const [foodQuery, setFoodQuery] = useState("");
  const [foodResults, setFoodResults] = useState<FoodListItem[]>([]);
  const [searchingFoods, setSearchingFoods] = useState(false);
  const [savingSlot, setSavingSlot] = useState(false);

  const loadMenu = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchMessMenu(date);
      setData(res);
      if (res.todayCycle && !seededOnce) {
        setSelectedWeek(res.todayCycle.weekIndex);
        setSelectedDay(res.todayCycle.dayOfWeek);
        setSeededOnce(true);
      }
      if (res.menu) {
        setMenuName(res.menu.name);
        setCycleWeeks(res.menu.cycleWeeks);
        setCycleStartDate(res.menu.cycleStartDate);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load PG mess menu");
    } finally {
      setLoading(false);
    }
  }, [date, seededOnce]);

  useEffect(() => {
    void loadMenu();
  }, [loadMenu]);

  // Reset selected day when the date changes
  useEffect(() => {
    setSeededOnce(false);
  }, [date]);

  useEffect(() => {
    if (!editingSlot) return;
    let cancelled = false;
    setSearchingFoods(true);
    const timer = window.setTimeout(() => {
      fetchFoods({ q: foodQuery.trim() || undefined, limit: 15 })
        .then((res) => {
          if (!cancelled) setFoodResults(res.foods);
        })
        .catch(() => {
          if (!cancelled) setFoodResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingFoods(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [editingSlot, foodQuery]);

  async function handleSeedStarter() {
    setSeeding(true);
    try {
      await seedStarterPgMenu();
      setSeededOnce(false);
      await loadMenu();
      onNotify?.("Starter PG menu loaded — customise any day or tap I ate this.");
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "Could not load starter menu", "danger");
    } finally {
      setSeeding(false);
    }
  }

  async function handleOneTapLog(slot: MessMenuSlotRecord) {
    if (!isEditable) return;
    setLoggingSlotId(slot.id);
    try {
      await logMessMenuSlot(slot.id, { date });
      await loadMenu();
      onMealLogged();
      onNotify?.(`Logged ${MEAL_TYPE_LABELS[slot.mealType]} from PG menu.`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "Could not log meal", "danger");
    } finally {
      setLoggingSlotId(null);
    }
  }

  function openSlotEditor(mealType: MealType, existing?: MessMenuSlotRecord) {
    setEditingSlot({
      weekIndex: selectedWeek,
      dayOfWeek: selectedDay,
      mealType,
      existingSlotId: existing?.id ?? null,
    });
    setSlotNotes(existing?.notes ?? "");
    setSlotItems(
      existing
        ? existing.items.map((it) => ({
            foodId: it.foodId,
            foodName: it.foodName,
            quantity: it.quantity,
            unitLabel: it.unitLabel,
          }))
        : []
    );
    setFoodQuery("");
  }

  function handleAddFoodToSlot(food: FoodListItem) {
    const unitLabel = food.defaultServing?.label ?? (food.basis === "ML" ? "100 ml" : "100 g");
    setSlotItems((prev) => {
      const idx = prev.findIndex((p) => p.foodId === food.id && p.unitLabel === unitLabel);
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, quantity: Number((item.quantity + 1).toFixed(2)) } : item
        );
      }
      return [...prev, { foodId: food.id, foodName: food.name, quantity: 1, unitLabel }];
    });
  }

  async function handleSaveSlot() {
    if (!editingSlot || slotItems.length === 0) return;
    setSavingSlot(true);
    try {
      await saveMessMenuSlot({
        weekIndex: editingSlot.weekIndex,
        dayOfWeek: editingSlot.dayOfWeek,
        mealType: editingSlot.mealType,
        notes: slotNotes.trim() || null,
        items: slotItems.map((it) => ({
          foodId: it.foodId,
          quantity: it.quantity,
          unitLabel: it.unitLabel,
        })),
      });
      setEditingSlot(null);
      await loadMenu();
      onNotify?.("PG menu slot saved.");
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "Could not save menu slot", "danger");
    } finally {
      setSavingSlot(false);
    }
  }

  async function handleDeleteSlot(slotId: string) {
    setSavingSlot(true);
    try {
      await deleteMessMenuSlot(slotId);
      setEditingSlot(null);
      await loadMenu();
      onNotify?.("Menu slot cleared.");
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "Could not clear menu slot", "danger");
    } finally {
      setSavingSlot(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveMessMenu({
        name: menuName.trim() || "PG / Hostel Menu",
        cycleWeeks,
        cycleStartDate,
      });
      setSettingsOpen(false);
      await loadMenu();
      onNotify?.("Mess menu settings updated.");
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "Could not save settings", "danger");
    } finally {
      setSavingSettings(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <Card>
        <p className="text-sm text-[var(--danger)]">{error}</p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => void loadMenu()}>
          Try again
        </Button>
      </Card>
    );
  }

  const menu = data?.menu ?? null;

  if (!menu) {
    return (
      <Card padding="lg" className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-ink)]">
            <CalendarClock className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              {tr("Set up your PG or hostel mess menu", "ನಿಮ್ಮ ಪಿಜಿ ಅಥವಾ ಹಾಸ್ಟೆಲ್ ಮೆನು ಸೆಟ್ ಮಾಡಿ", "अपना पीजी या हॉस्टल मेस मेनू सेट करें")}
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              {tr(
                "Save your repeating weekly or monthly mess menu once, then log breakfast, lunch, or dinner with a single tap — or tweak portions before saving.",
                "ನಿಮ್ಮ ವಾರದ ಅಥವಾ ತಿಂಗಳ ಮೆನುವನ್ನು ಒಮ್ಮೆ ಉಳಿಸಿ, ನಂತರ ಒಂದೇ ಟ್ಯಾಪ್‌ನಲ್ಲಿ ತಿಂಡಿ, ಊಟ ದಾಖಲಿಸಿ.",
                "अपना साप्ताहिक या मासिक मेस मेनू एक बार सहेजें, फिर एक टैप में नाश्ता, दोपहर या रात का भोजन दर्ज करें।"
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button
            variant="primary"
            disabled={seeding}
            onClick={() => void handleSeedStarter()}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {seeding
              ? tr("Setting up menu…", "ಮೆನು ಸಿದ್ಧವಾಗುತ್ತಿದೆ…", "मेनू तैयार हो रहा है…")
              : tr("Load starter PG menu", "ಸ್ಟಾರ್ಟರ್ ಪಿಜಿ ಮೆನು ಲೋಡ್ ಮಾಡಿ", "स्टार्टर पीजी मेनू लोड करें")}
          </Button>
          <Button variant="secondary" onClick={() => setSettingsOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {tr("Start from scratch", "ಹೊಸದಾಗಿ ಪ್ರಾರಂಭಿಸಿ", "शुरू से बनाएं")}
          </Button>
        </div>

        <Sheet
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          title="Mess menu settings"
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setSettingsOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={savingSettings}
                onClick={(e) => void handleSaveSettings(e)}
              >
                {savingSettings ? "Saving…" : "Save menu"}
              </Button>
            </div>
          }
        >
          <form onSubmit={(e) => void handleSaveSettings(e)} className="space-y-4">
            <TextField
              id="mess-menu-name-init"
              label="Menu name"
              value={menuName}
              onChange={(e) => setMenuName(e.target.value)}
              placeholder="e.g. Weekly Mess Menu"
            />
            <SelectField
              id="mess-menu-cycle-init"
              label="Repeat cycle"
              value={String(cycleWeeks)}
              onChange={(e) => setCycleWeeks(Number(e.target.value))}
            >
              <option value="1">1-week cycle (repeats every Monday)</option>
              <option value="2">2-week cycle (fortnightly)</option>
              <option value="3">3-week cycle</option>
              <option value="4">4-week cycle (monthly rotation)</option>
            </SelectField>
            <TextField
              id="mess-menu-start-init"
              label="Cycle start date"
              type="date"
              value={cycleStartDate}
              onChange={(e) => setCycleStartDate(e.target.value)}
            />
          </form>
        </Sheet>
      </Card>
    );
  }

  const slotsForSelectedDay = menu.slots.filter(
    (s) => s.weekIndex === selectedWeek && s.dayOfWeek === selectedDay
  );
  const slotByMealType = new Map<MealType, MessMenuSlotRecord>();
  for (const s of slotsForSelectedDay) {
    slotByMealType.set(s.mealType, s);
  }

  const isViewingTodayCycle =
    data?.todayCycle?.weekIndex === selectedWeek && data?.todayCycle?.dayOfWeek === selectedDay;

  return (
    <div className="space-y-4">
      {/* Header & cycle controls */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              {menu.name}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {menu.cycleWeeks === 1
                ? tr("Repeats weekly", "ಪ್ರತಿ ವಾರ ಪುನರಾವರ್ತನೆ", "साप्ताहिक दोहराव")
                : tr(`${menu.cycleWeeks}-week rotation`, `${menu.cycleWeeks} ವಾರಗಳ ಚಕ್ರ`, `${menu.cycleWeeks}-सप्ताह का चक्र`)}{" "}
              · {tr("Week", "ವಾರ", "सप्ताह")} {selectedWeek + 1}, {localizeDay(DAY_FULL[selectedDay] ?? "")}
              {isViewingTodayCycle
                ? ` (${tr("Active for selected date", "ಆಯ್ದ ದಿನಾಂಕಕ್ಕೆ ಸಕ್ರಿಯ", "चयनित तिथि के लिए सक्रिय")})`
                : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSettingsOpen(true)}>
              <Settings2 className="h-4 w-4" aria-hidden="true" />
              {tr("Settings", "ಸೆಟ್ಟಿಂಗ್‌ಗಳು", "सेटिंग्स")}
            </Button>
          </div>
        </div>

        {/* Week selector if multi-week */}
        {menu.cycleWeeks > 1 && (
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Menu cycle week">
            {Array.from({ length: menu.cycleWeeks }).map((_, idx) => {
              const active = selectedWeek === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedWeek(idx)}
                  className={`min-h-[38px] rounded-[var(--radius-control)] px-3 text-xs font-medium transition ${
                    active
                      ? "bg-[var(--accent)] text-white"
                      : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {tr("Week", "ವಾರ", "सप्ताह")} {idx + 1}
                </button>
              );
            })}
          </div>
        )}

        {/* Day-of-week selector */}
        <div
          className="grid grid-cols-7 gap-1.5"
          role="tablist"
          aria-label="Day of the week"
        >
          {DAY_SHORT.map((label, idx) => {
            const active = selectedDay === idx;
            const isCycleToday =
              data?.todayCycle?.weekIndex === selectedWeek && data?.todayCycle?.dayOfWeek === idx;
            return (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedDay(idx)}
                className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl text-xs font-medium transition ${
                  active
                    ? "bg-[var(--accent)] text-white shadow-xs"
                    : "bg-[var(--bg-surface-muted)]/75 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{localizeDay(label)}</span>
                {isCycleToday && (
                  <span
                    className={`mt-0.5 h-1 w-1 rounded-full ${
                      active ? "bg-white" : "bg-[var(--accent)]"
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Meal slots grid */}
      <div className="grid gap-3 md:grid-cols-2">
        {MESS_SLOTS_ORDER.map((mealType) => {
          const slot = slotByMealType.get(mealType);
          const isLogging = slot ? loggingSlotId === slot.id : false;

          return (
            <Card key={mealType} padding="md" className="flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                      {localizeMealType(mealType)}
                    </h3>
                    {slot ? (
                      <p className="font-metric text-xs text-[var(--text-muted)]">
                        {slot.approxTotals.kcal != null
                          ? `${tr("approx.", "ಅಂದಾಜು", "लगभग")} ${slot.approxTotals.kcal} kcal`
                          : tr("approx. calories unavailable", "ಅಂದಾಜು ಕ್ಯಾಲೋರಿ ಲಭ್ಯವಿಲ್ಲ", "अनुमानित कैलोरी उपलब्ध नहीं")}
                        {slot.approxTotals.proteinG != null
                          ? ` · ${slot.approxTotals.proteinG}g ${tr("protein", "ಪ್ರೋಟೀನ್", "प्रोटीन")}`
                          : ""}
                      </p>
                    ) : (
                      <p className="text-xs text-[var(--text-muted)]">
                        {tr("Not planned yet", "ಇನ್ನೂ ಯೋಜಿಸಿಲ್ಲ", "अभी तय नहीं है")}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openSlotEditor(mealType, slot)}
                    aria-label={`Edit ${MEAL_TYPE_LABELS[mealType]}`}
                    className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {slot ? (
                  <ul className="space-y-1 text-sm text-[var(--text-primary)]">
                    {slot.items.map((item) => (
                      <li key={item.id} className="flex items-baseline justify-between gap-2">
                        <span className="truncate">{item.foodName}</span>
                        <span className="font-metric shrink-0 text-xs text-[var(--text-muted)]">
                          {item.quantity} × {item.unitLabel}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">
                    {tr(
                      `Add your PG's usual dishes for ${DAY_FULL[selectedDay] ?? ""} ${MEAL_TYPE_LABELS[mealType].toLowerCase()}.`,
                      `${localizeDay(DAY_FULL[selectedDay] ?? "")} ${localizeMealType(mealType)} ಗಾಗಿ ನಿಮ್ಮ ಪಿಜಿ ಭಕ್ಷ್ಯಗಳನ್ನು ಸೇರಿಸಿ.`,
                      `${localizeDay(DAY_FULL[selectedDay] ?? "")} के ${localizeMealType(mealType)} के लिए अपने पीजी के सामान्य व्यंजन जोड़ें।`
                    )}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                {slot ? (
                  <>
                    <Button
                      variant={slot.alreadyLogged ? "secondary" : "primary"}
                      size="sm"
                      disabled={!isEditable || isLogging}
                      onClick={() => void handleOneTapLog(slot)}
                    >
                      {slot.alreadyLogged ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          {tr("Logged · Log again", "ದಾಖಲಾಗಿದೆ · ಮತ್ತೆ ದಾಖಲಿಸಿ", "दर्ज · फिर से दर्ज करें")}
                        </>
                      ) : (
                        <>
                          <UtensilsCrossed className="h-3.5 w-3.5" aria-hidden="true" />
                          {isLogging
                            ? tr("Logging…", "ದಾಖಲಿಸಲಾಗುತ್ತಿದೆ…", "दर्ज हो रहा है…")
                            : tr("I ate this", "ಇದನ್ನು ತಿಂದೆ", "मैंने यह खाया")}
                        </>
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={!isEditable}
                      onClick={() =>
                        onEditBeforeSaving({
                          mealType: slot.mealType,
                          notes: slot.notes ?? "Edited from PG mess menu",
                          items: slot.items.map((i) => ({
                            foodId: i.foodId,
                            foodName: i.foodName,
                            quantity: i.quantity,
                            unitLabel: i.unitLabel,
                          })),
                        })
                      }
                    >
                      {tr("Edit before saving", "ಉಳಿಸುವ ಮೊದಲು ಬದಲಿಸಿ", "सहेजने से पहले बदलें")}
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openSlotEditor(mealType)}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {tr("Add dishes", "ಭಕ್ಷ್ಯಗಳನ್ನು ಸೇರಿಸಿ", "व्यंजन जोड़ें")}
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Menu settings sheet */}
      <Sheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Mess menu settings"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={seeding}
              onClick={() => {
                setSettingsOpen(false);
                void handleSeedStarter();
              }}
            >
              Reset to starter PG menu
            </Button>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setSettingsOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={savingSettings}
                onClick={(e) => void handleSaveSettings(e)}
              >
                {savingSettings ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>
        }
      >
        <form onSubmit={(e) => void handleSaveSettings(e)} className="space-y-4">
          <TextField
            id="mess-menu-name"
            label="Menu name"
            value={menuName}
            onChange={(e) => setMenuName(e.target.value)}
            placeholder="e.g. Weekly Mess Menu"
          />
          <SelectField
            id="mess-menu-cycle"
            label="Repeat cycle"
            value={String(cycleWeeks)}
            onChange={(e) => setCycleWeeks(Number(e.target.value))}
          >
            <option value="1">1-week cycle</option>
            <option value="2">2-week cycle</option>
            <option value="3">3-week cycle</option>
            <option value="4">4-week cycle (monthly)</option>
          </SelectField>
          <TextField
            id="mess-menu-start"
            label="Cycle start date"
            type="date"
            value={cycleStartDate}
            onChange={(e) => setCycleStartDate(e.target.value)}
          />
        </form>
      </Sheet>

      {/* Slot editor sheet */}
      <Sheet
        open={editingSlot !== null}
        onClose={() => setEditingSlot(null)}
        title={
          editingSlot
            ? `${DAY_FULL[editingSlot.dayOfWeek]} · ${MEAL_TYPE_LABELS[editingSlot.mealType]}`
            : "Edit slot"
        }
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            {editingSlot?.existingSlotId ? (
              <Button
                variant="danger"
                size="sm"
                disabled={savingSlot}
                onClick={() => void handleDeleteSlot(editingSlot.existingSlotId!)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear slot
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setEditingSlot(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={savingSlot || slotItems.length === 0}
                onClick={() => void handleSaveSlot()}
              >
                {savingSlot ? "Saving…" : "Save slot"}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Selected items */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              Dishes in this meal ({slotItems.length})
            </p>
            {slotItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border-strong)] px-3 py-4 text-center text-xs text-[var(--text-muted)]">
                Search below to add dishes to this menu slot.
              </p>
            ) : (
              <div className="space-y-2">
                {slotItems.map((item, idx) => (
                  <div
                    key={`${item.foodId}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {item.foodName}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">{item.unitLabel}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0.25}
                        max={20}
                        step={0.5}
                        aria-label={`Quantity for ${item.foodName}`}
                        value={item.quantity}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (!Number.isFinite(val) || val <= 0) return;
                          setSlotItems((prev) =>
                            prev.map((it, i) => (i === idx ? { ...it, quantity: val } : it))
                          );
                        }}
                        className="font-metric h-9 w-16 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-center text-sm"
                      />
                      <button
                        type="button"
                        aria-label={`Remove ${item.foodName}`}
                        onClick={() =>
                          setSlotItems((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <TextField
            id="mess-slot-notes"
            label="Optional note"
            optional
            placeholder="e.g. Extra curd available on Tuesdays"
            value={slotNotes}
            onChange={(e) => setSlotNotes(e.target.value)}
          />

          {/* Food search */}
          <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Add from Indian food library
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={foodQuery}
                onChange={(e) => setFoodQuery(e.target.value)}
                placeholder="Search dosa, chapati, dal, paneer, egg…"
                className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 pr-3 pl-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
              />
            </div>

            <div className="max-h-52 space-y-1 overflow-y-auto pr-1">
              {searchingFoods ? (
                <Skeleton className="h-12 w-full" />
              ) : foodResults.length === 0 ? (
                <p className="py-3 text-center text-xs text-[var(--text-muted)]">
                  No matching foods found.
                </p>
              ) : (
                foodResults.map((food) => (
                  <button
                    key={food.id}
                    type="button"
                    onClick={() => handleAddFoodToSlot(food)}
                    className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition hover:bg-[var(--bg-surface-muted)]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {food.name}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {food.defaultServing?.label ?? `100 ${food.basis.toLowerCase()}`}
                        {food.prepType ? ` · ${FOOD_PREP_LABELS[food.prepType]}` : ""}
                        {food.perDefaultServing.protein != null
                          ? ` · ${Math.round(food.perDefaultServing.protein)}g protein`
                          : ""}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--accent-ink)]">
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
