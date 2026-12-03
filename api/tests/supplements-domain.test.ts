import { describe, expect, it } from "vitest";
import {
  computeSupplementConsistency,
  isScheduleDueOnDate,
  resolveScheduleStatusesForDate,
  summarizeSupplementIngredients,
  type ScheduleInput,
} from "../src/domain/supplements.js";

const DAILY_MULTI: ScheduleInput = {
  id: "sc-1",
  supplementId: "sup-1",
  supplementName: "Multivitamin",
  doseQuantity: 1,
  doseUnit: "tablet",
  frequency: "DAILY",
  weekdays: [],
  scheduledTime: "08:00",
  startDate: "2026-11-01",
  endDate: null,
  reminderEnabled: true,
  isPaused: false,
};

const WEEKDAY_VIT_C: ScheduleInput = {
  id: "sc-2",
  supplementId: "sup-2",
  supplementName: "Modicare Well Vitamin C",
  doseQuantity: 1,
  doseUnit: "tablet",
  frequency: "WEEKDAYS",
  weekdays: [1, 3, 5], // Mon, Wed, Fri
  scheduledTime: "10:30",
  startDate: "2026-11-01",
  endDate: null,
  reminderEnabled: true,
  isPaused: false,
};

describe("supplements domain", () => {
  it("evaluates due dates for DAILY, WEEKDAYS, AS_NEEDED, and paused schedules", () => {
    // 2026-11-27 is Friday (UTC day = 5)
    expect(isScheduleDueOnDate(DAILY_MULTI, "2026-11-27")).toBe(true);
    expect(isScheduleDueOnDate(WEEKDAY_VIT_C, "2026-11-27")).toBe(true);
    // 2026-11-28 is Saturday (UTC day = 6)
    expect(isScheduleDueOnDate(WEEKDAY_VIT_C, "2026-11-28")).toBe(false);
    expect(isScheduleDueOnDate({ ...DAILY_MULTI, isPaused: true }, "2026-11-27")).toBe(false);
    expect(isScheduleDueOnDate({ ...DAILY_MULTI, frequency: "AS_NEEDED" }, "2026-11-27")).toBe(false);
  });

  it("resolves TAKEN, SKIPPED, and PENDING without auto-marking taken", () => {
    const statuses = resolveScheduleStatusesForDate(
      [DAILY_MULTI, WEEKDAY_VIT_C],
      [
        {
          id: "in-1",
          supplementId: "sup-1",
          scheduleId: "sc-1",
          quantity: 1,
          unit: "tablet",
          logDate: "2026-11-27",
          status: "TAKEN",
        },
      ],
      "2026-11-27"
    );

    expect(statuses[0]?.status).toBe("TAKEN");
    expect(statuses[1]?.status).toBe("PENDING");
  });

  it("matches ad-hoc intakes 1-to-1 when a supplement has multiple schedules in a day", () => {
    const eveningMulti: ScheduleInput = {
      ...DAILY_MULTI,
      id: "sc-1-eve",
      scheduledTime: "20:00",
    };
    const statuses = resolveScheduleStatusesForDate(
      [DAILY_MULTI, eveningMulti],
      [
        {
          id: "in-adhoc-1",
          supplementId: "sup-1",
          scheduleId: null,
          quantity: 1,
          unit: "tablet",
          logDate: "2026-11-27",
          status: "TAKEN",
        },
      ],
      "2026-11-27"
    );

    expect(statuses[0]?.status).toBe("TAKEN");
    expect(statuses[1]?.status).toBe("PENDING");
  });

  it("excludes skipped doses from taken count in weekly consistency", () => {
    const consistency = computeSupplementConsistency(
      [DAILY_MULTI],
      [
        {
          id: "in-1",
          supplementId: "sup-1",
          scheduleId: "sc-1",
          quantity: 1,
          unit: "tablet",
          logDate: "2026-11-23",
          status: "TAKEN",
        },
        {
          id: "in-2",
          supplementId: "sup-1",
          scheduleId: "sc-1",
          quantity: 1,
          unit: "tablet",
          logDate: "2026-11-24",
          status: "SKIPPED",
        },
      ],
      "2026-11-23",
      "2026-11-24"
    );

    expect(consistency.expectedDoses).toBe(2);
    expect(consistency.takenDoses).toBe(1);
    expect(consistency.skippedDoses).toBe(1);
    expect(consistency.completionPct).toBe(50);
  });

  it("sums multi-unit ingredients separately and flags overlapping ingredients across active supplements", () => {
    const summary = summarizeSupplementIngredients(
      [
        {
          supplementName: "Multivitamin",
          quantity: 1,
          ingredients: [
            { name: "Vitamin C", amount: 80, unit: "mg" },
            { name: "Vitamin D3", amount: 400, unit: "IU" },
          ],
        },
        {
          supplementName: "Modicare Well Vitamin C",
          quantity: 1,
          ingredients: [{ name: "Vitamin C", amount: 500, unit: "mg" }],
        },
      ],
      [
        { name: "Multivitamin", ingredients: [{ name: "Vitamin C" }, { name: "Vitamin D3" }] },
        { name: "Modicare Well Vitamin C", ingredients: [{ name: "Vitamin C" }] },
      ]
    );

    expect(summary.totals.find((t) => t.ingredientName === "Vitamin C")?.totalAmount).toBe(580);
    expect(summary.totals.find((t) => t.ingredientName === "Vitamin D3")?.unit).toBe("IU");
    expect(summary.overlaps).toHaveLength(1);
    expect(summary.overlaps[0]?.ingredientName).toBe("Vitamin C");
    expect(summary.overlaps[0]?.supplementNames).toEqual(["Multivitamin", "Modicare Well Vitamin C"]);
  });
});
