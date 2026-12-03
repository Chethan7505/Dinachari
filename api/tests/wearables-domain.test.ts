import { describe, expect, it } from "vitest";
import {
  buildDeterministicExternalId,
  classifyWearableImport,
  normalizeWearableJson,
  parseWearableCsv,
  type ExistingWearableState,
} from "../src/domain/wearables.js";

function emptyExisting(): ExistingWearableState {
  return {
    existingActivityExternalIds: new Set(),
    existingSleepExternalIds: new Set(),
    existingWeightExternalIds: new Set(),
    existingWorkoutExternalIds: new Set(),
    manualActivityDates: new Set(),
    manualWeightDates: new Set(),
    manualSleepWindows: [],
    manualWorkoutKeys: new Set(),
  };
}

describe("Wearables domain logic", () => {
  it("normalizes JSON payloads and generates deterministic externalIds", () => {
    const id1 = buildDeterministicExternalId("HEALTH_CONNECT", "activity", "2026-11-26");
    const id2 = buildDeterministicExternalId("HEALTH_CONNECT", "activity", "2026-11-26");
    expect(id1).toBe(id2);

    const batch = normalizeWearableJson(
      {
        provider: "NOISEFIT_EXPORT",
        deviceName: "NoiseFit Force Plus",
        activitySummaries: [{ date: "2026-11-26", steps: 8420, restingHeartRateBpm: 62 }],
        sleepSessions: [
          {
            sleepStart: "2026-11-25T18:00:00.000Z",
            wakeAt: "2026-11-26T01:30:00.000Z",
          },
        ],
      },
      "Asia/Kolkata"
    );

    expect(batch.totalReceived).toBe(2);
    expect(batch.activitySummaries[0]?.externalId).toBe(
      buildDeterministicExternalId("NOISEFIT_EXPORT", "activity", "2026-11-26")
    );
    expect(batch.sleepSessions[0]?.durationMinutes).toBe(450);
    expect(batch.sleepSessions[0]?.logDate).toBe("2026-11-26");
  });

  it("parses CSV exports into activity, weight, and sleep records", () => {
    const csv = [
      "date,steps,distance_meters,resting_hr,spo2,weight_kg",
      "2026-11-25,7500,5200,64,98,65.4",
      "2026-11-26,9100,6400,61,99,",
    ].join("\n");

    const batch = parseWearableCsv(csv, {
      provider: "GENERIC_CSV",
      deviceName: "NoiseFit",
      timezone: "Asia/Kolkata",
    });

    expect(batch.activitySummaries).toHaveLength(2);
    expect(batch.weightEntries).toHaveLength(1);
    expect(batch.weightEntries[0]?.weightKg).toBe(65.4);

    const quotedCsv = [
      'date,notes,steps,resting_hr',
      '2026-11-27,"Walk, ""morning"" campus",8200,60',
    ].join("\n");
    const quotedBatch = parseWearableCsv(quotedCsv, {
      provider: "GENERIC_CSV",
      timezone: "Asia/Kolkata",
    });
    expect(quotedBatch.activitySummaries).toHaveLength(1);
    expect(quotedBatch.activitySummaries[0]?.steps).toBe(8200);
    expect(quotedBatch.activitySummaries[0]?.restingHeartRateBpm).toBe(60);
  });

  it("skips duplicates and protects MANUAL records from being overwritten", () => {
    const batch = normalizeWearableJson(
      {
        provider: "HEALTH_CONNECT",
        activitySummaries: [
          { externalId: "act-dup", date: "2026-11-24", steps: 4000 },
          { externalId: "act-manual", date: "2026-11-25", steps: 5000 },
          { externalId: "act-new", date: "2026-11-26", steps: 8200 },
        ],
        sleepSessions: [
          {
            externalId: "sl-conflict",
            sleepStart: "2026-11-25T18:00:00.000Z",
            wakeAt: "2026-11-26T01:00:00.000Z",
          },
        ],
      },
      "Asia/Kolkata"
    );

    const existing = emptyExisting();
    existing.existingActivityExternalIds.add("act-dup");
    existing.manualActivityDates.add("2026-11-25");
    existing.manualSleepWindows.push({
      sleepStart: new Date("2026-11-25T17:30:00.000Z"),
      wakeAt: new Date("2026-11-26T00:30:00.000Z"),
    });

    const result = classifyWearableImport(batch, existing);
    expect(result.counts).toEqual({
      received: 4,
      toCreate: 1,
      duplicates: 1,
      manualConflicts: 2,
    });
    expect(result.toCreate.activitySummaries[0]?.externalId).toBe("act-new");
  });
});
