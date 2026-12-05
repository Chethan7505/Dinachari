import { CalendarClock, Check } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  fetchWeekdaySchedules,
  saveWeekdaySchedules,
  type WeekdayScheduleRecord,
} from "../lib/api";
import { useI18n } from "../lib/i18n";
import { Button, Skeleton } from "./ui";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function WeekdayScheduleEditor() {
  const { tr, localizeDay } = useI18n();
  const [schedules, setSchedules] = useState<WeekdayScheduleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWeekdaySchedules();
      setSchedules(res.schedules);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load weekday schedules");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function applyPreset(preset: "college_pg" | "relaxed_weekend") {
    setSavedMsg(null);
    setSchedules((prev) =>
      prev.map((row) => {
        const isWeekend = row.dayOfWeek >= 5;
        if (preset === "college_pg") {
          return isWeekend
            ? { ...row, wakeTime: "08:30", sleepTime: "23:30", quietStart: "23:30", quietEnd: "08:30", isWorkoutDay: false }
            : { ...row, wakeTime: "06:45", sleepTime: "22:45", quietStart: "22:45", quietEnd: "06:45", isWorkoutDay: row.dayOfWeek !== 2 };
        }
        return isWeekend
          ? { ...row, wakeTime: "09:00", sleepTime: "00:00", quietStart: "23:45", quietEnd: "09:00", isWorkoutDay: row.dayOfWeek === 5 }
          : { ...row, wakeTime: "07:00", sleepTime: "23:00", quietStart: "23:00", quietEnd: "07:00", isWorkoutDay: row.dayOfWeek < 4 };
      })
    );
  }

  function updateDay(dayOfWeek: number, patch: Partial<WeekdayScheduleRecord>) {
    setSavedMsg(null);
    setSchedules((prev) =>
      prev.map((row) => (row.dayOfWeek === dayOfWeek ? { ...row, ...patch } : row))
    );
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await saveWeekdaySchedules(schedules);
      setSchedules(res.schedules);
      setSavedMsg(
        tr(
          "Per-weekday routine & quiet hours saved.",
          "ವಾರದ ದಿನಗಳ ವೇಳಾಪಟ್ಟಿ ಮತ್ತು ನಿಶ್ಯಬ್ದ ಸಮಯ ಉಳಿಸಲಾಗಿದೆ.",
          "साप्ताहिक दिनचर्या और शांत समय सहेजा गया।"
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save weekday schedules");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
            <CalendarClock className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            {tr("Per-weekday routine & quiet hours", "ವಾರದ ದಿನಗಳ ವೇಳಾಪಟ್ಟಿ ಮತ್ತು ನಿಶ್ಯಬ್ದ ಸಮಯ", "प्रतिदिन दिनचर्या और शांत समय")}
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {tr(
              "Set different wake times, quiet hours, and workout days for weekdays vs weekends.",
              "ವಾರದ ದಿನಗಳು ಮತ್ತು ವಾರಾಂತ್ಯಗಳಿಗೆ ಬೇರೆ ಬೇರೆ ನಿಶ್ಯಬ್ದ ಸಮಯ ಮತ್ತು ವ್ಯಾಯಾಮದ ದಿನಗಳನ್ನು ಹೊಂದಿಸಿ.",
              "सप्ताह के दिनों और सप्ताहांत के लिए अलग जागने का समय, शांत समय और वर्कआउट दिन सेट करें।"
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => applyPreset("college_pg")}>
            {tr("Weekday / Weekend preset", "ವಾರದ ದಿನ / ವಾರಾಂತ್ಯ ಪೂರ್ವನಿಗದಿ", "वीकडे / वीकेंड प्रीसेट")}
          </Button>
        </div>
      </div>

      {loading ? (
        <Skeleton className="mt-3 h-28 w-full" />
      ) : (
        <div className="mt-3 space-y-2">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <th className="py-1.5 pr-2 font-medium">{tr("Day", "ದಿನ", "दिन")}</th>
                  <th className="px-2 py-1.5 font-medium">{tr("Wake", "ಏಳುವ ಸಮಯ", "जागना")}</th>
                  <th className="px-2 py-1.5 font-medium">{tr("Quiet start", "ನಿಶ್ಯಬ್ದ ಆರಂಭ", "शांत शुरू")}</th>
                  <th className="px-2 py-1.5 font-medium">{tr("Quiet end", "ನಿಶ್ಯಬ್ದ ಅಂತ್ಯ", "शांत समाप्त")}</th>
                  <th className="pl-2 py-1.5 font-medium text-right">{tr("Workout day", "ವ್ಯಾಯಾಮ ದಿನ", "वर्कआउट दिन")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {schedules.map((row) => (
                  <tr key={row.dayOfWeek}>
                    <td className="py-1.5 pr-2 font-medium text-[var(--text-primary)]">
                      {localizeDay(DAYS[row.dayOfWeek] ?? "Mon")}
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="time"
                        aria-label={`${DAYS[row.dayOfWeek]} wake time`}
                        value={row.wakeTime ?? ""}
                        onChange={(e) => updateDay(row.dayOfWeek, { wakeTime: e.target.value || null })}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="time"
                        aria-label={`${DAYS[row.dayOfWeek]} quiet start`}
                        value={row.quietStart ?? ""}
                        onChange={(e) => updateDay(row.dayOfWeek, { quietStart: e.target.value || null })}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="time"
                        aria-label={`${DAYS[row.dayOfWeek]} quiet end`}
                        value={row.quietEnd ?? ""}
                        onChange={(e) => updateDay(row.dayOfWeek, { quietEnd: e.target.value || null })}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="pl-2 py-1.5 text-right">
                      <button
                        type="button"
                        aria-pressed={row.isWorkoutDay}
                        onClick={() => updateDay(row.dayOfWeek, { isWorkoutDay: !row.isWorkoutDay })}
                        className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition ${
                          row.isWorkoutDay
                            ? "bg-[var(--accent)] text-white"
                            : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {row.isWorkoutDay && <Check className="h-3 w-3" aria-hidden="true" />}
                        {row.isWorkoutDay
                          ? tr("Yes", "ಹೌದು", "हाँ")
                          : tr("Rest", "ವಿಶ್ರಾಂತಿ", "आराम")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {error && (
            <p role="alert" className="text-xs text-[var(--danger)]">
              {error}
            </p>
          )}
          {savedMsg && (
            <p role="status" className="text-xs text-[var(--accent-ink)]">
              {savedMsg}
            </p>
          )}

          <div className="flex justify-end pt-1">
            <Button size="sm" disabled={saving} onClick={() => void handleSave()}>
              {saving
                ? tr("Saving...", "ಉಳಿಸಲಾಗುತ್ತಿದೆ...", "सहेजा जा रहा है...")
                : tr("Save weekday schedule", "ವಾರದ ವೇಳಾಪಟ್ಟಿ ಉಳಿಸಿ", "साप्ताहिक शेड्यूल सहेजें")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
