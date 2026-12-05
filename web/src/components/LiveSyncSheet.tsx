import { Check, Copy, KeyRound, Radio, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  createWearableSyncToken,
  fetchWearableSyncTokens,
  revokeWearableSyncToken,
  sendLiveWearableSync,
  type WearableProviderType,
  type WearableSyncTokenRecord,
} from "../lib/api";
import { todayIsoLocal } from "../lib/format";
import { Button, HelpGuideButton, SelectField, Sheet, Skeleton, TextField } from "./ui";

interface LiveSyncSheetProps {
  open: boolean;
  onClose: () => void;
  onSynced: () => Promise<void> | void;
}

export function LiveSyncSheet({ open, onClose, onSynced }: LiveSyncSheetProps) {
  const [tokens, setTokens] = useState<WearableSyncTokenRecord[]>([]);
  const [endpointPath, setEndpointPath] = useState("/api/wearables/live-sync");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [label, setLabel] = useState("");
  const [provider, setProvider] = useState<WearableProviderType>("HEALTH_CONNECT");
  const [deviceName, setDeviceName] = useState("");
  const [creating, setCreating] = useState(false);

  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  const fullEndpointUrl =
    typeof window !== "undefined" ? `${window.location.origin}${endpointPath}` : endpointPath;

  const loadTokens = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWearableSyncTokens();
      setTokens(res.tokens);
      setEndpointPath(res.syncEndpointPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load sync tokens");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadTokens();
    } else {
      setFreshToken(null);
      setTestResult(null);
      setError(null);
    }
  }, [open, loadTokens]);

  async function handleCopy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setError("Clipboard copy blocked by browser — select and copy the text manually.");
    }
  }

  async function handleCreateToken() {
    setError(null);
    setTestResult(null);
    if (!label.trim()) {
      setError("Give this sync connection a short label.");
      return;
    }
    setCreating(true);
    try {
      const res = await createWearableSyncToken({
        label: label.trim(),
        provider,
        deviceName: deviceName.trim() || null,
      });
      setFreshToken(res.rawToken);
      setTokens((prev) => [res.token, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate sync token");
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(id: string) {
    setError(null);
    try {
      await revokeWearableSyncToken(id);
      setTokens((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke sync token");
    }
  }

  async function handleRunLiveTest() {
    if (!freshToken) return;
    setTesting(true);
    setError(null);
    setTestResult(null);
    try {
      const today = todayIsoLocal();
      const res = await sendLiveWearableSync(freshToken, {
        provider,
        deviceName: deviceName.trim() || "Noise Watch",
        activitySummaries: [
          {
            date: today,
            steps: 6420,
            distanceMeters: 4650,
            restingHeartRateBpm: 66,
            spo2Pct: 98,
            externalId: `live-test-${today}`,
          },
        ],
      });
      setTestResult(
        res.counts.toCreate > 0
          ? `Live sync succeeded (+${res.counts.toCreate} new summary synced).`
          : `Live sync connected (${res.counts.duplicates} already synced, ${res.counts.manualConflicts} manual kept).`
      );
      await loadTokens();
      await onSynced();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Live sync test failed");
    } finally {
      setTesting(false);
    }
  }

  const samplePayload = JSON.stringify(
    {
      provider,
      deviceName: deviceName.trim() || "Smart watch",
      activitySummaries: [
        {
          date: todayIsoLocal(),
          steps: 7250,
          distanceMeters: 5100,
          restingHeartRateBpm: 65,
          spo2Pct: 98,
        },
      ],
    },
    null,
    2
  );

  return (
    <Sheet open={open} onClose={onClose} title="Live Watch Auto-Sync">
      <div className="max-h-[75dvh] space-y-4 overflow-y-auto pr-1 text-sm">
        <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3.5 text-xs text-[var(--text-secondary)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <Radio className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              Automatic watch sync via Health Connect
            </div>
            <HelpGuideButton
              ariaLabel="How to set up live watch auto-sync"
              title="How to connect Live Watch Auto-Sync"
              label="Guide"
              intro="Follow these steps once on your Android phone to automatically sync steps, heart rate, and sleep to Dinachari."
              sections={[
                {
                  heading: "Step 1 — Connect your watch to Android Health Connect",
                  steps: [
                    "Open your watch companion app (e.g., NoiseFit, Google Fit, Mi Fitness, or Samsung Health).",
                    "Go to Settings → Connected Apps / Third-Party Access → enable Android Health Connect.",
                    "Allow read/write permissions for Steps, Distance, Heart Rate, and Sleep.",
                  ],
                },
                {
                  heading: "Step 2 — Generate a personal sync token here",
                  steps: [
                    "Type a connection name below (e.g., My Android Phone) and tap Generate sync token.",
                    "Copy the token immediately — it is shown once for privacy.",
                    "Copy the Webhook URL (POST) shown below.",
                  ],
                },
                {
                  heading: "Step 3 — Link an Android automation app",
                  steps: [
                    "Install an Android automation app (such as MacroDroid, Tasker, or HTTP Shortcuts).",
                    "Create a daily or hourly HTTP POST action to your Dinachari Webhook URL.",
                    "Add the header: Authorization: Bearer <your-token> and Content-Type: application/json.",
                    "Send the sample JSON body format shown below (duplicates are automatically skipped and manual edits are never overwritten).",
                  ],
                  note: "You can tap 'Send test live sync' right after generating a token to confirm everything works.",
                },
              ]}
            />
          </div>
          <p className="mt-1.5 leading-relaxed">
            Generate a personal sync token below and point your Android Health Connect bridge or
            automation app at your Dinachari live-sync URL. Manual logs are always preserved.
          </p>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-[var(--radius-control)] border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
          >
            {error}
          </p>
        )}

        {testResult && (
          <p className="rounded-[var(--radius-control)] border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-ink)]">
            {testResult}
          </p>
        )}

        {/* One-time token reveal + instant test sync (surfaced above form for zero-scroll visibility) */}
        {freshToken && (
          <div className="space-y-3 rounded-[var(--radius-card)] border border-[var(--accent)]/40 bg-[var(--accent-soft)]/50 p-3.5">
            <div className="text-xs font-semibold text-[var(--accent-ink)]">
              Copy your token now — it will only be shown once
            </div>
            <div className="flex items-center gap-2">
              <code className="font-metric block min-w-0 flex-1 truncate rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs text-[var(--text-primary)]">
                {freshToken}
              </code>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void handleCopy("token", freshToken)}
              >
                {copiedKey === "token" ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {copiedKey === "token" ? "Copied" : "Copy"}
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => void handleRunLiveTest()}
                disabled={testing}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${testing ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                {testing ? "Syncing…" : "Send test live sync"}
              </Button>
            </div>
          </div>
        )}

        {/* Create new token */}
        <div className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Create personal sync token
          </div>
          <TextField
            id="sync-token-label"
            label="Connection label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Android Health Connect"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <SelectField
              id="sync-token-provider"
              label="Source"
              value={provider}
              onChange={(e) => setProvider(e.target.value as WearableProviderType)}
            >
              <option value="HEALTH_CONNECT">Health Connect</option>
              <option value="NOISEFIT_EXPORT">NoiseFit</option>
              <option value="GENERIC_JSON">Generic JSON</option>
            </SelectField>
            <TextField
              id="sync-token-device"
              label="Watch / phone"
              optional
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="e.g. Smart watch"
            />
          </div>
          <Button size="sm" onClick={() => void handleCreateToken()} disabled={creating}>
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            {creating ? "Generating…" : "Generate sync token"}
          </Button>
        </div>

        {/* Endpoint & Android payload guide */}
        <div className="space-y-2 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Webhook endpoint (POST)
            </span>
            <button
              type="button"
              onClick={() => void handleCopy("url", fullEndpointUrl)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-ink)] hover:underline"
            >
              {copiedKey === "url" ? "Copied URL" : "Copy URL"}
            </button>
          </div>
          <code className="font-metric block break-all rounded-lg bg-[var(--bg-surface-muted)] px-2.5 py-2 text-[11px] text-[var(--text-primary)]">
            {fullEndpointUrl}
          </code>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Header: <code className="font-metric">Authorization: Bearer &lt;your-token&gt;</code>
          </p>
          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] font-medium text-[var(--text-muted)]">
              Sample JSON body
            </span>
            <button
              type="button"
              onClick={() => void handleCopy("json", samplePayload)}
              className="text-[11px] font-medium text-[var(--accent-ink)] hover:underline"
            >
              {copiedKey === "json" ? "Copied JSON" : "Copy JSON"}
            </button>
          </div>
          <pre className="font-metric max-h-36 overflow-auto rounded-lg bg-[var(--bg-surface-muted)] p-2.5 text-[11px] text-[var(--text-secondary)]">
            {samplePayload}
          </pre>
        </div>

        {/* Active tokens list */}
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Active sync tokens
          </h3>
          {loading ? (
            <Skeleton className="h-16 w-full" />
          ) : tokens.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              No active sync tokens yet. Generate one above to connect your Android device.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              {tokens.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {t.label}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                      <span className="font-metric">{t.tokenPrefix}…</span>
                      {t.lastUsedAt
                        ? ` · Last synced ${new Date(t.lastUsedAt).toLocaleString()}`
                        : " · Never synced yet"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRevoke(t.id)}
                    aria-label={`Revoke sync token ${t.label}`}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Sheet>
  );
}
