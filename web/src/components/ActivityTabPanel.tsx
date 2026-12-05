import { Activity, Radio, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  createManualActivity,
  deleteActivity,
  fetchActivitySummaries,
  fetchWearableHistory,
  type DailyActivitySummaryRecord,
  type WearableImportBatchRecord,
} from "../lib/api";
import { parseDecimalInput } from "../lib/format";
import { LiveSyncSheet } from "./LiveSyncSheet";
import {
  Badge,
  Button,
  Card,
  ConfirmSheet,
  EmptyState,
  HelpGuideButton,
  NumberField,
  Skeleton,
} from "./ui";
import { WearableImportSheet } from "./WearableImportSheet";

export function ActivityTabPanel() {
  const [entries, setEntries] = useState<DailyActivitySummaryRecord[]>([]);
  const [batches, setBatches] = useState<WearableImportBatchRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [liveSyncOpen, setLiveSyncOpen] = useState(false);

  // Manual entry
  const [stepsInput, setStepsInput] = useState("");
  const [distInput, setDistInput] = useState("");
  const [rhrInput, setRhrInput] = useState("");
  const [spo2Input, setSpo2Input] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<DailyActivitySummaryRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [actRes, histRes] = await Promise.all([
        fetchActivitySummaries(),
        fetchWearableHistory(),
      ]);
      setEntries(actRes.entries);
      setBatches(histRes.batches);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load activity data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSaveManual() {
    setError(null);
    const steps = stepsInput.trim() ? parseDecimalInput(stepsInput) : null;
    const distanceMeters = distInput.trim() ? parseDecimalInput(distInput) : null;
    const restingHeartRateBpm = rhrInput.trim() ? parseDecimalInput(rhrInput) : null;
    const spo2Pct = spo2Input.trim() ? parseDecimalInput(spo2Input) : null;

    if (
      [steps, distanceMeters, restingHeartRateBpm, spo2Pct].some((v) => Number.isNaN(v)) ||
      (steps === null &&
        distanceMeters === null &&
        restingHeartRateBpm === null &&
        spo2Pct === null)
    ) {
      setError("Enter at least one valid activity metric.");
      return;
    }

    setSaving(true);
    try {
      await createManualActivity({
        steps: steps !== null ? Math.round(steps) : null,
        distanceMeters,
        restingHeartRateBpm: restingHeartRateBpm !== null ? Math.round(restingHeartRateBpm) : null,
        spo2Pct,
        clientRequestId: crypto.randomUUID(),
      });
      setStepsInput("");
      setDistInput("");
      setRhrInput("");
      setSpo2Input("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save activity");
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteActivity(confirmDelete.id);
      setConfirmDelete(null);
      await load();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete activity entry");
    } finally {
      setDeleting(false);
    }
  }

  if (loading && entries.length === 0) {
    return <Skeleton className="h-48 w-full" />;
  }

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold">Activity &amp; Wearables</h2>
              <HelpGuideButton
                ariaLabel="How to connect your watch and import activity data"
                title="Connecting watches & logging activity"
                intro="Three simple ways to track your steps, heart rate, and sleep in Dinachari."
                sections={[
                  {
                    heading: "Option 1 — Live Auto-Sync (Recommended)",
                    steps: [
                      "Link your smartwatch app (NoiseFit, Samsung Health, etc.) to Android Health Connect.",
                      "Tap 'Live Auto-Sync' and generate a personal sync token.",
                      "Use MacroDroid, Tasker, or HTTP Shortcuts to POST daily metrics to your Dinachari webhook URL.",
                    ],
                  },
                  {
                    heading: "Option 2 — Import JSON / CSV Export",
                    steps: [
                      "For Google Fit: visit takeout.google.com → select only 'Fit' → download and upload the Daily activity metrics CSV.",
                      "For NoiseFit / Health Connect: export your JSON or CSV file from the app's data export settings.",
                      "Tap 'Import JSON/CSV', choose the file, review the preview, and confirm.",
                    ],
                  },
                  {
                    heading: "Option 3 — Manual Entry",
                    steps: [
                      "Type any metric you want below (steps, distance, resting heart rate, or SpO2) and tap 'Log manual activity'.",
                      "Manual entries are never overwritten by automatic watch imports.",
                    ],
                  },
                ]}
              />
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Connect live watch sync, import JSON/CSV exports, or log daily steps manually. Wearable metrics are estimates, not medical advice.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setLiveSyncOpen(true)}>
              <Radio className="h-4 w-4" aria-hidden="true" />
              Live Auto-Sync
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              Import JSON/CSV
            </Button>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-xs text-[var(--danger)]">
            {error}
          </p>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <NumberField
            id="act-steps"
            label="Steps"
            optional
            integerOnly
            placeholder="e.g. 7500"
            value={stepsInput}
            onValueChange={setStepsInput}
          />
          <NumberField
            id="act-dist"
            label="Distance (m)"
            optional
            placeholder="e.g. 5200"
            value={distInput}
            onValueChange={setDistInput}
          />
          <NumberField
            id="act-rhr"
            label="Resting HR (bpm)"
            optional
            integerOnly
            placeholder="e.g. 64"
            value={rhrInput}
            onValueChange={setRhrInput}
          />
          <NumberField
            id="act-spo2"
            label="SpO2 (%)"
            optional
            placeholder="e.g. 98"
            value={spo2Input}
            onValueChange={setSpo2Input}
          />
        </div>
        <div className="mt-3 flex justify-end">
          <Button size="sm" variant="secondary" onClick={() => void handleSaveManual()} disabled={saving}>
            <Activity className="h-4 w-4" aria-hidden="true" />
            {saving ? "Saving..." : "Log manual activity"}
          </Button>
        </div>
      </Card>

      <Card>
        <h3 className="mb-2 text-base font-semibold">Daily activity log</h3>
        {entries.length === 0 ? (
          <EmptyState
            title="No activity summaries yet"
            description="Import a NoiseFit / Health Connect file or log today's steps above."
          />
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)] text-sm">
            {entries.slice(0, 14).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{e.logDate}</span>
                    <Badge tone={e.source === "WEARABLE" ? "accent" : "neutral"}>
                      {e.source === "WEARABLE" ? "Wearable estimate" : "Manual"}
                    </Badge>
                    {e.deviceName && (
                      <span className="text-xs text-[var(--text-muted)]">{e.deviceName}</span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    {e.steps !== null ? `${e.steps.toLocaleString()} steps` : "—"}
                    {e.distanceMeters !== null ? ` · ${(e.distanceMeters / 1000).toFixed(2)} km` : ""}
                    {e.restingHeartRateBpm !== null ? ` · RHR ${e.restingHeartRateBpm} bpm` : ""}
                    {e.spo2Pct !== null ? ` · SpO2 ${e.spo2Pct}%` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setConfirmDelete(e);
                  }}
                  aria-label={`Delete activity summary for ${e.logDate}`}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {batches.length > 0 && (
        <Card>
          <h3 className="mb-2 text-base font-semibold">Recent wearable imports</h3>
          <ul className="divide-y divide-[var(--border-subtle)] text-xs">
            {batches.slice(0, 8).map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-medium">{b.provider}</span>
                  <span className="ml-2 text-[var(--text-secondary)]">
                    {new Date(b.importedAt).toLocaleString()}
                  </span>
                </div>
                <span className="text-[var(--text-secondary)]">
                  +{b.recordsCreated} created · {b.recordsSkippedDuplicate} dup ·{" "}
                  {b.recordsSkippedManualConflict} manual kept
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <WearableImportSheet
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={load}
      />

      <LiveSyncSheet
        open={liveSyncOpen}
        onClose={() => setLiveSyncOpen(false)}
        onSynced={load}
      />

      <ConfirmSheet
        open={Boolean(confirmDelete)}
        onClose={() => {
          if (!deleting) setConfirmDelete(null);
        }}
        title="Delete activity entry?"
        description={`Delete the daily activity summary for ${confirmDelete?.logDate ?? ""}?`}
        confirmLabel="Delete entry"
        busy={deleting}
        error={deleteError}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
