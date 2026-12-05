/**
 * Swappable reminder scheduler abstraction.
 * Decouples the reminder dispatch engine from the trigger mechanism
 * (VercelCronTrigger, ManualDevelopmentTrigger, FutureSelfHostedTrigger).
 */

import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { withUserDb } from "../db.js";
import { DEFAULT_TIMEZONE, getLocalDateString, parseDateStringToUtcDate } from "../domain/habits.js";
import { resolveActiveLifeMode } from "../domain/lifeModes.js";
import {
  DEFAULT_DAILY_REVIEW_REMINDER,
  evaluateReminderEligibility,
  getLocalTimeHHMM,
} from "../domain/reminders.js";
import type { WebPushProvider } from "./push.js";

export interface DispatchSummary {
  trigger: string;
  usersProcessed: number;
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  deactivatedSubscriptions: number;
}

export interface ReminderScheduler {
  readonly triggerName: string;
  dispatchAll(now?: Date): Promise<DispatchSummary>;
}

/**
 * Ensures a user has default NotificationPreference and DAILY_LOG_REVIEW ReminderSchedule.
 */
export async function ensureDefaultNotificationSetup(
  db: PrismaClient,
  userId: string
) {
  return withUserDb(
    userId,
    async (tx) => {
      const profile = await tx.userProfile.findUnique({
        where: { userId },
        select: { timezone: true },
      });
      const tz = profile?.timezone || DEFAULT_TIMEZONE;

      let pref = await tx.notificationPreference.findUnique({ where: { userId } });
      if (!pref) {
        if (typeof tx.notificationPreference.upsert === "function") {
          pref = await tx.notificationPreference.upsert({
            where: { userId },
            update: {},
            create: {
              userId,
              pushEnabled: false,
              dailyReviewEnabled: true,
              dailyReviewTime: DEFAULT_DAILY_REVIEW_REMINDER.scheduledTime,
              timezone: tz,
            },
          });
        } else {
          pref = await tx.notificationPreference.create({
            data: {
              userId,
              pushEnabled: false,
              dailyReviewEnabled: true,
              dailyReviewTime: DEFAULT_DAILY_REVIEW_REMINDER.scheduledTime,
              timezone: tz,
            },
          });
        }
      }

      const existingReminders = await tx.reminderSchedule.findMany({
        where: { userId, deletedAt: null },
        orderBy: { createdAt: "asc" },
      });

      if (!existingReminders.some((r) => r.type === "DAILY_LOG_REVIEW")) {
        const created = await tx.reminderSchedule.create({
          data: {
            userId,
            type: DEFAULT_DAILY_REVIEW_REMINDER.type,
            title: DEFAULT_DAILY_REVIEW_REMINDER.title,
            message: DEFAULT_DAILY_REVIEW_REMINDER.message,
            targetRoute: DEFAULT_DAILY_REVIEW_REMINDER.targetRoute,
            scheduledTime: pref.dailyReviewTime || DEFAULT_DAILY_REVIEW_REMINDER.scheduledTime,
            frequency: DEFAULT_DAILY_REVIEW_REMINDER.frequency,
            weekdays: DEFAULT_DAILY_REVIEW_REMINDER.weekdays,
            timezone: pref.timezone || tz,
            enabled: pref.dailyReviewEnabled,
            isCustom: false,
          },
        });
        existingReminders.unshift(created);
      }

      return { preference: pref, reminders: existingReminders };
    },
    db
  );
}

/**
 * Dispatches due reminders across all users using user-scoped RLS transactions.
 * Prevents duplicate delivery per (userId, reminderId, logDate).
 */
