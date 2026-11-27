import { describe, expect, it } from "vitest";
import {
  getLocalDateString,
  getMondayToSundayWeek,
  isDailyHabitDone,
  resolveWaterTargetForDate,
  validateEditableDate,
} from "../src/domain/habits.js";

describe("Habits & timezone domain logic", () => {
  it("computes local date in user timezone rather than UTC", () => {
    // 19:00 UTC on Nov 27 is 00:30 IST on Nov 28
    const instant = new Date("2026-11-27T19:00:00.000Z");
    expect(getLocalDateString(instant, "UTC")).toBe("2026-11-27");
    expect(getLocalDateString(instant, "Asia/Kolkata")).toBe("2026-11-28");
  });

  it("computes Monday-to-Sunday week boundaries", () => {
    // 2026-11-27 is a Friday
    expect(getMondayToSundayWeek("2026-11-27")).toEqual({
      weekStart: "2026-11-23",
      weekEnd: "2026-11-29",
    });
    // Sunday stays in the same week
    expect(getMondayToSundayWeek("2026-11-29")).toEqual({
      weekStart: "2026-11-23",
      weekEnd: "2026-11-29",
    });
    // Monday starts the week
    expect(getMondayToSundayWeek("2026-11-23")).toEqual({
      weekStart: "2026-11-23",
      weekEnd: "2026-11-29",
    });
  });

  it("validates editable date window (no future, max 14 days past)", () => {
    const today = "2026-11-27";
    expect(validateEditableDate(today, today)).toEqual({ ok: true, date: today });
    expect(validateEditableDate("2026-11-13", today)).toEqual({
      ok: true,
      date: "2026-11-13",
    });

    const future = validateEditableDate("2026-11-28", today);
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.code).toBe("FUTURE_DATE");

    const tooOld = validateEditableDate("2026-11-12", today);
    expect(tooOld.ok).toBe(false);
    if (!tooOld.ok) expect(tooOld.code).toBe("DATE_TOO_OLD");
  });

  it("enforces daily completion rules (fruits need 2, others 1)", () => {
    expect(isDailyHabitDone("fruits", 0)).toBe(false);
    expect(isDailyHabitDone("fruits", 1)).toBe(false);
    expect(isDailyHabitDone("fruits", 2)).toBe(true);

    expect(isDailyHabitDone("protein", 0)).toBe(false);
    expect(isDailyHabitDone("protein", 1)).toBe(true);
  });

  it("resolves historical WATER_ML target effective on a given date", () => {
    const targets = [
      {
        value: 2000,
        effectiveFrom: new Date("2026-11-01T00:00:00.000Z"),
        createdAt: new Date("2026-11-01T00:00:00.000Z"),
      },
      {
        value: 2500,
        effectiveFrom: new Date("2026-11-20T00:00:00.000Z"),
        createdAt: new Date("2026-11-20T00:00:00.000Z"),
      },
    ];

    expect(resolveWaterTargetForDate(targets, "2026-11-15", "Asia/Kolkata")).toBe(2000);
    expect(resolveWaterTargetForDate(targets, "2026-11-20", "Asia/Kolkata")).toBe(2500);
    expect(resolveWaterTargetForDate(targets, "2026-10-25", "Asia/Kolkata")).toBeNull();
  });
});
