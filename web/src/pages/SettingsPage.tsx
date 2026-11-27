import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { NotificationSettingsSection } from "../components/NotificationSettingsSection";
import { ThemeSelector } from "../components/ThemeToggle";
import { Badge, Button, Card, EmptyState, NumberField, Sheet, Skeleton, TextField } from "../components/ui";
import {
  deleteAccount,
  exportAccountData,
  fetchTargets,
  updateTarget,
  type AuthUser,
  type NutritionTargetRow,
  type TargetKey,
} from "../lib/api";
import { formatQuantity, parseDecimalInput } from "../lib/format";
import { targetEditValueSchema } from "../lib/onboardingSchema";
import { originLabel, TARGET_META } from "./OnboardingWizard";

interface SettingsPageProps {
  user: AuthUser;
  onLogout: () => void;
  loggingOut: boolean;
}

export function SettingsPage({ user, onLogout, loggingOut }: SettingsPageProps) {
  const [targets, setTargets] = useState<Partial<Record<TargetKey, NutritionTargetRow>>>({});
  const [loadingTargets, setLoadingTargets] = useState(true);
  const [targetsError, setTargetsError] = useState<string | null>(null);

  const [editingKey, setEditingKey] = useState<TargetKey | null>(null);
  const [editValueInput, setEditValueInput] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  // Data & Privacy
  const [exportingData, setExportingData] = useState(false);
  const [privacyError, setPrivacyError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [savingTarget, setSavingTarget] = useState(false);

  const loadTargets = useCallback(async () => {
    setLoadingTargets(true);
    setTargetsError(null);
    try {
      const data = await fetchTargets();
      setTargets(data.current);
    } catch (err) {
      setTargetsError(err instanceof Error ? err.message : "Could not load targets");
    } finally {
      setLoadingTargets(false);
    }
  }, []);

  useEffect(() => {
    void loadTargets();
  }, [loadTargets]);

  function startEditing(key: TargetKey) {
    const existing = targets[key];
    setEditingKey(key);
    setEditValueInput(existing ? String(existing.value) : "");
    setEditError(null);
  }

  async function saveEdit(key: TargetKey) {
    const parsedNum = parseDecimalInput(editValueInput);
    const parsed = targetEditValueSchema.safeParse(parsedNum ?? Number.NaN);
    if (!parsed.success) {
      setEditError(parsed.error.issues[0]?.message ?? "Enter a valid number");
      return;
    }

    setSavingTarget(true);
    setEditError(null);
    try {
      const meta = TARGET_META[key];
      const { target } = await updateTarget(key, {
        value: parsed.data,
        unit: meta.unit,
        note: "Updated in Settings",
      });
      setTargets((prev) => ({ ...prev, [key]: target }));
      setEditingKey(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Could not save target");
    } finally {
      setSavingTarget(false);
    }
  }

  const targetKeys = Object.keys(TARGET_META) as TargetKey[];
  const hasAnyTarget = targetKeys.some((k) => Boolean(targets[k]));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Manage your daily targets, theme, and account.
        </p>
      </div>

      {/* Section 1: Targets */}
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Targets</h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Tracking goals and estimates — not medical advice.
            </p>
          </div>
        </div>

        {loadingTargets ? (
          <div className="mt-4 space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : targetsError ? (
          <div className="mt-4 space-y-3">
            <p role="alert" className="text-sm text-[var(--danger)]">
              {targetsError}
            </p>
            <Button variant="secondary" size="sm" onClick={() => void loadTargets()}>
              Try again
            </Button>
          </div>
        ) : !hasAnyTarget ? (
          <div className="mt-4">
            <EmptyState
              title="No targets set yet"
              description="Set your own daily targets below or revisit onboarding."
              action={
                <Button variant="secondary" size="sm" onClick={() => startEditing("KCAL")}>
                  Set daily energy
                </Button>
              }
            />
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--border-subtle)]">
            {targetKeys.map((key) => {
              const row = targets[key];
              const meta = TARGET_META[key];
              const isEditing = editingKey === key;

              if (!row && !isEditing) {
                return null;
              }

              return (
                <li key={key} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium">{meta.label}</div>
                      {row && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge>{originLabel(row.origin)}</Badge>
                          <Badge tone="accent">estimate</Badge>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5">
                      {row && !isEditing && (
                        <span className="text-sm font-semibold text-[var(--accent-ink)]">
                          {formatQuantity(row.value, row.unit)}
                        </span>
                      )}
                      {!isEditing && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => startEditing(key)}
                        >
                          {row ? "Edit" : "Set"}
                        </Button>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <div className="mt-3 space-y-2.5">
                      <NumberField
                        id={`settings-target-${key}`}
                        label={meta.label}
                        value={editValueInput}
                        onValueChange={setEditValueInput}
                        unit={meta.unit}
                        error={editError ?? undefined}
                      />
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          disabled={savingTarget}
                          onClick={() => void saveEdit(key)}
                        >
                          {savingTarget ? "Saving…" : "Save"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={savingTarget}
                          onClick={() => setEditingKey(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Section 2: Notifications & Reminders */}
      <NotificationSettingsSection />

      {/* Section 3: Appearance */}
      <Card>
        <h2 className="text-base font-semibold">Appearance</h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Choose Light, Dark, or match your device setting.
        </p>
        <div className="mt-4">
          <ThemeSelector />
        </div>
      </Card>

      {/* Section 3: Account */}
      <Card>
        <h2 className="text-base font-semibold">Account</h2>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-[var(--text-secondary)]">Name</dt>
            <dd className="font-medium">{user.name}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-[var(--text-secondary)]">Email</dt>
            <dd className="truncate font-medium">{user.email}</dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
          <Link
            to="/onboarding"
            className="inline-flex min-h-[44px] items-center text-sm font-medium text-[var(--accent-ink)] underline underline-offset-4 hover:opacity-80"
          >
            Redo onboarding
          </Link>

          <Button variant="danger" size="sm" onClick={onLogout} disabled={loggingOut}>
            {loggingOut ? "Logging out…" : "Log out"}
          </Button>
        </div>
      </Card>

      {/* Section 4: Data & Privacy */}
      <Card>
        <h2 className="text-base font-semibold">Data &amp; Privacy</h2>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Download a full copy of your Dinachari records or permanently delete your account.
        </p>

        {privacyError && (
          <p role="alert" className="mt-3 text-xs text-[var(--danger)]">
            {privacyError}
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={exportingData}
            onClick={async () => {
              setPrivacyError(null);
              setExportingData(true);
              try {
                const payload = await exportAccountData();
                const blob = new Blob([JSON.stringify(payload, null, 2)], {
                  type: "application/json",
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `dinachari-export-${new Date().toISOString().slice(0, 10)}.json`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
              } catch (err) {
                setPrivacyError(err instanceof Error ? err.message : "Could not export data");
              } finally {
                setExportingData(false);
              }
            }}
          >
            {exportingData ? "Exporting..." : "Export my data (JSON)"}
          </Button>

          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              setDeleteConfirmText("");
              setPrivacyError(null);
              setDeleteOpen(true);
            }}
          >
            Delete my account
          </Button>
        </div>
      </Card>

      <Sheet
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete your account?"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={deleteConfirmText !== "DELETE" || deletingAccount}
              onClick={async () => {
                setDeletingAccount(true);
                setPrivacyError(null);
                try {
                  await deleteAccount(deleteConfirmText);
                  window.location.href = "/";
                } catch (err) {
                  setPrivacyError(err instanceof Error ? err.message : "Could not delete account");
                  setDeletingAccount(false);
                }
              }}
            >
              {deletingAccount ? "Deleting..." : "Permanently delete"}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-[var(--text-secondary)]">
            This permanently deletes your profile, meals, habits, health logs, supplements, workouts, inventory, and expenses. This cannot be undone.
          </p>
          <TextField
            id="delete-confirm-input"
            label='Type "DELETE" to confirm'
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder="DELETE"
          />
        </div>
      </Sheet>
    </div>
  );
}
export default SettingsPage;
