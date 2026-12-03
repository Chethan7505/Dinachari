import { Check, Clock, Edit2, Pause, Play, Plus, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { SupplementSheet } from "../components/SupplementSheet";
import { Badge, Button, Card, ConfirmSheet, DateNavigator, EmptyState, Skeleton } from "../components/ui";
import {
  createSupplementIntake,
  deleteSupplement,
  deleteSupplementIntake,
  fetchSupplements,
  fetchSupplementsDashboard,
  SUPPLEMENT_FORM_LABELS,
  SUPPLEMENT_FREQ_LABELS,
  updateSupplement,
  updateSupplementSchedule,
  type DueDoseStatusRecord,
  type SupplementRecord,
  type SupplementsDashboardResponse,
} from "../lib/api";
import { enqueueOfflineAction, flushOfflineQueue, getOfflineQueueAsync } from "../lib/offlineQueue";

export function SupplementsPage() {
  const [selectedDate, setSelectedDate] = useState<string | undefined>(undefined);
  const [dash, setDash] = useState<SupplementsDashboardResponse | null>(null);
  const [supplements, setSupplements] = useState<SupplementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingSupplement, setEditingSupplement] = useState<SupplementRecord | null>(null);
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
          <h1 className="text-2xl font-semibold">Supplements</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Track your own supplements, schedules, and intake history.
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
            Add supplement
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

      {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}

      {/* Consistency summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card padding="sm">
          <div className="text-xs text-[var(--text-secondary)]">Active</div>
          <div className="mt-1 text-lg font-semibold">{dash.activeCount}</div>
        </Card>
        <Card padding="sm">
          <div className="text-xs text-[var(--text-secondary)]">Weekly consistency</div>
          <div className="mt-1 text-lg font-semibold">
            {dash.weeklyConsistency.completionPct !== null
              ? `${dash.weeklyConsistency.completionPct}%`
              : "—"}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            {dash.weeklyConsistency.takenDoses}/{dash.weeklyConsistency.expectedDoses} doses
          </div>
        </Card>
        <Card padding="sm">
          <div className="text-xs text-[var(--text-secondary)]">Monthly consistency</div>
          <div className="mt-1 text-lg font-semibold">
            {dash.monthlyConsistency.completionPct !== null
              ? `${dash.monthlyConsistency.completionPct}%`
              : "—"}
          </div>
        </Card>
        <Card padding="sm">
          <div className="text-xs text-[var(--text-secondary)]">Skipped (week)</div>
          <div className="mt-1 text-lg font-semibold">{dash.weeklyConsistency.skippedDoses}</div>
        </Card>
      </div>

      {/* Today's scheduled doses */}
      <Card>
        <h2 className="text-base font-semibold">Scheduled doses</h2>
        {dash.todayDoses.length === 0 ? (
          <p className="mt-2 text-xs text-[var(--text-secondary)]">
            No scheduled doses for this date. Add a supplement with a schedule or log an ad-hoc dose below.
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
                        ? "Taken"
                        : dose.status === "SKIPPED"
                          ? "Skipped"
                          : "Pending"}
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
                      Take
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleLogDose(dose, "SKIPPED")}
                      aria-label={`Skip ${dose.supplementName}`}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Skip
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
            <h2 className="text-base font-semibold">Supplement ingredients (this week)</h2>
            <Badge tone="neutral">Separate from food</Badge>
          </div>
          {dash.ingredientSummary.overlaps.length > 0 && (
            <div className="mt-2.5 rounded-[var(--radius-control)] border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-3 py-2 text-xs text-[var(--amber-ink)]">
              Overlapping ingredients across active supplements:{" "}
              {dash.ingredientSummary.overlaps
                .map((o) => `${o.ingredientName} (${o.supplementNames.join(", ")})`)
                .join("; ")}
              . Please review your product labels.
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
        <h2 className="text-base font-semibold">Your supplements</h2>
        {supplements.length === 0 ? (
          <EmptyState
            title="No supplements added yet"
            description="Add a supplement to record its composition, schedule, and daily intake."
            action={
              <Button
                onClick={() => {
                  setEditingSupplement(null);
                  setSheetOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add your first supplement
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
                        {supp.isActive ? "Active" : "Inactive"}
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
                        Log dose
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

                {supp.schedules.length > 0 && (
                  <div className="mt-2.5 space-y-1 text-xs text-[var(--text-secondary)]">
                    {supp.schedules.map((sc) => (
                      <div key={sc.id} className="flex items-center justify-between gap-2">
                        <span>
                          {SUPPLEMENT_FREQ_LABELS[sc.frequency]} at {sc.scheduledTime} ·{" "}
                          {sc.doseQuantity} {sc.doseUnit}
                          {sc.isPaused ? " (Paused)" : ""}
                        </span>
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
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Recent intake history */}
      {dash.recentIntakes.length > 0 && (
        <Card>
          <h2 className="mb-2 text-base font-semibold">Recent intake history</h2>
          <ul className="divide-y divide-[var(--border-subtle)] text-sm">
            {dash.recentIntakes.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-medium">{item.supplementName}</span>
                  <span className="ml-2 text-xs text-[var(--text-secondary)]">
                    {item.logDate} · {item.quantity} {item.unit} ·{" "}
                    {item.status === "TAKEN" ? "Taken" : "Skipped"}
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
