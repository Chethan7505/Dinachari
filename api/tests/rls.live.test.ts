import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";
import { describe, expect, it } from "vitest";
import { assertNonBypassRlsRole, withUserDb } from "../src/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();

describe.skipIf(!testDatabaseUrl)("Live PostgreSQL RLS isolation (app_user)", () => {
  it("prevents user A from reading, updating, or deleting user B's user_profiles and sessions rows", async () => {
    const prisma = new PrismaClient({
      datasources: { db: { url: testDatabaseUrl } },
    });

    const createdUserIds: string[] = [];
    const runId = crypto.randomUUID();

    try {
      // Confirm the test connection itself uses a restricted non-bypass role.
      const role = await assertNonBypassRlsRole(prisma);
      expect(role.rolsuper).toBe(false);
      expect(role.rolbypassrls).toBe(false);

      const userA = await prisma.user.create({
        data: {
          googleSub: `rls-live-a-${runId}`,
          email: `alice-${runId}@example.com`,
          name: "Alice RLS",
        },
      });
      createdUserIds.push(userA.id);

      const userB = await prisma.user.create({
        data: {
          googleSub: `rls-live-b-${runId}`,
          email: `bob-${runId}@example.com`,
          name: "Bob RLS",
        },
      });
      createdUserIds.push(userB.id);

      const sessionBExpiresAt = new Date(Date.now() + 60 * 60 * 1000);

      await withUserDb(
        userA.id,
        async (tx) => {
          await tx.userProfile.create({
            data: { userId: userA.id, timezone: "Asia/Kolkata", country: "IN" },
          });
          await tx.session.create({
            data: {
              userId: userA.id,
              tokenHash: `token-a-${runId}`,
              expiresAt: sessionBExpiresAt,
            },
          });
          await tx.bodyMetric.create({
            data: { userId: userA.id, weightKg: 60, heightCm: 175, source: "MANUAL" },
          });
          await tx.nutritionTarget.create({
            data: {
              userId: userA.id,
              key: "KCAL",
              value: 2100,
              unit: "kcal",
              origin: "CALCULATED",
            },
          });
        },
        prisma
      );

      let metricBId = "";
      let targetBId = "";
      let habitDefBId = "";
      let habitLogBId = "";
      let hydrationBId = "";
      let customFoodBId = "";
      let mealBId = "";
      let mealItemBId = "";
      let mealTemplateBId = "";
      let weightBId = "";
      let measurementBId = "";
      let sleepBId = "";
      let outdoorBId = "";
      let checkinBId = "";
      let supplementBId = "";
      let suppIngBId = "";
      let suppSchedBId = "";
      let suppIntakeBId = "";
      let customExBId = "";
      let workoutBId = "";
      let workoutExBId = "";
      let workoutSetBId = "";
      let workoutTplBId = "";
      let notifPrefBId = "";
      let pushSubBId = "";
      let reminderBId = "";
      let deliveryBId = "";
      let reviewBId = "";
      let invItemBId = "";
      let invLedgerBId = "";
      let groceryBId = "";
      let expenseBId = "";
      let aiUsageBId = "";
      let activityBId = "";
      let batchBId = "";
      let favFoodBId = "";
      let messMenuBId = "";
      let messSlotBId = "";
      let messSlotItemBId = "";
      let syncTokenBId = "";
      let recipeBId = "";
      let recipeIngBId = "";
      let lifeModeBId = "";
      let skipCtxBId = "";
      let reflectionBId = "";
      const logDate = new Date("2026-11-27T00:00:00.000Z");

      const sessionB = await withUserDb(
        userB.id,
        async (tx) => {
          await tx.userProfile.create({
            data: { userId: userB.id, timezone: "Asia/Kolkata", country: "IN" },
          });
          const metricB = await tx.bodyMetric.create({
            data: { userId: userB.id, weightKg: 56, heightCm: 180, source: "MANUAL" },
          });
          metricBId = metricB.id;
          const targetB = await tx.nutritionTarget.create({
            data: {
              userId: userB.id,
              key: "KCAL",
              value: 2479,
              unit: "kcal",
              origin: "CALCULATED",
            },
          });
          targetBId = targetB.id;
          const defB = await tx.habitDefinition.create({
            data: {
              userId: userB.id,
              key: "protein",
              label: "Protein",
              kind: "DAILY",
              icon: "egg",
              sortOrder: 1,
            },
          });
          habitDefBId = defB.id;
          const logB = await tx.habitLog.create({
            data: {
              userId: userB.id,
              habitKey: "protein",
              logDate,
              quantity: 1,
              clientRequestId: `rls-log-${runId}`,
            },
          });
          habitLogBId = logB.id;
          const hydB = await tx.hydrationEntry.create({
            data: {
              userId: userB.id,
              amountMl: 250,
              logDate,
              clientRequestId: `rls-hyd-${runId}`,
            },
          });
          hydrationBId = hydB.id;
          const foodB = await tx.food.create({
            data: {
              ownerUserId: userB.id,
              name: `Bob Custom Food ${runId}`,
              category: "OTHER",
              dietType: "VEG",
              basis: "G",
              servings: {
                create: [{ label: "100 g", amountInBasis: 100, isDefault: true }],
              },
            },
          });
          customFoodBId = foodB.id;
          const mealB = await tx.meal.create({
            data: {
              userId: userB.id,
              mealType: "BREAKFAST",
              loggedAt: new Date(),
              logDate,
              clientRequestId: `rls-meal-${runId}`,
              items: {
                create: [
                  {
                    foodId: foodB.id,
                    quantity: 1,
                    unit: "100 g",
                    amountInBasis: 100,
                    nutrients: { kcal: 100 },
                    unknownKeys: [],
                  },
                ],
              },
            },
            include: { items: true },
          });
          mealBId = mealB.id;
          mealItemBId = mealB.items[0]!.id;
          const tplB = await tx.mealTemplate.create({
            data: {
              userId: userB.id,
              name: `Bob Template ${runId}`,
              mealType: "BREAKFAST",
              items: {
                create: [{ foodId: foodB.id, quantity: 1, unit: "100 g" }],
              },
            },
          });
          mealTemplateBId = tplB.id;
          const wB = await tx.weightEntry.create({
            data: {
              userId: userB.id,
              measuredAt: new Date(),
              logDate,
              weightKg: 65,
              clientRequestId: `rls-w-${runId}`,
            },
          });
          weightBId = wB.id;
          const bmB = await tx.bodyMeasurement.create({
            data: {
              userId: userB.id,
              measuredAt: new Date(),
              logDate,
              waistCm: 80,
              clientRequestId: `rls-bm-${runId}`,
            },
          });
          measurementBId = bmB.id;
          const slB = await tx.sleepEntry.create({
            data: {
              userId: userB.id,
              sleepStart: new Date(Date.now() - 7 * 3600000),
              wakeAt: new Date(),
              logDate,
              durationMinutes: 420,
              clientRequestId: `rls-sl-${runId}`,
            },
          });
          sleepBId = slB.id;
          const outB = await tx.outdoorEntry.create({
            data: {
              userId: userB.id,
              logDate,
              minutes: 20,
              timeOfDay: "MORNING",
              clientRequestId: `rls-out-${runId}`,
            },
          });
          outdoorBId = outB.id;
          const ciB = await tx.dailyCheckin.create({
            data: {
              userId: userB.id,
              logDate,
              energy: 4,
              appetite: 3,
              wellness: 4,
            },
          });
          checkinBId = ciB.id;
          const supB = await tx.supplement.create({
            data: {
              userId: userB.id,
              name: `Bob Supp ${runId}`,
              servingSize: "1 tablet",
              startDate: logDate,
              ingredients: {
                create: [{ name: "Vitamin C", amount: 500, unit: "mg" }],
              },
              schedules: {
                create: [
                  {
                    userId: userB.id,
                    doseQuantity: 1,
                    doseUnit: "tablet",
                    frequency: "DAILY",
                    scheduledTime: "08:00",
                    startDate: logDate,
                  },
                ],
              },
            },
            include: { ingredients: true, schedules: true },
          });
          supplementBId = supB.id;
          suppIngBId = supB.ingredients[0]!.id;
          suppSchedBId = supB.schedules[0]!.id;
          const suppIntakeB = await tx.supplementIntake.create({
            data: {
              userId: userB.id,
              supplementId: supB.id,
              scheduleId: suppSchedBId,
              quantity: 1,
              unit: "tablet",
              takenAt: new Date(),
              logDate,
              status: "TAKEN",
              clientRequestId: `rls-supin-${runId}`,
            },
          });
          suppIntakeBId = suppIntakeB.id;

          const exB = await tx.exercise.create({
            data: {
              ownerUserId: userB.id,
              name: `Bob Custom Ex ${runId}`,
              category: "STRENGTH",
              metricType: "REPS",
            },
          });
          customExBId = exB.id;

          const wkB = await tx.workoutSession.create({
            data: {
              userId: userB.id,
              category: "STRENGTH",
              logDate,
              startedAt: new Date(),
              clientRequestId: `rls-wk-${runId}`,
              exercises: {
                create: [
                  {
                    exerciseId: exB.id,
                    sortOrder: 0,
                    sets: {
                      create: [{ setNumber: 1, reps: 10, weightKg: 20 }],
                    },
                  },
                ],
              },
            },
            include: { exercises: { include: { sets: true } } },
          });
          workoutBId = wkB.id;
          workoutExBId = wkB.exercises[0]!.id;
          workoutSetBId = wkB.exercises[0]!.sets[0]!.id;

          const wkTplB = await tx.workoutTemplate.create({
            data: {
              userId: userB.id,
              name: `Bob Routine ${runId}`,
              category: "STRENGTH",
              exercises: {
                create: [{ exerciseId: exB.id, sortOrder: 0, defaultSets: 3, defaultReps: 10 }],
              },
            },
          });
          workoutTplBId = wkTplB.id;

          const prefB = await tx.notificationPreference.create({
            data: { userId: userB.id, pushEnabled: true, timezone: "Asia/Kolkata" },
          });
          notifPrefBId = prefB.id;
          const subB = await tx.pushSubscription.create({
            data: {
              userId: userB.id,
              endpoint: `https://push.example.com/bob-${runId}`,
              p256dh: "p256dh-bob",
              auth: "auth-bob",
            },
          });
          pushSubBId = subB.id;
          const remB = await tx.reminderSchedule.create({
            data: {
              userId: userB.id,
              type: "DAILY_LOG_REVIEW",
              title: "Bob Reminder",
              message: "Check in",
            },
          });
          reminderBId = remB.id;
          const delB = await tx.notificationDelivery.create({
            data: {
              userId: userB.id,
              reminderId: remB.id,
              logDate,
              scheduledTime: "20:45",
              status: "SENT",
            },
          });
          deliveryBId = delB.id;
          const revB = await tx.dailyReview.create({
            data: { userId: userB.id, logDate },
          });
          reviewBId = revB.id;
          const invB = await tx.inventoryItem.create({
            data: { userId: userB.id, name: `Bob Oats ${runId}`, category: "GRAIN", unit: "g" },
          });
          invItemBId = invB.id;
          const ledB = await tx.inventoryLedgerEntry.create({
            data: {
              userId: userB.id,
              inventoryItemId: invB.id,
              entryType: "PURCHASE",
              quantityDelta: 500,
              unit: "g",
              logDate,
              clientRequestId: `rls-led-${runId}`,
            },
          });
          invLedgerBId = ledB.id;
          const grocB = await tx.groceryListItem.create({
            data: {
              userId: userB.id,
              name: "Milk",
              category: "DAIRY",
              quantity: 1000,
              unit: "ml",
              clientRequestId: `rls-groc-${runId}`,
            },
          });
          groceryBId = grocB.id;
          const expB = await tx.expenseEntry.create({
            data: {
              userId: userB.id,
              logDate,
              amountInr: 100,
              category: "DAIRY",
              itemName: "Milk",
              clientRequestId: `rls-exp-${runId}`,
            },
          });
          expenseBId = expB.id;
          const aiB = await tx.aiUsageLog.create({
            data: {
              userId: userB.id,
              logDate,
              requestType: "TEXT_ESTIMATE",
              provider: "groq",
              model: "test-model",
              status: "SUCCESS",
            },
          });
          aiUsageBId = aiB.id;
          const actB = await tx.dailyActivitySummary.create({
            data: {
              userId: userB.id,
              logDate,
              steps: 7000,
              source: "WEARABLE",
              externalId: `rls-act-${runId}`,
            },
          });
          activityBId = actB.id;
          const batchB = await tx.wearableImportBatch.create({
            data: {
              userId: userB.id,
              provider: "HEALTH_CONNECT",
              recordsReceived: 1,
              recordsCreated: 1,
              recordsSkippedDuplicate: 0,
              recordsSkippedManualConflict: 0,
              summaryJson: {},
            },
          });
          batchBId = batchB.id;
          const favB = await tx.userFavoriteFood.create({
            data: { userId: userB.id, foodId: foodB.id },
          });
          favFoodBId = favB.id;
          const mmB = await tx.messMenu.create({
            data: {
              userId: userB.id,
              name: `Bob PG Menu ${runId}`,
              cycleWeeks: 1,
              cycleStartDate: logDate,
              slots: {
                create: [
                  {
                    userId: userB.id,
                    weekIndex: 0,
                    dayOfWeek: 0,
                    mealType: "BREAKFAST",
                    items: {
                      create: [
                        {
                          userId: userB.id,
                          foodId: foodB.id,
                          quantity: 1,
                          unitLabel: "100 g",
                          sortOrder: 0,
                        },
                      ],
                    },
                  },
                ],
              },
            },
            include: { slots: { include: { items: true } } },
          });
          messMenuBId = mmB.id;
          messSlotBId = mmB.slots[0]!.id;
          messSlotItemBId = mmB.slots[0]!.items[0]!.id;
          const stB = await tx.wearableSyncToken.create({
            data: {
              userId: userB.id,
              label: `Bob Watch ${runId}`,
              tokenHash: `sync-hash-b-${runId}`,
              tokenPrefix: "dnc_live_bob",
            },
          });
          syncTokenBId = stB.id;
          const recB = await tx.recipe.create({
            data: {
              userId: userB.id,
              name: `Bob Kettle Bowl ${runId}`,
              prepType: "KETTLE",
              servingsCount: 1,
              servingLabel: "1 bowl",
              ingredients: {
                create: [
                  {
                    userId: userB.id,
                    foodId: foodB.id,
                    quantity: 1,
                    unitLabel: "100 g",
                    sortOrder: 0,
                  },
                ],
              },
            },
            include: { ingredients: true },
          });
          recipeBId = recB.id;
          recipeIngBId = recB.ingredients[0]!.id;
          const lmB = await tx.lifeModePeriod.create({
            data: {
              userId: userB.id,
              mode: "EXAM_WEEK",
              startDate: logDate,
              pauseReminders: true,
              softenTargets: true,
              note: `Bob exams ${runId}`,
            },
          });
          lifeModeBId = lmB.id;
          const scB = await tx.habitSkipContext.create({
            data: {
              userId: userB.id,
              habitKey: "protein",
              logDate,
              reasonTag: "BUSY_EXAMS",
              note: "Late lab",
            },
          });
          skipCtxBId = scB.id;
          const wrB = await tx.weeklyReflection.create({
            data: {
              userId: userB.id,
              weekStartDate: logDate,
              highlight: "Bob highlight",
            },
          });
          reflectionBId = wrB.id;
          return tx.session.create({
            data: {
              userId: userB.id,
              tokenHash: `token-b-${runId}`,
              expiresAt: sessionBExpiresAt,
            },
          });
        },
        prisma
      );

      // Act as User A through the RLS-scoped helper with no app-level userId check.
      await withUserDb(
        userA.id,
        async (tx) => {
          const readProfileB = await tx.userProfile.findUnique({
            where: { userId: userB.id },
          });
          expect(readProfileB).toBeNull();

          const listProfileB = await tx.userProfile.findMany({
            where: { userId: userB.id },
          });
          expect(listProfileB).toEqual([]);

          const readSessionB = await tx.session.findUnique({
            where: { id: sessionB.id },
          });
          expect(readSessionB).toBeNull();

          const listSessionB = await tx.session.findMany({
            where: { userId: userB.id },
          });
          expect(listSessionB).toEqual([]);

          expect(await tx.bodyMetric.findUnique({ where: { id: metricBId } })).toBeNull();
          expect(await tx.nutritionTarget.findUnique({ where: { id: targetBId } })).toBeNull();
          expect(await tx.habitDefinition.findUnique({ where: { id: habitDefBId } })).toBeNull();
          expect(await tx.habitLog.findUnique({ where: { id: habitLogBId } })).toBeNull();
          expect(await tx.hydrationEntry.findUnique({ where: { id: hydrationBId } })).toBeNull();
          expect(await tx.food.findUnique({ where: { id: customFoodBId } })).toBeNull();
          expect(await tx.meal.findUnique({ where: { id: mealBId } })).toBeNull();
          expect(await tx.mealItem.findUnique({ where: { id: mealItemBId } })).toBeNull();
          expect(await tx.mealTemplate.findUnique({ where: { id: mealTemplateBId } })).toBeNull();
          expect(await tx.weightEntry.findUnique({ where: { id: weightBId } })).toBeNull();
          expect(await tx.bodyMeasurement.findUnique({ where: { id: measurementBId } })).toBeNull();
          expect(await tx.sleepEntry.findUnique({ where: { id: sleepBId } })).toBeNull();
          expect(await tx.outdoorEntry.findUnique({ where: { id: outdoorBId } })).toBeNull();
          expect(await tx.dailyCheckin.findUnique({ where: { id: checkinBId } })).toBeNull();
          expect(await tx.supplement.findUnique({ where: { id: supplementBId } })).toBeNull();
          expect(await tx.supplementIngredient.findUnique({ where: { id: suppIngBId } })).toBeNull();
          expect(await tx.supplementSchedule.findUnique({ where: { id: suppSchedBId } })).toBeNull();
          expect(await tx.supplementIntake.findUnique({ where: { id: suppIntakeBId } })).toBeNull();
          expect(await tx.exercise.findUnique({ where: { id: customExBId } })).toBeNull();
          expect(await tx.workoutSession.findUnique({ where: { id: workoutBId } })).toBeNull();
          expect(await tx.workoutExercise.findUnique({ where: { id: workoutExBId } })).toBeNull();
          expect(await tx.workoutSet.findUnique({ where: { id: workoutSetBId } })).toBeNull();
          expect(await tx.workoutTemplate.findUnique({ where: { id: workoutTplBId } })).toBeNull();
          expect(await tx.notificationPreference.findUnique({ where: { id: notifPrefBId } })).toBeNull();
          expect(await tx.pushSubscription.findUnique({ where: { id: pushSubBId } })).toBeNull();
          expect(await tx.reminderSchedule.findUnique({ where: { id: reminderBId } })).toBeNull();
          expect(await tx.notificationDelivery.findUnique({ where: { id: deliveryBId } })).toBeNull();
          expect(await tx.dailyReview.findUnique({ where: { id: reviewBId } })).toBeNull();
          expect(await tx.inventoryItem.findUnique({ where: { id: invItemBId } })).toBeNull();
          expect(await tx.inventoryLedgerEntry.findUnique({ where: { id: invLedgerBId } })).toBeNull();
          expect(await tx.groceryListItem.findUnique({ where: { id: groceryBId } })).toBeNull();
          expect(await tx.expenseEntry.findUnique({ where: { id: expenseBId } })).toBeNull();
          expect(await tx.aiUsageLog.findUnique({ where: { id: aiUsageBId } })).toBeNull();
          expect(await tx.dailyActivitySummary.findUnique({ where: { id: activityBId } })).toBeNull();
          expect(await tx.wearableImportBatch.findUnique({ where: { id: batchBId } })).toBeNull();
          expect(await tx.userFavoriteFood.findUnique({ where: { id: favFoodBId } })).toBeNull();
          expect(await tx.messMenu.findUnique({ where: { id: messMenuBId } })).toBeNull();
          expect(await tx.messMenuSlot.findUnique({ where: { id: messSlotBId } })).toBeNull();
          expect(
            await tx.messMenuSlotItem.findUnique({ where: { id: messSlotItemBId } })
          ).toBeNull();
          expect(
            await tx.wearableSyncToken.findUnique({ where: { id: syncTokenBId } })
          ).toBeNull();
          expect(await tx.recipe.findUnique({ where: { id: recipeBId } })).toBeNull();
          expect(
            await tx.recipeIngredient.findUnique({ where: { id: recipeIngBId } })
          ).toBeNull();
          expect(await tx.lifeModePeriod.findUnique({ where: { id: lifeModeBId } })).toBeNull();
          expect(await tx.habitSkipContext.findUnique({ where: { id: skipCtxBId } })).toBeNull();
          expect(await tx.weeklyReflection.findUnique({ where: { id: reflectionBId } })).toBeNull();

          const updateProfileB = await tx.userProfile.updateMany({
            where: { userId: userB.id },
            data: { country: "US" },
          });
          expect(updateProfileB.count).toBe(0);

          const updateSessionB = await tx.session.updateMany({
            where: { id: sessionB.id },
            data: { expiresAt: new Date(0) },
          });
          expect(updateSessionB.count).toBe(0);

          const updateTargetB = await tx.nutritionTarget.updateMany({
            where: { id: targetBId },
            data: { value: 9999 },
          });
          expect(updateTargetB.count).toBe(0);

          const deleteProfileB = await tx.userProfile.deleteMany({
            where: { userId: userB.id },
          });
          expect(deleteProfileB.count).toBe(0);

          const deleteSessionB = await tx.session.deleteMany({
            where: { id: sessionB.id },
          });
          expect(deleteSessionB.count).toBe(0);

          const deleteMetricB = await tx.bodyMetric.deleteMany({
            where: { id: metricBId },
          });
          expect(deleteMetricB.count).toBe(0);

          const deleteTargetB = await tx.nutritionTarget.deleteMany({
            where: { id: targetBId },
          });
          expect(deleteTargetB.count).toBe(0);

          expect(
            (await tx.habitDefinition.deleteMany({ where: { id: habitDefBId } })).count
          ).toBe(0);
          expect((await tx.habitLog.deleteMany({ where: { id: habitLogBId } })).count).toBe(0);
          expect(
            (await tx.hydrationEntry.deleteMany({ where: { id: hydrationBId } })).count
          ).toBe(0);
          expect((await tx.meal.deleteMany({ where: { id: mealBId } })).count).toBe(0);
          expect((await tx.mealTemplate.deleteMany({ where: { id: mealTemplateBId } })).count).toBe(0);
          expect(
            (await tx.userFavoriteFood.deleteMany({ where: { id: favFoodBId } })).count
          ).toBe(0);
          expect((await tx.messMenu.deleteMany({ where: { id: messMenuBId } })).count).toBe(0);
          expect((await tx.messMenuSlot.deleteMany({ where: { id: messSlotBId } })).count).toBe(0);
          expect(
            (await tx.messMenuSlotItem.deleteMany({ where: { id: messSlotItemBId } })).count
          ).toBe(0);
          expect(
            (await tx.wearableSyncToken.deleteMany({ where: { id: syncTokenBId } })).count
          ).toBe(0);
          expect((await tx.recipe.deleteMany({ where: { id: recipeBId } })).count).toBe(0);
          expect(
            (await tx.recipeIngredient.deleteMany({ where: { id: recipeIngBId } })).count
          ).toBe(0);
          expect(
            (await tx.lifeModePeriod.deleteMany({ where: { id: lifeModeBId } })).count
          ).toBe(0);
          expect(
            (await tx.habitSkipContext.deleteMany({ where: { id: skipCtxBId } })).count
          ).toBe(0);
          expect(
            (await tx.weeklyReflection.deleteMany({ where: { id: reflectionBId } })).count
          ).toBe(0);
        },
        prisma
      );

      // Verify User B's rows remain intact when queried in User B's RLS context.
      await withUserDb(
        userB.id,
        async (tx) => {
          const profileB = await tx.userProfile.findUnique({
            where: { userId: userB.id },
          });
          expect(profileB?.country).toBe("IN");

          const intactSessionB = await tx.session.findUnique({
            where: { id: sessionB.id },
          });
          expect(intactSessionB?.expiresAt.getTime()).toBe(sessionBExpiresAt.getTime());

          const intactTargetB = await tx.nutritionTarget.findUnique({
            where: { id: targetBId },
          });
          expect(intactTargetB?.value).toBe(2479);
        },
        prisma
      );
    } finally {
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({
          where: { id: { in: createdUserIds } },
        });
      }
      await prisma.$disconnect();
    }
  });
});