export function createReminderScheduler(deps: {
  db: PrismaClient;
  pushProvider: WebPushProvider;
  triggerName: string;
}): ReminderScheduler {
  const { db, pushProvider, triggerName } = deps;

  return {
    triggerName,
    async dispatchAll(now: Date = new Date()): Promise<DispatchSummary> {
      const users = await db.user.findMany({ select: { id: true } });

      let sentCount = 0;
      let skippedCount = 0;
      let failedCount = 0;
      let deactivatedSubscriptions = 0;

      for (const u of users) {
        await withUserDb(
          u.id,
          async (tx) => {
            const pref = await tx.notificationPreference.findUnique({
              where: { userId: u.id },
            });
            if (!pref || !pref.pushEnabled) {
              return;
            }

            const tz = pref.timezone || DEFAULT_TIMEZONE;
            const localDateStr = getLocalDateString(now, tz);
            const localTimeHHMM = getLocalTimeHHMM(now, tz);
            const logDateObj = parseDateStringToUtcDate(localDateStr);

            const [reminders, subscriptions, dailyReview, existingDeliveries, lifeModes, weekdaySchedules] =
              await Promise.all([
                tx.reminderSchedule.findMany({
                  where: { userId: u.id, deletedAt: null, enabled: true },
                }),
                tx.pushSubscription.findMany({
                  where: { userId: u.id, isActive: true },
                }),
                tx.dailyReview.findUnique({
                  where: { userId_logDate: { userId: u.id, logDate: logDateObj } },
                }),
                tx.notificationDelivery.findMany({
                  where: { userId: u.id, logDate: logDateObj },
                }),
                typeof tx.lifeModePeriod?.findMany === "function"
                  ? tx.lifeModePeriod.findMany({
                      where: { userId: u.id, deletedAt: null },
                      orderBy: { createdAt: "desc" },
                      take: 5,
                    })
                  : Promise.resolve([]),
                typeof tx.weekdaySchedule?.findMany === "function"
                  ? tx.weekdaySchedule.findMany({
                      where: { userId: u.id },
                    })
                  : Promise.resolve([]),
              ]);

            // Convert JS getUTCDay (0=Sun..6=Sat) to Mon=0..Sun=6
            const jsDow = logDateObj.getUTCDay();
            const mondayBasedDow = jsDow === 0 ? 6 : jsDow - 1;
            const todayWeekdaySchedule = weekdaySchedules.find((s) => s.dayOfWeek === mondayBasedDow);
            const effectiveQuietStart = todayWeekdaySchedule?.quietStart ?? pref.quietHoursStart;
            const effectiveQuietEnd = todayWeekdaySchedule?.quietEnd ?? pref.quietHoursEnd;

            const activeMode = resolveActiveLifeMode(
              lifeModes.map((m) => ({
                id: m.id,
                mode: m.mode,
                startDate: m.startDate.toISOString().slice(0, 10),
                endDate: m.endDate ? m.endDate.toISOString().slice(0, 10) : null,
                pauseReminders: m.pauseReminders,
                softenTargets: m.softenTargets,
                note: m.note,
                deletedAt: m.deletedAt,
                createdAt: m.createdAt,
              })),
              localDateStr
            );
            if (activeMode?.pauseReminders) {
              return;
            }

            for (const reminder of reminders) {
              const reminderDeliveries = existingDeliveries.filter(
                (d) => d.reminderId === reminder.id
              );
              const hasTerminalDelivery = reminderDeliveries.some(
                (d) =>
                  d.status === "SENT" ||
                  d.status === "SKIPPED_REVIEWED" ||
                  d.status === "FAILED_PERMANENT"
              );
              const retryAttempts = reminderDeliveries.filter(
                (d) => d.status === "FAILED_RETRYABLE"
              ).length;
              if (hasTerminalDelivery || retryAttempts >= 3) {
                continue;
              }

              const eligibility = evaluateReminderEligibility({
                reminder: {
                  type: reminder.type,
                  enabled: reminder.enabled,
                  frequency: reminder.frequency,
                  weekdays: reminder.weekdays,
                  scheduledTime: reminder.scheduledTime,
                },
                preference: {
                  pushEnabled: pref.pushEnabled,
                  dailyReviewEnabled: pref.dailyReviewEnabled,
                  quietHoursStart: effectiveQuietStart,
                  quietHoursEnd: effectiveQuietEnd,
                },
                dailyReviewCompleted: Boolean(dailyReview),
                alreadyDispatchedToday: false,
                activeSubscriptionsCount: subscriptions.length,
                localDateStr,
                localTimeHHMM,
              });

              if (!eligibility.eligible) {
                if (
                  eligibility.skipStatus === "SKIPPED_REVIEWED" ||
                  eligibility.skipStatus === "SKIPPED_QUIET_HOURS" ||
                  eligibility.skipStatus === "SKIPPED_NO_SUBSCRIPTION"
                ) {
                  const alreadyLoggedSameSkip = reminderDeliveries.some(
                    (d) => d.status === eligibility.skipStatus
                  );
                  if (!alreadyLoggedSameSkip) {
                    await tx.notificationDelivery.create({
                      data: {
                        userId: u.id,
                        reminderId: reminder.id,
                        subscriptionId: null,
                        logDate: logDateObj,
                        scheduledTime: reminder.scheduledTime,
                        status: eligibility.skipStatus,
                      },
                    });
                    skippedCount += 1;
                  }
                }
                continue;
              }

              // Dispatch to each active device subscription
              for (const sub of subscriptions) {
                const outcome = await pushProvider.send(
                  {
                    id: sub.id,
                    endpoint: sub.endpoint,
                    p256dh: sub.p256dh,
                    auth: sub.auth,
                  },
                  {
                    notificationId: crypto.randomUUID(),
                    reminderId: reminder.id,
                    type: reminder.type,
                    title: reminder.title,
                    body: reminder.message,
                    logDate: localDateStr,
                    targetRoute: reminder.targetRoute,
                  }
                );

                if (outcome.ok) {
                  sentCount += 1;
                  await tx.pushSubscription.update({
                    where: { id: sub.id },
                    data: { lastSuccessAt: new Date() },
                  });
                  await tx.notificationDelivery.create({
                    data: {
                      userId: u.id,
                      reminderId: reminder.id,
                      subscriptionId: sub.id,
                      logDate: logDateObj,
                      scheduledTime: reminder.scheduledTime,
                      status: "SENT",
                    },
                  });
                } else {
                  failedCount += 1;
                  if (outcome.permanent) {
                    deactivatedSubscriptions += 1;
                    await tx.pushSubscription.update({
                      where: { id: sub.id },
                      data: { isActive: false },
                    });
                  }
                  await tx.notificationDelivery.create({
                    data: {
                      userId: u.id,
                      reminderId: reminder.id,
                      subscriptionId: sub.id,
                      logDate: logDateObj,
                      scheduledTime: reminder.scheduledTime,
                      status: outcome.permanent
                        ? "FAILED_PERMANENT"
                        : "FAILED_RETRYABLE",
                      errorCode: outcome.errorCode,
                    },
                  });
                }
              }
            }
          },
          db
        );
      }

      return {
        trigger: triggerName,
        usersProcessed: users.length,
        sentCount,
        skippedCount,
        failedCount,
        deactivatedSubscriptions,
      };
    },
  };
}
