import { describe, expect, it } from "vitest";
import {
  evaluateReminderEligibility,
  getLocalTimeHHMM,
  isReminderDueAtTime,
  isReminderDueOnDate,
  isWithinQuietHours,
} from "../src/domain/reminders.js";

describe("reminders domain", () => {
  it("converts UTC timestamps to Asia/Kolkata local HH:MM accurately", () => {
    // 15:15 UTC == 20:45 Asia/Kolkata (+05:30)
    const utc1515 = new Date("2026-11-27T15:15:00.000Z");
    expect(getLocalTimeHHMM(utc1515, "Asia/Kolkata")).toBe("20:45");

    // Local date boundary: 19:00 UTC is 00:30 next day in Asia/Kolkata
    const utc1900 = new Date("2026-11-27T19:00:00.000Z");
    expect(getLocalTimeHHMM(utc1900, "Asia/Kolkata")).toBe("00:30");
  });

  it("evaluates weekday, weekend, and custom reminder frequencies", () => {
    // 2026-11-27 is Friday (5), 2026-11-28 is Saturday (6)
    expect(isReminderDueOnDate({ enabled: true, frequency: "WEEKDAYS", weekdays: [] }, "2026-11-27")).toBe(true);
    expect(isReminderDueOnDate({ enabled: true, frequency: "WEEKDAYS", weekdays: [] }, "2026-11-28")).toBe(false);
    expect(isReminderDueOnDate({ enabled: true, frequency: "WEEKENDS", weekdays: [] }, "2026-11-28")).toBe(true);
    expect(isReminderDueOnDate({ enabled: true, frequency: "CUSTOM", weekdays: [5] }, "2026-11-27")).toBe(true);
    expect(isReminderDueOnDate({ enabled: false, frequency: "DAILY", weekdays: [] }, "2026-11-27")).toBe(false);
  });

  it("handles daytime and overnight quiet hours", () => {
    expect(isWithinQuietHours("23:00", "22:30", "07:00")).toBe(true);
    expect(isWithinQuietHours("06:30", "22:30", "07:00")).toBe(true);
    expect(isWithinQuietHours("20:45", "22:30", "07:00")).toBe(false);
  });

  it("suppresses daily review reminder when dailyReviewCompleted is true or already dispatched", () => {
    const baseInput = {
      reminder: {
        type: "DAILY_LOG_REVIEW" as const,
        enabled: true,
        frequency: "DAILY" as const,
        weekdays: [],
      },
      preference: {
        pushEnabled: true,
        dailyReviewEnabled: true,
        quietHoursStart: "22:30",
        quietHoursEnd: "07:00",
      },
      dailyReviewCompleted: false,
      alreadyDispatchedToday: false,
      activeSubscriptionsCount: 1,
      localDateStr: "2026-11-27",
      localTimeHHMM: "20:45",
    };

    expect(evaluateReminderEligibility(baseInput)).toEqual({ eligible: true });

    expect(
      evaluateReminderEligibility({ ...baseInput, dailyReviewCompleted: true })
    ).toMatchObject({ eligible: false, skipStatus: "SKIPPED_REVIEWED" });

    expect(
      evaluateReminderEligibility({ ...baseInput, alreadyDispatchedToday: true })
    ).toMatchObject({ eligible: false });

    expect(
      evaluateReminderEligibility({
        ...baseInput,
        preference: { ...baseInput.preference, pushEnabled: false },
      })
    ).toMatchObject({ eligible: false, skipStatus: "SKIPPED_DISABLED" });

    expect(
      evaluateReminderEligibility({ ...baseInput, localTimeHHMM: "23:15" })
    ).toMatchObject({ eligible: false, skipStatus: "SKIPPED_QUIET_HOURS" });

    expect(
      evaluateReminderEligibility({ ...baseInput, activeSubscriptionsCount: 0 })
    ).toMatchObject({ eligible: false, skipStatus: "SKIPPED_NO_SUBSCRIPTION" });

    expect(
      evaluateReminderEligibility({
        ...baseInput,
        reminder: { ...baseInput.reminder, scheduledTime: "08:00" },
        localTimeHHMM: "20:45",
      })
    ).toMatchObject({ eligible: false, skipStatus: "SKIPPED_DISABLED" });
  });

  it("matches reminder scheduled time within window and tolerates small early clock skew", () => {
    expect(isReminderDueAtTime("20:42", "20:45", 60)).toBe(true); // 3 min early
    expect(isReminderDueAtTime("20:45", "20:45", 60)).toBe(true);
    expect(isReminderDueAtTime("21:30", "20:45", 60)).toBe(true);
    expect(isReminderDueAtTime("22:00", "20:45", 60)).toBe(false); // 75 min late
    expect(isReminderDueAtTime("08:00", "20:45", 60)).toBe(false);
  });
});
