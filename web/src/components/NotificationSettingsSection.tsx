import { Bell, BellOff, Edit2, Plus, Send, Smartphone, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  createPushSubscription,
  createReminder,
  deletePushSubscription,
  deleteReminder,
  DELIVERY_STATUS_LABELS,
  fetchNotificationHistory,
  fetchNotificationPreferences,
  fetchNotificationPublicKey,
  fetchPushSubscriptions,
  fetchReminders,
  REMINDER_FREQUENCY_LABELS,
  sendTestNotification,
  updateNotificationPreferences,
  updateReminder,
  type NotificationHistoryRecord,
  type NotificationPreferenceRecord,
  type PushSubscriptionRecord,
  type ReminderFrequency,
  type ReminderScheduleRecord,
} from "../lib/api";
import { useI18n } from "../lib/i18n";
import { getBrowserPermissionState, subscribeCurrentBrowser } from "../lib/notifications";
import { Badge, Button, Card, Chip, ConfirmSheet, SelectField, Sheet, Skeleton, TextField } from "./ui";
import { WeekdayScheduleEditor } from "./WeekdayScheduleEditor";

const WEEKDAYS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 0, label: "Sun" },
];

export function NotificationSettingsSection() {
  const { t, tr } = useI18n();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [vapidConfigured, setVapidConfigured] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState(() => getBrowserPermissionState());

  const [pref, setPref] = useState<NotificationPreferenceRecord | null>(null);
  const [subscriptions, setSubscriptions] = useState<PushSubscriptionRecord[]>([]);
  const [reminders, setReminders] = useState<ReminderScheduleRecord[]>([]);
  const [history, setHistory] = useState<NotificationHistoryRecord[]>([]);

  const [subscribing, setSubscribing] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);

  // Quiet hours edit
  const [quietStart, setQuietStart] = useState("");
  const [quietEnd, setQuietEnd] = useState("");

  // Reminder sheet
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState<ReminderScheduleRecord | null>(null);
  const [remTitle, setRemTitle] = useState("");
  const [remMessage, setRemMessage] = useState("");
  const [remTime, setRemTime] = useState("20:45");
  const [remFreq, setRemFreq] = useState<ReminderFrequency>("DAILY");
  const [remWeekdays, setRemWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [remEnabled, setRemEnabled] = useState(true);
  const [savingRem, setSavingRem] = useState(false);
  const [remError, setRemError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<{
    type: "subscription" | "reminder";
    id: string;
    label: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [keyRes, prefRes, subsRes, remRes, histRes] = await Promise.all([
        fetchNotificationPublicKey(),
        fetchNotificationPreferences(),
        fetchPushSubscriptions(),
        fetchReminders(),
        fetchNotificationHistory(),
      ]);
      setVapidConfigured(keyRes.configured);
      setVapidPublicKey(keyRes.publicKey);
      setPref(prefRes.preference);
      setQuietStart(prefRes.preference.quietHoursStart ?? "");
      setQuietEnd(prefRes.preference.quietHoursEnd ?? "");
      setSubscriptions(subsRes.subscriptions);
      setReminders(remRes.reminders);
      setHistory(histRes.history);
      setPermissionState(getBrowserPermissionState());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load notification settings");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleEnableNotifications() {
    setError(null);
    setStatusMsg(null);
    if (!vapidConfigured || !vapidPublicKey) {
      setError("Browser push notifications are not enabled on this server yet. In-app reminders remain active.");
      return;
    }
    setSubscribing(true);
    try {
      const subPayload = await subscribeCurrentBrowser(vapidPublicKey);
      await createPushSubscription(subPayload);
      setStatusMsg("Notifications enabled for this device.");
      await loadAll();
    } catch (err) {
      setPermissionState(getBrowserPermissionState());
      setError(err instanceof Error ? err.message : "Could not enable notifications");
    } finally {
      setSubscribing(false);
    }
  }

  async function handleSendTest() {
    setError(null);
    setStatusMsg(null);
    setSendingTest(true);
    try {
      const res = await sendTestNotification();
      setStatusMsg(`Test notification dispatched to ${res.sent} device(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send test notification");
    } finally {
      setSendingTest(false);
    }
  }

  async function handleSaveQuietHours() {
    setError(null);
    setStatusMsg(null);
    try {
      await updateNotificationPreferences({
        quietHoursStart: quietStart.trim() ? quietStart.trim().slice(0, 5) : null,
        quietHoursEnd: quietEnd.trim() ? quietEnd.trim().slice(0, 5) : null,
      });
      setStatusMsg("Quiet hours saved.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save quiet hours");
    }
  }

  async function runAction(fn: () => Promise<unknown>, fallbackMsg: string) {
    setError(null);
    setStatusMsg(null);
    try {
      await fn();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackMsg);
    }
  }

  function openReminderEditor(rem: ReminderScheduleRecord | null) {
    setEditingReminder(rem);
    setRemError(null);
    if (rem) {
      setRemTitle(rem.title);
      setRemMessage(rem.message);
      setRemTime(rem.scheduledTime);
      setRemFreq(rem.frequency);
      setRemWeekdays(rem.weekdays);
      setRemEnabled(rem.enabled);
    } else {
      setRemTitle("");
      setRemMessage("");
      setRemTime("20:45");
      setRemFreq("DAILY");
      setRemWeekdays([1, 2, 3, 4, 5]);
      setRemEnabled(true);
    }
    setSheetOpen(true);
  }

  async function handleSaveReminder() {
    if (!remTitle.trim() || !remMessage.trim()) {
      setRemError("Reminder title and message are required.");
      return;
    }
    const normalizedTime = remTime.slice(0, 5);
    setSavingRem(true);
    setRemError(null);
    try {
      if (editingReminder) {
        await updateReminder(editingReminder.id, {
          title: remTitle.trim(),
          message: remMessage.trim(),
          scheduledTime: normalizedTime,
          frequency: remFreq,
          weekdays: remFreq === "CUSTOM" ? remWeekdays : [],
          enabled: remEnabled,
        });
      } else {
        await createReminder({
          type: "CUSTOM",
          title: remTitle.trim(),
          message: remMessage.trim(),
          scheduledTime: normalizedTime,
          frequency: remFreq,
          weekdays: remFreq === "CUSTOM" ? remWeekdays : [],
          enabled: remEnabled,
        });
      }
      setSheetOpen(false);
      await loadAll();
    } catch (err) {
      setRemError(err instanceof Error ? err.message : "Could not save reminder");
    } finally {
      setSavingRem(false);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      if (confirmDelete.type === "subscription") {
        await deletePushSubscription(confirmDelete.id);
      } else {
        await deleteReminder(confirmDelete.id);
      }
      setConfirmDelete(null);
      await loadAll();
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : confirmDelete.type === "subscription"
            ? "Could not remove device subscription"
            : "Could not delete reminder"
      );
    } finally {
      setDeleting(false);
    }
  }

  if (loading && !pref) {
    return (
      <Card>
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="mt-3 h-24 w-full" />
      </Card>
    );
  }

  const permissionBadge =
    permissionState === "unavailable"
      ? {
          label: tr("Unavailable in this browser", "ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಲಭ್ಯವಿಲ್ಲ", "इस ब्राउज़र में उपलब्ध नहीं"),
          tone: "neutral" as const,
        }
      : permissionState === "denied"
        ? {
            label: tr("Permission denied", "ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ", "अनुमति अस्वीकृत"),
            tone: "amber" as const,
          }
        : subscriptions.length > 0 && pref?.pushEnabled
          ? {
              label: tr("Subscription active", "ಸಕ್ರಿಯವಾಗಿದೆ", "सदस्यता सक्रिय"),
              tone: "accent" as const,
            }
          : permissionState === "granted"
            ? {
                label: tr("Permission granted", "ಅನುಮತಿ ನೀಡಲಾಗಿದೆ", "अनुमति दी गई"),
                tone: "neutral" as const,
              }
            : {
                label: tr("Not enabled", "ಸಕ್ರಿಯವಾಗಿಲ್ಲ", "सक्रिय नहीं"),
                tone: "neutral" as const,
              };

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">
              {tr("Notifications & Daily Reminders", "ಸೂಚನೆಗಳು ಮತ್ತು ದೈನಂದಿನ ಜ್ಞಾಪನೆಗಳು", "सूचनाएँ और दैनिक रिमाइंडर")}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {tr(
                `Daily data-entry reminder at ${pref?.dailyReviewTime ?? "20:45"} (${pref?.timezone ?? "Asia/Kolkata"}).`,
                `ದೈನಂದಿನ ಜ್ಞಾಪನೆ ${pref?.dailyReviewTime ?? "20:45"} (${pref?.timezone ?? "Asia/Kolkata"}).`,
                `दैनिक रिमाइंडर ${pref?.dailyReviewTime ?? "20:45"} (${pref?.timezone ?? "Asia/Kolkata"}) पर।`
              )}
            </p>
          </div>
          <Badge tone={permissionBadge.tone}>{permissionBadge.label}</Badge>
        </div>

        {permissionState === "denied" && (
          <p className="mt-3 rounded-[var(--radius-control)] bg-[var(--amber-soft)] px-3 py-2 text-xs text-[var(--amber-ink)]">
            Notifications are blocked in your browser settings. To re-enable, allow notifications for this site in your browser&apos;s site permissions, then tap Enable notifications below.
          </p>
        )}

        {!vapidConfigured && (
          <p className="mt-3 rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs text-[var(--text-secondary)]">
            Browser push notifications are not enabled on this server yet. In-app reminder schedules, quiet hours, and daily review work normally.
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          {permissionState !== "unavailable" && permissionState !== "denied" && (
            <Button
              size="sm"
              onClick={() => void handleEnableNotifications()}
              disabled={subscribing || !vapidConfigured}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {subscribing
                ? "Enabling..."
                : !vapidConfigured
                  ? "Browser push unavailable"
                  : subscriptions.length > 0
                    ? "Subscribe this device"
                    : "Enable notifications"}
            </Button>
          )}

          {pref?.pushEnabled && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                void runAction(
                  () => updateNotificationPreferences({ pushEnabled: false }),
                  "Could not pause push notifications"
                )
              }
            >
              <BellOff className="h-4 w-4" aria-hidden="true" />
              Pause push
            </Button>
          )}

          {!pref?.pushEnabled && subscriptions.length > 0 && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                void runAction(
                  () => updateNotificationPreferences({ pushEnabled: true }),
                  "Could not resume push notifications"
                )
              }
            >
              Resume push
            </Button>
          )}

          {subscriptions.length > 0 && vapidConfigured && (
            <Button
              size="sm"
              variant="ghost"
              disabled={sendingTest}
              onClick={() => void handleSendTest()}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              {sendingTest ? "Sending..." : "Send test notification"}
            </Button>
          )}
        </div>

        {error && (
          <p role="alert" className="mt-3 text-xs text-[var(--danger)]">
            {error}
          </p>
        )}
        {statusMsg && (
          <p role="status" className="mt-3 text-xs text-[var(--accent-ink)]">
            {statusMsg}
          </p>
        )}

        {/* Subscribed devices */}
        {subscriptions.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Subscribed devices
            </h3>
            <ul className="space-y-1.5 text-xs">
              {subscriptions.map((sub) => (
                <li
                  key={sub.id}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <Smartphone className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                    <span className="font-medium">{sub.deviceLabel || "Web browser"}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setConfirmDelete({
                        type: "subscription",
                        id: sub.id,
                        label: sub.deviceLabel || "Web browser",
                      });
                    }}
                    aria-label={`Remove ${sub.deviceLabel || "Web browser"} subscription`}
                    className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Quiet hours */}
        <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            {tr("Quiet hours (optional)", "ನಿಶ್ಯಬ್ದ ಸಮಯ (ಐಚ್ಛಿಕ)", "शांत समय (वैकल्पिक)")}
          </h3>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor="qh-start" className="block text-xs text-[var(--text-secondary)]">
                {tr("Start", "ಪ್ರಾರಂಭ", "शुरू")}
              </label>
              <input
                id="qh-start"
                type="time"
                value={quietStart}
                onChange={(e) => setQuietStart(e.target.value)}
                className="mt-1 min-h-[40px] rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor="qh-end" className="block text-xs text-[var(--text-secondary)]">
                {tr("End", "ಅಂತ್ಯ", "समाप्त")}
              </label>
              <input
                id="qh-end"
                type="time"
                value={quietEnd}
                onChange={(e) => setQuietEnd(e.target.value)}
                className="mt-1 min-h-[40px] rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs"
              />
            </div>
            <Button size="sm" variant="secondary" onClick={() => void handleSaveQuietHours()}>
              {tr("Save quiet hours", "ನಿಶ್ಯಬ್ದ ಸಮಯ ಉಳಿಸಿ", "शांत समय सहेजें")}
            </Button>
          </div>
        </div>

        <WeekdayScheduleEditor />
      </Card>

      {/* Reminder schedules */}
      <Card>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">
            {tr("Reminder schedules", "ಜ್ಞಾಪನೆ ವೇಳಾಪಟ್ಟಿ", "रिमाइंडर शेड्यूल")}
          </h2>
          <Button size="sm" variant="secondary" onClick={() => openReminderEditor(null)}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {tr("Add reminder", "ಜ್ಞಾಪನೆ ಸೇರಿಸಿ", "रिमाइंडर जोड़ें")}
          </Button>
        </div>

        <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
          {reminders.map((rem) => (
            <li key={rem.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">{rem.title}</span>
                  <Badge tone={rem.enabled ? "accent" : "neutral"}>
                    {rem.enabled
                      ? tr("Enabled", "ಸಕ್ರಿಯ", "सक्रिय")
                      : tr("Disabled", "ನಿಷ್ಕ್ರಿಯ", "निष्क्रिय")}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {rem.scheduledTime} · {REMINDER_FREQUENCY_LABELS[rem.frequency]} ({rem.timezone})
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    void runAction(
                      () => updateReminder(rem.id, { enabled: !rem.enabled }),
                      "Could not update reminder"
                    )
                  }
                >
                  {rem.enabled ? "Disable" : "Enable"}
                </Button>
                <button
                  type="button"
                  onClick={() => openReminderEditor(rem)}
                  aria-label={`Edit ${rem.title}`}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)]"
                >
                  <Edit2 className="h-4 w-4" aria-hidden="true" />
                </button>
                {rem.isCustom && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setConfirmDelete({
                        type: "reminder",
                        id: rem.id,
                        label: rem.title,
                      });
                    }}
                    aria-label={`Delete ${rem.title}`}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      {/* Delivery history */}
      {history.length > 0 && (
        <Card>
          <h2 className="mb-2 text-base font-semibold">Recent reminder history</h2>
          <ul className="divide-y divide-[var(--border-subtle)] text-xs">
            {history.slice(0, 10).map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-medium text-[var(--text-primary)]">{item.reminderTitle}</span>
                  <span className="ml-2 text-[var(--text-secondary)]">{item.logDate}</span>
                </div>
                <Badge tone={item.status === "SENT" ? "accent" : "neutral"}>
                  {DELIVERY_STATUS_LABELS[item.status]}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Reminder editor sheet */}
      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={
          editingReminder
            ? tr("Edit reminder", "ಜ್ಞಾಪನೆ ತಿದ್ದುಪಡಿ", "रिमाइंडर संपादित करें")
            : tr("New reminder", "ಹೊಸ ಜ್ಞಾಪನೆ", "नया रिमाइंडर")
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setSheetOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button onClick={() => void handleSaveReminder()} disabled={savingRem}>
              {savingRem
                ? tr("Saving...", "ಉಳಿಸಲಾಗುತ್ತಿದೆ...", "सहेजा जा रहा है...")
                : tr("Save reminder", "ಜ್ಞಾಪನೆ ಉಳಿಸಿ", "रिमाइंडर सहेजें")}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <TextField
            id="rem-title"
            label="Title"
            value={remTitle}
            onChange={(e) => setRemTitle(e.target.value)}
            placeholder="Time for your daily check-in!"
          />
          <TextField
            id="rem-msg"
            label="Message"
            value={remMessage}
            onChange={(e) => setRemMessage(e.target.value)}
            placeholder="Update your meals, water, and activity records."
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rem-time" className="block text-sm font-medium">
                Local time
              </label>
              <input
                id="rem-time"
                type="time"
                value={remTime}
                onChange={(e) => setRemTime(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm"
              />
            </div>
            <SelectField
              id="rem-freq"
              label="Frequency"
              value={remFreq}
              onChange={(e) => setRemFreq(e.target.value as ReminderFrequency)}
            >
              {(Object.keys(REMINDER_FREQUENCY_LABELS) as ReminderFrequency[]).map((f) => (
                <option key={f} value={f}>
                  {REMINDER_FREQUENCY_LABELS[f]}
                </option>
              ))}
            </SelectField>
          </div>

          {remFreq === "CUSTOM" && (
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((w) => (
                <Chip
                  key={w.value}
                  selected={remWeekdays.includes(w.value)}
                  onClick={() =>
                    setRemWeekdays((prev) =>
                      prev.includes(w.value)
                        ? prev.filter((d) => d !== w.value)
                        : [...prev, w.value]
                    )
                  }
                >
                  {w.label}
                </Chip>
              ))}
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={remEnabled}
              onChange={(e) => setRemEnabled(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Enabled
          </label>

          {remError && (
            <p role="alert" className="text-xs text-[var(--danger)]">
              {remError}
            </p>
          )}
        </div>
      </Sheet>

      <ConfirmSheet
        open={Boolean(confirmDelete)}
        onClose={() => {
          if (!deleting) setConfirmDelete(null);
        }}
        title={
          confirmDelete?.type === "subscription"
            ? "Remove device subscription?"
            : "Delete reminder?"
        }
        description={
          confirmDelete?.type === "subscription"
            ? `Stop sending browser push notifications to "${confirmDelete.label}"?`
            : `Delete the custom reminder "${confirmDelete?.label ?? ""}"?`
        }
        confirmLabel={confirmDelete?.type === "subscription" ? "Remove device" : "Delete reminder"}
        busy={deleting}
        error={deleteError}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
