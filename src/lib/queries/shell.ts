import { and, count, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  monitoringTopics,
  notifications,
  userPreferences,
} from "@/db/schema";
import {
  getSessionUser,
  getVisitorFallbackUserId,
  type AuthUser,
} from "@/lib/auth/session";
import { getNextBriefingSchedule } from "@/lib/timezone";

type UserPreference = typeof userPreferences.$inferSelect;

export interface ShellContext {
  user: AuthUser | null;
  effectiveUserId: number;
  isGuest: boolean;
  prefs: UserPreference | null;
  activeMonitoringCount: number;
  unreadNotificationCount: number;
  nextBriefingLabel: string;
  nextBriefingCountdown: string;
}

/**
 * Loads the shell context WITHOUT forcing login!
 * Visitors without a session cookie get `isGuest: true` and read from the shared public feed.
 */
export async function getShellContext(): Promise<ShellContext> {
  const user = await getSessionUser();
  const effectiveUserId = user?.id ?? (await getVisitorFallbackUserId());
  const isGuest = !user;

  const [monitoringResult, prefsResult, unreadResult] = await Promise.all([
    db
      .select({ value: count() })
      .from(monitoringTopics)
      .where(
        isGuest
          ? and(
              eq(monitoringTopics.userId, effectiveUserId),
              eq(monitoringTopics.status, "active"),
              eq(monitoringTopics.isDefault, true),
            )
          : and(
              eq(monitoringTopics.userId, effectiveUserId),
              eq(monitoringTopics.status, "active"),
            ),
      ),
    isGuest
      ? Promise.resolve<UserPreference[]>([])
      : db
          .select()
          .from(userPreferences)
          .where(eq(userPreferences.userId, effectiveUserId))
          .limit(1),
    isGuest
      ? Promise.resolve([{ value: 0 }])
      : db
          .select({ value: count() })
          .from(notifications)
          .where(
            and(
              eq(notifications.userId, effectiveUserId),
              isNull(notifications.readAt),
            ),
          ),
  ]);

  const activeMonitoringCount = Number(monitoringResult[0]?.value ?? 0);
  const prefs = prefsResult[0] ?? null;
  const unreadNotificationCount = Number(unreadResult[0]?.value ?? 0);

  const next = getNextBriefingSchedule(
    new Date(),
    prefs?.morningTime || "08:00",
    prefs?.eveningTime || "20:00",
  );

  return {
    user,
    effectiveUserId,
    isGuest,
    prefs,
    activeMonitoringCount,
    unreadNotificationCount,
    nextBriefingLabel: next.label,
    nextBriefingCountdown: next.countdownText,
  };
}

export const requireShellContext = getShellContext;
