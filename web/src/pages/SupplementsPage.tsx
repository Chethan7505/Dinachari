import { Check, Clock, Edit2, Package, Pause, Play, Plus, ShoppingBasket, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { SupplementSheet } from "../components/SupplementSheet";
import {
  Badge,
  Button,
  Card,
  ConfirmSheet,
  DateNavigator,
  EmptyState,
  NumberField,
  SelectField,
  Skeleton,
  TextField,
} from "../components/ui";
import {
  addSupplementToGrocery,
  createSupplementIntake,
  createSupplementSchedule,
  deleteSupplement,
  deleteSupplementIntake,
  deleteSupplementSchedule,
  fetchSupplements,
  fetchSupplementsDashboard,
  SUPPLEMENT_FORM_LABELS,
  SUPPLEMENT_FREQ_LABELS,
  updateSupplement,
  updateSupplementSchedule,
  type DueDoseStatusRecord,
  type SupplementFrequencyType,
  type SupplementRecord,
  type SupplementsDashboardResponse,
} from "../lib/api";
import { useI18n } from "../lib/i18n";
import { enqueueOfflineAction, flushOfflineQueue, getOfflineQueueAsync } from "../lib/offlineQueue";

export function SupplementsPage() {
  const { t, tr } = useI18n();
  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [dash, setDash] = useState<SupplementsDashboardResponse | null>(null);
  const [supplements, setSupplements] = useState<SupplementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingSupplement, setEditingSupplement] = useState<SupplementRecord | null>(null);
  const [addingSchedForId, setAddingSchedForId] = useState<string | null>(null);
  const [newSchedTime, setNewSchedTime] = useState("21:00");
  const [newSchedQty, setNewSchedQty] = useState("1");
  const [newSchedUnit, setNewSchedUnit] = useState("tablet");
  const [newSchedFreq, setNewSchedFreq] = useState<SupplementFrequencyType>("DAILY");
  const [savingSched, setSavingSched] = useState(false);
  const [groceryBusyId, setGroceryBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingQueueCount, setPendingQueueCount] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState<{
    type: "supplement" | "intake";
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadAll = useCallback(async (date?: string) => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, sRes] = await Promise.all([
        fetchSupplementsDashboard(date),
        fetchSupplements(true),
      ]);
      setDash(dRes);
      setSupplements(sRes.supplements);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load supplements");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(selectedDate);
  }, [loadAll, selectedDate]);

  useEffect(() => {
    let active = true;
    function syncQueueState() {
      void getOfflineQueueAsync().then((items) => {
        if (!active) return;
        setPendingQueueCount(
          items.filter((q) => q.endpoint === "/api/supplement-intakes").length
        );
      });
    }
    syncQueueState();
    window.addEventListener("dinachari:offline-queue-changed", syncQueueState);
    return () => {
      active = false;
      window.removeEventListener("dinachari:offline-queue-changed", syncQueueState);
    };
  }, []);

  async function handleConfirmDelete() {
    if (!confirmDelete || !dash) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      if (confirmDelete.type === "supplement") {
        await deleteSupplement(confirmDelete.id);
      } else {
        await deleteSupplementIntake(confirmDelete.id);
      }
      setConfirmDelete(null);
      await loadAll(dash.date);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete item");
    } finally {
      setDeleting(false);
    }
  }

  async function handleLogDose(dose: DueDoseStatusRecord, status: "TAKEN" | "SKIPPED") {
    if (!dash) return;
    const payload = {
      supplementId: dose.supplementId,
      scheduleId: dose.scheduleId,
      quantity: dose.doseQuantity,
      unit: dose.doseUnit,
      date: dash.date,
      status,
      clientRequestId: crypto.randomUUID(),
    };

    try {
      await createSupplementIntake(payload);
      await loadAll(dash.date);
    } catch (err) {
      if (!navigator.onLine || err instanceof TypeError) {
        await enqueueOfflineAction(
          "/api/supplement-intakes",
          payload,
          `${dose.supplementName} (${status.toLowerCase()})`
        );
        return;
      }
      setError(err instanceof Error ? err.message : "Could not record intake");
    }
  }

  async function handleAdHocTake(supp: SupplementRecord) {
    if (!dash) return;
    const payload = {
      supplementId: supp.id,
      quantity: 1,
      unit: supp.servingSize,
      date: dash.date,
      status: "TAKEN" as const,
      clientRequestId: crypto.randomUUID(),
    };

    try {
      await createSupplementIntake(payload);
      await loadAll(dash.date);
    } catch (err) {
      if (!navigator.onLine || err instanceof TypeError) {
        await enqueueOfflineAction("/api/supplement-intakes", payload, `${supp.name} (taken)`);
        return;
      }
      setError(err instanceof Error ? err.message : "Could not log intake");
    }
  }

  async function handleAddSchedule(supp: SupplementRecord) {
    if (!dash) return;
    const qty = Number(newSchedQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("Enter a valid positive dose quantity.");
      return;
    }
    setSavingSched(true);
    setError(null);
    try {
      await createSupplementSchedule({
        supplementId: supp.id,
        doseQuantity: qty,
        doseUnit: newSchedUnit.trim() || supp.servingSize,
        frequency: newSchedFreq,
        scheduledTime: newSchedTime,
        reminderEnabled: true,
      });
      setAddingSchedForId(null);
      setNotice(`Added ${newSchedTime} schedule for ${supp.name}`);
      await loadAll(dash.date);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add dose schedule");
    } finally {
      setSavingSched(false);
    }
  }

  async function handleAddToGrocery(suppId: string, label: string) {
    setGroceryBusyId(suppId);
    setError(null);
    try {
      const res = await addSupplementToGrocery(suppId);
      setNotice(
        res.alreadyPending
          ? `"${res.groceryItem.name}" is already on your grocery list`
          : `Added "${label}" refill to your grocery list`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add to grocery list");
    } finally {
      setGroceryBusyId(null);
    }
  }

  if (loading && !dash) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-2/3" />
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (error && !dash) {
    return (
      <Card className="text-center">
        <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>
        <Button className="mt-4" onClick={() => void loadAll(selectedDate)}>Try again</Button>
      </Card>
    );
  }

  if (!dash) return null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t("nav.supplements")}</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {tr(
              "Track your own supplements, schedules, and intake history.",
              "ನಿಮ್ಮ ಸಪ್ಲಿಮೆಂಟ್‌ಗಳು, ವೇಳಾಪಟ್ಟಿ ಮತ್ತು ಸೇವನೆಯ ಇತಿಹಾಸವನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ.",
              "अपने सप्लीमेंट्स, शेड्यूल और सेवन इतिहास को ट्रैक करें।"
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DateNavigator
            date={dash.date}
            today={dash.today}
            canGoNext={dash.date < dash.today}
            onChange={(next) => setSelectedDate(next)}
          />
          <Button
            onClick={() => {
              setEditingSupplement(null);
              setSheetOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {tr("Add supplement", "ಸಪ್ಲಿಮೆಂಟ್ ಸೇರಿಸಿ", "सप्लीमेंट जोड़ें")}
          </Button>
        </div>
      </div>

      {pendingQueueCount > 0 && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-3.5 py-2.5 text-xs text-[var(--amber-ink)]"
        >
          <span>{pendingQueueCount} intake log(s) waiting to sync when online.</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void flushOfflineQueue().then(() => loadAll(dash.date))}
          >
            Sync now
          </Button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-ink)]"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="rounded p-0.5 hover:bg-[var(--bg-surface)]/50"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}

      {/* Low-stock refill alerts */}
      {dash.lowStockSupplements && dash.lowStockSupplements.length > 0 && (
        <Card className="border-[var(--amber)]/40 bg-[var(--amber-soft)]/55">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--amber-ink)]">
            <Package className="h-4 w-4" aria-hidden="true" />
            {tr("Refill heads-up", "ರೀಫಿಲ್ ಸೂಚನೆ", "रीफिल रिमाइंडर")}
          </div>
          <ul className="mt-2 divide-y divide-[var(--border-subtle)] text-xs">
            {dash.lowStockSupplements.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-1 last:pb-0"
              >
                <div>
                  <span className="font-semibold text-[var(--text-primary)]">{item.name}</span>
                  <span className="ml-2 font-metric text-[var(--text-secondary)]">
                    {item.servingsRemaining ?? 0}{" "}
                    {tr("servings left", "ಸರ್ವಿಂಗ್‌ಗಳು ಬಾಕಿ", "सर्विंग बाकी")}
                    {item.estimatedDaysLeft !== null ? ` (~${item.estimatedDaysLeft}d)` : ""}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={groceryBusyId === item.id}
                  onClick={() =>
                    void handleAddToGrocery(item.id, item.linkedGroceryName || item.name)
                  }
                >
                  <ShoppingBasket className="h-3.5 w-3.5" aria-hidden="true" />
                  {tr("Add to grocery", "ದಿನಸಿಗೆ ಸೇರಿಸಿ", "किराना सूची में जोड़ें")}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Consistency summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card padding="sm">
          <div className="text-xs text-[var(--text-secondary)]">
            {tr("Active", "ಸಕ್ರಿಯ", "सक्रिय")}
          </div>
          <div className="mt-1 text-lg font-semibold">{dash.activeCount}</div>
        </Card>
        <Card padding="sm">
          <div className="text-xs text-[var(--text-secondary)]">
            {tr("Weekly consistency", "ವಾರದ ನಿರಂತರತೆ", "साप्ताहिक नियमितता")}
          </div>
          <div className="mt-1 text-lg font-semibold">
            {dash.weeklyConsistency.completionPct !== null
              ? `${dash.weeklyConsistency.completionPct}%`
              : "—"}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            {dash.weeklyConsistency.takenDoses}/{dash.weeklyConsistency.expectedDoses}{" "}
            {tr("doses", "ಡೋಸ್‌ಗಳು", "खुराक")}
          </div>
        </Card>
        <Card padding="sm">
          <div className="text-xs text-[var(--text-secondary)]">
            {tr("Monthly consistency", "ತಿಂಗಳ ನಿರಂತರತೆ", "मासिक नियमितता")}
          </div>
          <div className="mt-1 text-lg font-semibold">
            {dash.monthlyConsistency.completionPct !== null
              ? `${dash.monthlyConsistency.completionPct}%`
              : "—"}
          </div>
        </Card>
        <Card padding="sm">
          <div className="text-xs text-[var(--text-secondary)]">
            {tr("Skipped (week)", "ಬಿಟ್ಟಿದ್ದು (ವಾರ)", "छोड़ी गई (सप्ताह)")}
          </div>
          <div className="mt-1 text-lg font-semibold">{dash.weeklyConsistency.skippedDoses}</div>
        </Card>
      </div>

      {/* Today's scheduled doses */}
      <Card>
        <h2 className="text-base font-semibold">
          {tr("Scheduled doses", "ನಿಗದಿತ ಡೋಸ್‌ಗಳು", "निर्धारित खुराक")}
        </h2>
        {dash.todayDoses.length === 0 ? (
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
            {tr(
              "No scheduled doses for this date. Add a supplement with a schedule or log an ad-hoc dose below.",
              "ಈ ದಿನಾಂಕಕ್ಕೆ ಯಾವುದೇ ನಿಗದಿತ ಡೋಸ್‌ಗಳಿಲ್ಲ. ವೇಳಾಪಟ್ಟಿಯೊಂದಿಗೆ ಸಪ್ಲಿಮೆಂಟ್ ಸೇರಿಸಿ ಅಥವಾ ಕೆಳಗೆ ತಕ್ಷಣದ ಡೋಸ್ ದಾಖಲಿಸಿ.",
              "इस तारीख के लिए कोई निर्धारित खुराक नहीं है। शेड्यूल के साथ सप्लीमेंट जोड़ें या नीचे तुरंत खुराक लॉग करें।"
            )}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
            {dash.todayDoses.map((dose) => (
              <li
                key={dose.scheduleId}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{dose.supplementName}</span>
                    <Badge
                      tone={
                        dose.status === "TAKEN"
                          ? "accent"
                          : dose.status === "SKIPPED"
                            ? "amber"
                            : "neutral"
                      }
                    >
                      {dose.status === "TAKEN"
                        ? tr("Taken", "ತೆಗೆದುಕೊಳ್ಳಲಾಗಿದೆ", "ली गई")
                        : dose.status === "SKIPPED"
                          ? tr("Skipped", "ಬಿಡಲಾಗಿದೆ", "छोड़ी गई")
                          : tr("Pending", "ಬಾಕಿ ಇದೆ", "बाकी")}
                    </Badge>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {dose.scheduledTime} · {dose.doseQuantity} {dose.doseUnit}
                  </div>
                </div>

                {dash.isEditable && dose.status === "PENDING" && (
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      onClick={() => void handleLogDose(dose, "TAKEN")}
                      aria-label={`Mark ${dose.supplementName} as taken`}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {tr("Take", "ತೆಗೆದುಕೊಳ್ಳಿ", "लें")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleLogDose(dose, "SKIPPED")}
                      aria-label={`Skip ${dose.supplementName}`}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      {tr("Skip", "ಬಿಡಿ", "छोड़ें")}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Ingredient summary (strictly separate from food nutrients) */}
      {(dash.ingredientSummary.totals.length > 0 || dash.ingredientSummary.overlaps.length > 0) && (
        <Card>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">
              {tr(
                "Supplement ingredients (this week)",
                "ಸಪ್ಲಿಮೆಂಟ್ ಘಟಕಗಳು (ಈ ವಾರ)",
                "सप्लीमेंट तत्व (इस सप्ताह)"
              )}
            </h2>
            <Badge tone="neutral">
              {tr("Separate from food", "ಆಹಾರದಿಂದ ಪ್ರತ್ಯೇಕ", "भोजन से अलग")}
            </Badge>
          </div>
          {dash.ingredientSummary.overlaps.length > 0 && (
            <div className="mt-2.5 rounded-[var(--radius-control)] border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-3 py-2 text-xs text-[var(--amber-ink)]">
              {tr(
                "Overlapping ingredients across active supplements: ",
                "ಸಕ್ರಿಯ ಸಪ್ಲಿಮೆಂಟ್‌ಗಳಲ್ಲಿ ಪುನರಾವರ್ತಿತ ಘಟಕಗಳು: ",
                "सक्रिय सप्लीमेंट्स में समान तत्व: "
              )}
              {dash.ingredientSummary.overlaps
                .map((o) => `${o.ingredientName} (${o.supplementNames.join(", ")})`)
                .join("; ")}
              .
            </div>
          )}
          {dash.ingredientSummary.totals.length > 0 && (
            <ul className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              {dash.ingredientSummary.totals.map((ing) => (
                <li
                  key={`${ing.ingredientName}-${ing.unit}`}
                  className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-2.5"
                >
                  <div className="font-medium text-[var(--text-primary)]">{ing.ingredientName}</div>
                  <div className="mt-0.5 text-[var(--text-secondary)]">
                    {ing.totalAmount} {ing.unit}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {/* Supplements library */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold">
          {tr("Your supplements", "ನಿಮ್ಮ ಸಪ್ಲಿಮೆಂಟ್‌ಗಳು", "आपके सप्लीमेंट्स")}
        </h2>
        {supplements.length === 0 ? (
          <EmptyState
            title={tr("No supplements added yet", "ಇನ್ನೂ ಸಪ್ಲಿಮೆಂಟ್‌ಗಳನ್ನು ಸೇರಿಸಿಲ್ಲ", "अभी तक कोई सप्लीमेंट नहीं जोड़ा गया")}
            description={tr(
              "Add a supplement to record its composition, schedule, and daily intake.",
              "ಸಪ್ಲಿಮೆಂಟ್‌ನ ಘಟಕಗಳು, ವೇಳಾಪಟ್ಟಿ ಮತ್ತು ದೈನಂದಿನ ಸೇವನೆಯನ್ನು ದಾಖಲಿಸಲು ಅದನ್ನು ಸೇರಿಸಿ.",
              "इसकी सामग्री, शेड्यूल और दैनिक सेवन रिकॉर्ड करने के लिए एक सप्लीमेंट जोड़ें।"
            )}
            action={
              <Button
                onClick={() => {
                  setEditingSupplement(null);
                  setSheetOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {tr("Add your first supplement", "ಮೊದಲ ಸಪ್ಲಿಮೆಂಟ್ ಸೇರಿಸಿ", "पहला सप्लीमेंट जोड़ें")}
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">
            {supplements.map((supp) => (
              <Card key={supp.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold">{supp.name}</span>
                      <Badge tone={supp.isActive ? "accent" : "neutral"}>
                        {supp.isActive
                          ? tr("Active", "ಸಕ್ರಿಯ", "सक्रिय")
                          : tr("Inactive", "ನಿಷ್ಕ್ರಿಯ", "निष्क्रिय")}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {supp.brand ? `${supp.brand} · ` : ""}
                      {SUPPLEMENT_FORM_LABELS[supp.form]} · {supp.servingSize}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {supp.isActive && dash.isEditable && (
                      <Button size="sm" variant="secondary" onClick={() => void handleAdHocTake(supp)}>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        {tr("Log dose", "ಡೋಸ್ ದಾಖಲಿಸಿ", "खुराक लॉग करें")}
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSupplement(supp);
                        setSheetOpen(true);
                      }}
                      aria-label={`Edit ${supp.name}`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                    >
                      <Edit2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void updateSupplement(supp.id, { isActive: !supp.isActive })
                          .then(() => loadAll(dash.date))
                          .catch((err) =>
                            setError(err instanceof Error ? err.message : "Could not update supplement")
                          )
                      }
                      aria-label={supp.isActive ? `Deactivate ${supp.name}` : `Activate ${supp.name}`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)]"
                    >
                      {supp.isActive ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setConfirmDelete({ type: "supplement", id: supp.id, label: supp.name });
                      }}
                      aria-label={`Delete ${supp.name}`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Bottle refill countdown row */}
                {supp.refillStatus && supp.refillStatus.servingsRemaining !== null && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]/70 px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <Package className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                      <span className="font-metric font-medium text-[var(--text-primary)]">
                        {supp.refillStatus.servingsRemaining}{" "}
                        {tr("servings left", "ಸರ್ವಿಂಗ್‌ಗಳು ಬಾಕಿ", "सर्विंग बाकी")}
                      </span>
                      {supp.refillStatus.estimatedDaysLeft !== null && (
                        <span className="font-metric text-[var(--text-secondary)]">
                          · ~{supp.refillStatus.estimatedDaysLeft}{" "}
                          {tr("days", "ದಿನಗಳು", "दिन")}
                        </span>
                      )}
                      {supp.refillStatus.isLowStock && (
                        <Badge tone="amber">{tr("Low stock", "ಕಡಿಮೆ ದಾಸ್ತಾನು", "कम स्टॉक")}</Badge>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={groceryBusyId === supp.id}
                      onClick={() =>
                        void handleAddToGrocery(supp.id, supp.linkedGroceryName || supp.name)
                      }
                    >
                      <ShoppingBasket className="h-3.5 w-3.5" aria-hidden="true" />
                      {tr("Add to grocery", "ದಿನಸಿಗೆ ಸೇರಿಸಿ", "किराना सूची में जोड़ें")}
                    </Button>
                  </div>
                )}

                {supp.ingredients.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {supp.ingredients.map((ing) => (
                      <Badge key={ing.id} tone="neutral">
                        {ing.name}: {ing.amount} {ing.unit}
                        {ing.dailyValuePct !== null ? ` (${ing.dailyValuePct}% DV)` : ""}
                      </Badge>
                    ))}
                  </div>
                )}

                {/* Multi-dose schedule editor */}
                <div className="mt-3 space-y-2 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-secondary)]">
                      {tr("Dose schedules", "ಡೋಸ್ ವೇಳಾಪಟ್ಟಿ", "खुराक शेड्यूल")} ({supp.schedules.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (addingSchedForId === supp.id) {
                          setAddingSchedForId(null);
                        } else {
                          setAddingSchedForId(supp.id);
                          setNewSchedTime(supp.schedules.length > 0 ? "21:00" : "08:00");
                          setNewSchedQty("1");
                          setNewSchedUnit(
                            supp.schedules[0]?.doseUnit || supp.servingSize.replace(/^\d+\s*/, "") || "tablet"
                          );
                          setNewSchedFreq("DAILY");
                        }
                      }}
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent-ink)] hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      {addingSchedForId === supp.id
                        ? t("common.close")
                        : tr("Add dose time", "ಡೋಸ್ ಸಮಯ ಸೇರಿಸಿ", "खुराक का समय जोड़ें")}
                    </button>
                  </div>

                  {supp.schedules.length > 0 && (
                    <div className="space-y-1.5 text-[var(--text-secondary)]">
                      {supp.schedules.map((sc) => (
                        <div key={sc.id} className="flex items-center justify-between gap-2">
                          <span>
                            {SUPPLEMENT_FREQ_LABELS[sc.frequency]} at{" "}
                            <strong className="font-metric text-[var(--text-primary)]">
                              {sc.scheduledTime}
                            </strong>{" "}
                            · {sc.doseQuantity} {sc.doseUnit}
                            {sc.isPaused ? " (Paused)" : ""}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void updateSupplementSchedule(sc.id, { isPaused: !sc.isPaused })
                                  .then(() => loadAll(dash.date))
                                  .catch((err) =>
                                    setError(
                                      err instanceof Error ? err.message : "Could not update schedule"
                                    )
                                  )
                              }
                              className="font-medium text-[var(--accent-ink)] underline underline-offset-2"
                            >
                              {sc.isPaused ? "Resume" : "Pause"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void deleteSupplementSchedule(sc.id)
                                  .then(() => loadAll(dash.date))
                                  .catch((err) =>
                                    setError(
                                      err instanceof Error ? err.message : "Could not delete schedule"
                                    )
                                  )
                              }
                              aria-label={`Remove ${sc.scheduledTime} schedule`}
                              className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {addingSchedForId === supp.id && (
                    <div className="space-y-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-2.5">
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <div>
                          <label
                            htmlFor={`add-sched-time-${supp.id}`}
                            className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
                          >
                            Time
                          </label>
                          <input
                            id={`add-sched-time-${supp.id}`}
                            type="time"
                            value={newSchedTime}
                            onChange={(e) => setNewSchedTime(e.target.value)}
                            className="min-h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-sm"
                          />
                        </div>
                        <NumberField
                          id={`add-sched-qty-${supp.id}`}
                          label="Qty"
                          value={newSchedQty}
                          onValueChange={setNewSchedQty}
                        />
                        <TextField
                          id={`add-sched-unit-${supp.id}`}
                          label="Unit"
                          value={newSchedUnit}
                          onChange={(e) => setNewSchedUnit(e.target.value)}
                        />
                        <SelectField
                          id={`add-sched-freq-${supp.id}`}
                          label="Frequency"
                          value={newSchedFreq}
                          onChange={(e) =>
                            setNewSchedFreq(e.target.value as SupplementFrequencyType)
                          }
                        >
                          <option value="DAILY">Daily</option>
                          <option value="MULTIPLE_DAILY">Multiple daily</option>
                          <option value="AS_NEEDED">As needed</option>
                        </SelectField>
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setAddingSchedForId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          loading={savingSched}
                          onClick={() => void handleAddSchedule(supp)}
                        >
                          Save dose time
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Recent intake history */}
      {dash.recentIntakes.length > 0 && (
        <Card>
          <h2 className="mb-2 text-base font-semibold">
            {tr("Recent intake history", "ಇತ್ತೀಚಿನ ಸೇವನೆಯ ಇತಿಹಾಸ", "हाल का सेवन इतिहास")}
          </h2>
          <ul className="divide-y divide-[var(--border-subtle)] text-sm">
            {dash.recentIntakes.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-medium">{item.supplementName}</span>
                  <span className="ml-2 text-xs text-[var(--text-secondary)]">
                    {item.logDate} · {item.quantity} {item.unit} ·{" "}
                    {item.status === "TAKEN"
                      ? tr("Taken", "ತೆಗೆದುಕೊಳ್ಳಲಾಗಿದೆ", "ली गई")
                      : tr("Skipped", "ಬಿಡಲಾಗಿದೆ", "छोड़ी गई")}
                  </span>
                </div>
                {dash.isEditable && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setConfirmDelete({
                        type: "intake",
                        id: item.id,
                        label: `${item.supplementName} (${item.logDate})`,
                      });
                    }}
                    aria-label={`Remove ${item.supplementName} intake`}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <SupplementSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        initialSupplement={editingSupplement}
        onSaved={() => void loadAll(dash.date)}
      />

      <ConfirmSheet
        open={Boolean(confirmDelete)}
        onClose={() => {
          if (!deleting) setConfirmDelete(null);
        }}
        title={confirmDelete?.type === "supplement" ? "Delete supplement?" : "Remove intake log?"}
        description={
          confirmDelete?.type === "supplement"
            ? `Remove "${confirmDelete.label}" and its schedule? Past intake logs stay in your archive.`
            : `Remove the logged intake for "${confirmDelete?.label ?? ""}"?`
        }
        confirmLabel={confirmDelete?.type === "supplement" ? "Delete supplement" : "Remove log"}
        busy={deleting}
        error={deleteError}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}

export default SupplementsPage;
