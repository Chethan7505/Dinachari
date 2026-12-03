/**
 * Pure domain logic for Reminders, Timezone Scheduling, Quiet Hours,
 * and Daily Review Eligibility.
 */

import { DEFAULT_TIMEZONE } from "./habits.js";

export type ReminderTypeKey =
  | "DAILY_LOG_REVIEW"
  | "BREAKFAST_LOG"
  | "LUNCH_LOG"
  | "DINNER_LOG"
  | "WATER_INTAKE"
  | "SUPPLEMENT"
  | "WORKOUT"
  | "WEIGHT_RECORDING"
  | "SLEEP_LOG"
  | "CUSTOM";

export type ReminderFrequencyKey = "DAILY" | "WEEKDAYS" | "WEEKENDS" | "CUSTOM";

export type DeliveryStatusKey =
  | "SENT"
  | "SKIPPED_REVIEWED"
  | "SKIPPED_QUIET_HOURS"
  | "SKIPPED_DISABLED"
  | "SKIPPED_NO_SUBSCRIPTION"
  | "FAILED_RETRYABLE"
  | "FAILED_PERMANENT";

export const DEFAULT_DAILY_REVIEW_REMINDER = {
  type: "DAILY_LOG_REVIEW" as ReminderTypeKey,
  title: "Time for your daily check-in!",
  message:
    "Before you wrap up your day, update your meals, nutrition, water, sleep and activity records.",
  targetRoute: "/app",
  scheduledTime: "20:45",
  frequency: "DAILY" as ReminderFrequencyKey,
  weekdays: [] as number[],
  timezone: DEFAULT_TIMEZONE,
  enabled: true,
};

/**
 * Formats a Date as "HH:MM" in the given IANA timezone.
 */
export function getLocalTimeHHMM(
  date: Date,
  timeZone: string = DEFAULT_TIMEZONE
): string {
  let safeTz = DEFAULT_TIMEZONE;
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    safeTz = timeZone;
  } catch {
    safeTz = DEFAULT_TIMEZONE;
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: safeTz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const hourRaw = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  const hour = hourRaw === "24" ? "00" : hourRaw;
  return `${hour}:${minute}`;
}

function parseHHMMToMinutes(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

/**
 * Checks whether `localHHMM` falls inside [quietStart, quietEnd].
 * Supports overnight ranges (e.g. 22:30 -> 07:00).
 */
export function isWithinQuietHours(
  localHHMM: string,
  quietStart: string | null | undefined,
  quietEnd: string | null | undefined
): boolean {
  if (!quietStart || !quietEnd) return false;
  const nowM = parseHHMMToMinutes(localHHMM);
  const startM = parseHHMMToMinutes(quietStart);
  const endM = parseHHMMToMinutes(quietEnd);
  if (nowM === null || startM === null || endM === null) return false;
  if (startM === endM) return false;

  if (startM < endM) {
    return nowM >= startM && nowM < endM;
  }
  // Overnight wrap (e.g. 22:30 .. 07:00)
  return nowM >= startM || nowM < endM;
}

/**
 * Returns true if the reminder is scheduled to fire on `localDateStr` (YYYY-MM-DD).
 */
export function isReminderDueOnDate(
  reminder: {
    enabled: boolean;
    frequency: ReminderFrequencyKey;
    weekdays: ReadonlyArray<number>;
  },
  localDateStr: string
): boolean {
  if (!reminder.enabled) return false;

  const d = new Date(`${localDateStr}T00:00:00.000Z`);
  const day = d.getUTCDay(); // 0=Sun, 1=Mon..5=Fri, 6=Sat

  switch (reminder.frequency) {
    case "DAILY":
      return true;
    case "WEEKDAYS":
      return day >= 1 && day <= 5;
    case "WEEKENDS":
      return day === 0 || day === 6;
    case "CUSTOM":
      return reminder.weekdays.includes(day);
  }
}

/**
 * Checks whether `localHHMM` is within `[scheduledHHMM, scheduledHHMM + windowMinutes]`
 * (or up to 5 minutes early to tolerate cron clock skew).
 */
export function isReminderDueAtTime(
  localHHMM: string,
  scheduledHHMM: string,
  windowMinutes: number = 60
): boolean {
  const nowM = parseHHMMToMinutes(localHHMM);
  const schedM = parseHHMMToMinutes(scheduledHHMM);
  if (nowM === null || schedM === null) return true;
  const diff = nowM - schedM;
  return diff >= -5 && diff <= windowMinutes;
}

export interface EligibilityInput {
  reminder: {
    type: ReminderTypeKey;
    enabled: boolean;
    frequency: ReminderFrequencyKey;
    weekdays: ReadonlyArray<number>;
    scheduledTime?: string;
  };
  preference: {
    pushEnabled: boolean;
    dailyReviewEnabled: boolean;
    quietHoursStart: string | null;
    quietHoursEnd: string | null;
  };
  dailyReviewCompleted: boolean;
  alreadyDispatchedToday: boolean;
  activeSubscriptionsCount: number;
  localDateStr: string;
  localTimeHHMM: string;
  scheduleWindowMinutes?: number;
}

export type EligibilityResult =
  | { eligible: true }
  | { eligible: false; skipStatus: DeliveryStatusKey; reason: string };

/**
 * Evaluates whether a reminder should be dispatched for a user on `localDateStr`.
 */
export function evaluateReminderEligibility(
  input: EligibilityInput
): EligibilityResult {
  if (input.alreadyDispatchedToday) {
    return {
      eligible: false,
      skipStatus: "SKIPPED_DISABLED",
      reason: "Already dispatched for this local date",
    };
  }

  if (!input.preference.pushEnabled || !input.reminder.enabled) {
    return {
      eligible: false,
      skipStatus: "SKIPPED_DISABLED",
      reason: "Notifications or reminder disabled",
    };
  }

  if (
    input.reminder.type === "DAILY_LOG_REVIEW" &&
    !input.preference.dailyReviewEnabled
  ) {
    return {
      eligible: false,
      skipStatus: "SKIPPED_DISABLED",
      reason: "Daily review reminder disabled",
    };
  }

  if (!isReminderDueOnDate(input.reminder, input.localDateStr)) {
    return {
      eligible: false,
      skipStatus: "SKIPPED_DISABLED",
      reason: "Not scheduled for this weekday",
    };
  }

  if (
    input.reminder.scheduledTime &&
    !isReminderDueAtTime(
      input.localTimeHHMM,
      input.reminder.scheduledTime,
      input.scheduleWindowMinutes ?? 60
    )
  ) {
    return {
      eligible: false,
      skipStatus: "SKIPPED_DISABLED",
      reason: "Outside scheduled time window",
    };
  }

  if (
    input.reminder.type === "DAILY_LOG_REVIEW" &&
    input.dailyReviewCompleted
  ) {
    return {
      eligible: false,
      skipStatus: "SKIPPED_REVIEWED",
      reason: "Daily review already completed for today",
    };
  }

  if (
    isWithinQuietHours(
      input.localTimeHHMM,
      input.preference.quietHoursStart,
      input.preference.quietHoursEnd
    )
  ) {
    return {
      eligible: false,
      skipStatus: "SKIPPED_QUIET_HOURS",
      reason: "Inside user quiet hours",
    };
  }

  if (input.activeSubscriptionsCount <= 0) {
    return {
      eligible: false,
      skipStatus: "SKIPPED_NO_SUBSCRIPTION",
      reason: "No active push subscriptions",
    };
  }

  return { eligible: true };
}
