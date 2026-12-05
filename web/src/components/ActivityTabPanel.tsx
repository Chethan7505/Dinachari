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
import { useI18n } from "../lib/i18n";

export function ActivityTabPanel() {
  const { tr } = useI18n();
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
              <h2 className="text-base font-semibold">
                {tr("Activity & Wearables", "ಚಟುವಟಿಕೆ ಮತ್ತು ಸ್ಮಾರ್ಟ್‌ವಾಚ್", "गतिविधि और स्मार्टवॉच")}
              </h2>
              <HelpGuideButton
                ariaLabel={tr("How to connect your watch and import activity data", "ನಿಮ್ಮ ವಾಚ್ ಸಂಪರ್ಕಿಸುವುದು ಮತ್ತು ಡೇಟಾ ಆಮದು ಮಾಡುವುದು ಹೇಗೆ", "अपनी वॉच जोड़ने और डेटा आयात करने का तरीका")}
                title={tr("Connecting watches & logging activity", "ವಾಚ್ ಸಂಪರ್ಕ ಮತ್ತು ಚಟುವಟಿಕೆ ದಾಖಲೆ", "वॉच जोड़ना और गतिविधि दर्ज करना")}
                intro={tr("Three simple ways to track your steps, heart rate, and sleep in Dinachari.", "ದಿನಚರಿಯಲ್ಲಿ ನಿಮ್ಮ ಹೆಜ್ಜೆಗಳು, ಹೃದಯ ಬಡಿತ ಮತ್ತು ನಿದ್ರೆಯನ್ನು ದಾಖಲಿಸುವ ಮೂರು ಸುಲಭ ವಿಧಾನಗಳು.", "दिनचरी में अपने कदम, हृदय गति और नींद ट्रैक करने के तीन सरल तरीके।")}
                sections={[
                  {
                    heading: tr("Option 1 — Live Auto-Sync (Recommended)", "ಆಯ್ಕೆ 1 — ಲೈವ್ ಆಟೋ-ಸಿಂಕ್ (ಶಿಫಾರಸು)", "विकल्प 1 — लाइव ऑटो-सिंक (अनुशंसित)"),
                    steps: [
                      tr(
                        "Link your smartwatch app (NoiseFit, Samsung Health, etc.) to Android Health Connect.",
                        "ನಿಮ್ಮ ಸ್ಮಾರ್ಟ್‌ವಾಚ್ ಆ್ಯಪ್ (NoiseFit, Samsung Health) ಅನ್ನು Android Health Connect ಗೆ ಲಿಂಕ್ ಮಾಡಿ.",
                        "अपने स्मार्टवॉच ऐप (NoiseFit, Samsung Health आदि) को Android Health Connect से जोड़ें।"
                      ),
                      tr(
                        "Tap 'Live Auto-Sync' and generate a personal sync token.",
                        "'ಲೈವ್ ಆಟೋ-ಸಿಂಕ್' ಒತ್ತಿ ಮತ್ತು ವೈಯಕ್ತಿಕ ಸಿಂಕ್ ಟೋಕನ್ ರಚಿಸಿ.",
                        "'लाइव ऑटो-सिंक' दबाएं और व्यक्तिगत सिंक टोकन बनाएं।"
                      ),
                      tr(
                        "Use MacroDroid, Tasker, or HTTP Shortcuts to POST daily metrics to your Dinachari webhook URL.",
                        "MacroDroid, Tasker ಅಥವಾ HTTP Shortcuts ಬಳಸಿ ದಿನಚರಿ webhook URL ಗೆ ದೈನಂದಿನ ಡೇಟಾ ಕಳುಹಿಸಿ.",
                        "MacroDroid, Tasker या HTTP Shortcuts का उपयोग करके दैनिक डेटा भेजें।"
                      ),
                    ],
                  },
                  {
                    heading: tr("Option 2 — Import JSON / CSV Export", "ಆಯ್ಕೆ 2 — JSON / CSV ಫೈಲ್ ಆಮದು", "विकल्प 2 — JSON / CSV फ़ाइल आयात"),
                    steps: [
                      tr(
                        "For Google Fit: visit takeout.google.com → select only 'Fit' → download and upload the Daily activity metrics CSV.",
                        "Google Fit ಗಾಗಿ: takeout.google.com ಗೆ ಭೇಟಿ ನೀಡಿ → 'Fit' ಆಯ್ಕೆಮಾಡಿ → Daily activity metrics CSV ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.",
                        "Google Fit के लिए: takeout.google.com पर जाएं → 'Fit' चुनें → Daily activity metrics CSV अपलोड करें।"
                      ),
                      tr(
                        "For NoiseFit / Health Connect: export your JSON or CSV file from the app's data export settings.",
                        "NoiseFit / Health Connect ಗಾಗಿ: ಆ್ಯಪ್‌ನ ಡೇಟಾ ರಫ್ತು ಸೆಟ್ಟಿಂಗ್‌ಗಳಿಂದ JSON ಅಥವಾ CSV ಫೈಲ್ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ.",
                        "NoiseFit / Health Connect के लिए: ऐप की डेटा एक्सपोर्ट सेटिंग्स से JSON या CSV फ़ाइल निर्यात करें।"
                      ),
                      tr(
                        "Tap 'Import JSON/CSV', choose the file, review the preview, and confirm.",
                        "'JSON/CSV ಆಮದು' ಒತ್ತಿ, ಫೈಲ್ ಆಯ್ಕೆಮಾಡಿ, ಪೂರ್ವವೀಕ್ಷಣೆ ಪರಿಶೀಲಿಸಿ ಮತ್ತು ದೃಢೀಕರಿಸಿ.",
                        "'JSON/CSV आयात करें' दबाएं, फ़ाइल चुनें, प्रीव्यू देखें और पुष्टि करें।"
                      ),
                    ],
                  },
                  {
                    heading: tr("Option 3 — Manual Entry", "ಆಯ್ಕೆ 3 — ಕೈಯಾರೆ ದಾಖಲೆ", "विकल्प 3 — मैनुअल प्रविष्टि"),
                    steps: [
                      tr(
                        "Type any metric you want below (steps, distance, resting heart rate, or SpO2) and tap 'Log manual activity'.",
                        "ಕೆಳಗೆ ಯಾವುದೇ ಅಂಕಿಅಂಶವನ್ನು (ಹೆಜ್ಜೆಗಳು, ದೂರ, ಹೃದಯ ಬಡಿತ, SpO2) ನಮೂದಿಸಿ ಮತ್ತು 'ಚಟುವಟಿಕೆ ದಾಖಲಿಸಿ' ಒತ್ತಿ.",
                        "नीचे कोई भी मान (कदम, दूरी, हृदय गति या SpO2) लिखें और 'मैनुअल गतिविधि दर्ज करें' दबाएं।"
                      ),
                      tr(
                        "Manual entries are never overwritten by automatic watch imports.",
                        "ಕೈಯಾರೆ ಮಾಡಿದ ದಾಖಲೆಗಳನ್ನು ವಾಚ್ ಆಮದು ಎಂದಿಗೂ ಬದಲಾಯಿಸುವುದಿಲ್ಲ.",
                        "मैनुअल प्रविष्टियाँ कभी भी स्वचालित वॉच आयात से ओवरराइट नहीं होतीं।"
                      ),
                    ],
                  },
                ]}
              />
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              {tr(
                "Connect live watch sync, import JSON/CSV exports, or log daily steps manually. Wearable metrics are estimates, not medical advice.",
                "ಲೈವ್ ವಾಚ್ ಸಿಂಕ್ ಸಂಪರ್ಕಿಸಿ, JSON/CSV ಆಮದು ಮಾಡಿ ಅಥವಾ ಹೆಜ್ಜೆಗಳನ್ನು ಕೈಯಾರೆ ದಾಖಲಿಸಿ. ವಾಚ್ ಅಂಕಿಅಂಶಗಳು ಅಂದಾಜು ಮಾತ್ರ.",
                "लाइव वॉच सिंक जोड़ें, JSON/CSV आयात करें या दैनिक कदम मैनुअल दर्ज करें। वॉच के आंकड़े अनुमान हैं, चिकित्सीय सलाह नहीं।"
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setLiveSyncOpen(true)}>
              <Radio className="h-4 w-4" aria-hidden="true" />
              {tr("Live Auto-Sync", "ಲೈವ್ ಆಟೋ-ಸಿಂಕ್", "लाइव ऑटो-सिंक")}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              {tr("Import JSON/CSV", "JSON/CSV ಆಮದು", "JSON/CSV आयात")}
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
            label={tr("Steps", "ಹೆಜ್ಜೆಗಳು", "कदम")}
            optional
            integerOnly
            placeholder="e.g. 7500"
            value={stepsInput}
            onValueChange={setStepsInput}
          />
          <NumberField
            id="act-dist"
            label={tr("Distance (m)", "ದೂರ (ಮೀ)", "दूरी (मी)")}
            optional
            placeholder="e.g. 5200"
            value={distInput}
            onValueChange={setDistInput}
          />
          <NumberField
            id="act-rhr"
            label={tr("Resting HR (bpm)", "ಹೃದಯ ಬಡಿತ (bpm)", "रेस्टिंग HR (bpm)")}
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
            {saving
              ? tr("Saving...", "ಉಳಿಸಲಾಗುತ್ತಿದೆ...", "सहेजा जा रहा है...")
              : tr("Log manual activity", "ಚಟುವಟಿಕೆ ದಾಖಲಿಸಿ", "मैनुअल गतिविधि दर्ज करें")}
          </Button>
        </div>
      </Card>

      <Card>
        <h3 className="mb-2 text-base font-semibold">
          {tr("Daily activity log", "ದೈನಂದಿನ ಚಟುವಟಿಕೆ ದಾಖಲೆ", "दैनिक गतिविधि लॉग")}
        </h3>
        {entries.length === 0 ? (
          <EmptyState
            title={tr("No activity summaries yet", "ಇನ್ನೂ ಚಟುವಟಿಕೆ ದಾಖಲೆಗಳಿಲ್ಲ", "अभी कोई गतिविधि सारांश नहीं है")}
            description={tr(
              "Import a NoiseFit / Health Connect / Google Fit file or log today's steps above.",
              "NoiseFit / Health Connect / Google Fit ಫೈಲ್ ಆಮದು ಮಾಡಿ ಅಥವಾ ಮೇಲೆ ಇಂದಿನ ಹೆಜ್ಜೆಗಳನ್ನು ದಾಖಲಿಸಿ.",
              "NoiseFit / Health Connect / Google Fit फ़ाइल आयात करें या ऊपर आज के कदम दर्ज करें।"
            )}
          />
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)] text-sm">
            {entries.slice(0, 14).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{e.logDate}</span>
                    <Badge tone={e.source === "WEARABLE" ? "accent" : "neutral"}>
                      {e.source === "WEARABLE"
                        ? tr("Wearable estimate", "ವಾಚ್ ಅಂದಾಜು", "वॉच अनुमान")
                        : tr("Manual", "ಕೈಯಾರೆ", "मैनुअल")}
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
