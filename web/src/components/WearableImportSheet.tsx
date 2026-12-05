import { Check, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import {
  confirmWearableImport,
  previewWearableImport,
  type WearableImportPreviewResponse,
  type WearableProviderType,
} from "../lib/api";
import { Badge, Button, HelpGuideButton, SelectField, Sheet, TextField } from "./ui";

export interface WearableImportSheetProps {
  open: boolean;
  onClose: () => void;
  onImported: () => Promise<void> | void;
}

export function WearableImportSheet({
  open,
  onClose,
  onImported,
}: WearableImportSheetProps) {
  const [format, setFormat] = useState<"json" | "csv">("json");
  const [provider, setProvider] = useState<WearableProviderType>("NOISEFIT_EXPORT");
  const [deviceName, setDeviceName] = useState("");
  const [rawText, setRawText] = useState("");
  const [preview, setPreview] = useState<WearableImportPreviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      setPreview(null);
      setError(null);
    }
  }, [open]);

  async function handleFileSelect(file: File | null) {
    if (!file) return;
    setError(null);
    const text = await file.text();
    setRawText(text);
    if (file.name.toLowerCase().endsWith(".csv")) {
      setFormat("csv");
    } else if (file.name.toLowerCase().endsWith(".json")) {
      setFormat("json");
    }
  }

  function buildBody() {
    if (format === "csv") {
      return {
        format: "csv" as const,
        provider,
        deviceName: deviceName.trim() || null,
        csvText: rawText,
      };
    }
    return {
      format: "json" as const,
      provider,
      deviceName: deviceName.trim() || null,
      payload: rawText,
    };
  }

  async function handlePreview() {
    setError(null);
    if (!rawText.trim()) {
      setError("Upload or paste a JSON or CSV export first.");
      return;
    }
    setLoading(true);
    try {
      const res = await previewWearableImport(buildBody());
      setPreview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not preview wearable file");
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirm() {
    setError(null);
    setLoading(true);
    try {
      await confirmWearableImport(buildBody());
      await onImported();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not import wearable data");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={preview ? "Preview Wearable Import" : "Import Wearable Data"}
      footer={
        preview ? (
          <div className="flex justify-between gap-2">
            <Button variant="ghost" onClick={() => setPreview(null)}>
              Back
            </Button>
            <Button
              onClick={() => void handleConfirm()}
              disabled={loading || preview.counts.toCreate === 0}
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {loading ? "Importing..." : `Confirm Import (${preview.counts.toCreate})`}
            </Button>
          </div>
        ) : (
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={() => void handlePreview()} disabled={loading}>
              {loading ? "Checking..." : "Preview import"}
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-[var(--radius-control)] bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
          >
            {error}
          </div>
        )}

        {!preview ? (
          <>
            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 px-3 py-2.5 text-xs text-[var(--text-secondary)]">
              <span>Not sure how to download your watch JSON or CSV file?</span>
              <HelpGuideButton
                ariaLabel="How to download watch JSON or CSV files"
                title="How to export watch JSON / CSV data"
                label="How to export"
                intro="Export your daily activity, steps, sleep, or weight file from your watch app or Google Fit, then upload or paste it here."
                sections={[
                  {
                    heading: "Google Fit (Google Takeout CSV)",
                    steps: [
                      "Visit takeout.google.com and sign in with your Google account.",
                      "Click 'Deselect all', scroll down, and tick only 'Fit'.",
                      "Click 'Next step' → 'Create export' and download the ZIP file when ready.",
                      "Unzip and open Fit → Daily activity metrics → upload the CSV file here (Source: Generic CSV).",
                    ],
                  },
                  {
                    heading: "Android Health Connect",
                    steps: [
                      "On Android, open Settings → Security & privacy → Health Connect (or the Health Connect app).",
                      "Make sure your watch app (NoiseFit, Samsung Health, Google Fit, etc.) is syncing to Health Connect.",
                      "Use a Health Connect exporter (or Google Takeout if backed up) to save your JSON/CSV file, then upload it here.",
                    ],
                  },
                  {
                    heading: "NoiseFit / Smart Watch Apps",
                    steps: [
                      "Open the NoiseFit app → Profile / Settings → Data & Privacy → Export data (or sync NoiseFit to Google Fit / Health Connect first).",
                      "Save the exported JSON or CSV file to your phone Downloads folder.",
                      "Tap 'Choose File' below to preview records before importing — duplicates are skipped automatically.",
                    ],
                    note: "You can also tap 'Live Auto-Sync' on the Activity page to push daily metrics automatically without downloading files.",
                  },
                ]}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <SelectField
                id="w-provider"
                label="Source"
                value={provider}
                onChange={(e) => setProvider(e.target.value as WearableProviderType)}
              >
                <option value="NOISEFIT_EXPORT">NoiseFit Export</option>
                <option value="HEALTH_CONNECT">Health Connect</option>
                <option value="GENERIC_JSON">Generic JSON</option>
                <option value="GENERIC_CSV">Generic CSV</option>
              </SelectField>
              <SelectField
                id="w-format"
                label="Format"
                value={format}
                onChange={(e) => setFormat(e.target.value as "json" | "csv")}
              >
                <option value="json">JSON</option>
                <option value="csv">CSV</option>
              </SelectField>
            </div>

            <TextField
              id="w-device"
              label="Device name"
              optional
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="e.g. Smart watch"
            />

            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-muted)] p-4 text-center">
              <Upload className="h-5 w-5 text-[var(--text-secondary)]" aria-hidden="true" />
              <span className="text-xs font-medium">Choose a .json or .csv export file</span>
              <input
                type="file"
                accept=".json,.csv,application/json,text/csv"
                className="hidden"
                onChange={(e) => void handleFileSelect(e.target.files?.[0] ?? null)}
              />
            </label>

            <div>
              <label htmlFor="w-raw" className="block text-xs font-medium text-[var(--text-secondary)]">
                Or paste {format.toUpperCase()} content
              </label>
              <textarea
                id="w-raw"
                rows={4}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={
                  format === "csv"
                    ? "date,steps,distance_meters,resting_hr,spo2\n2026-11-27,8400,5800,61,98"
                    : '{"activitySummaries":[{"date":"2026-11-27","steps":8400}]}'
                }
                className="mt-1 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2.5 font-mono text-xs"
              />
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
                <div className="text-[var(--text-secondary)]">New records</div>
                <div className="mt-0.5 text-lg font-semibold text-[var(--accent-ink)]">
                  {preview.counts.toCreate}
                </div>
              </div>
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
                <div className="text-[var(--text-secondary)]">Received</div>
                <div className="mt-0.5 text-lg font-semibold">{preview.counts.received}</div>
              </div>
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
                <div className="text-[var(--text-secondary)]">Duplicates skipped</div>
                <div className="mt-0.5 text-base font-semibold">{preview.counts.duplicates}</div>
              </div>
              <div className="rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] p-3">
                <div className="text-[var(--text-secondary)]">Manual protected</div>
                <div className="mt-0.5 text-base font-semibold">
                  {preview.counts.manualConflicts}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs">
              <Badge tone="neutral">Activity: {preview.breakdown.activity}</Badge>
              <Badge tone="neutral">Sleep: {preview.breakdown.sleep}</Badge>
              <Badge tone="neutral">Weight: {preview.breakdown.weight}</Badge>
              <Badge tone="neutral">Workouts: {preview.breakdown.workouts}</Badge>
            </div>

            {preview.conflictDetails.length > 0 && (
              <div className="rounded-[var(--radius-control)] bg-[var(--amber-soft)] p-3 text-xs text-[var(--amber-ink)]">
                Manual entries are never overwritten ({preview.conflictDetails.length} protected).
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}
