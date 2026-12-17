import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { monitoringTopics, userPreferences } from "@/db/schema";
import {
  getSessionUser,
  getVisitorFallbackUserId,
  type AuthUser,
} from "@/lib/auth/session";
import { getNextBriefingSchedule } from "@/lib/timezone";

export interface ShellContext {
  user: AuthUser | null;
  effectiveUserId: number;
  isGuest: boolean;
  activeMonitoringCount: number;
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

  const [{ value: activeMonitoringCount }] = await db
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
    );

  const [prefs] = isGuest
    ? [undefined]
    : await db
        .select()
        .from(userPreferences)
        .where(eq(userPreferences.userId, effectiveUserId))
        .limit(1);

  const next = getNextBriefingSchedule(
    new Date(),
    prefs?.morningTime || "08:00",
    prefs?.eveningTime || "20:00",
  );

  return {
    user,
    effectiveUserId,
    isGuest,
    activeMonitoringCount,
    nextBriefingLabel: next.label,
    nextBriefingCountdown: next.countdownText,
  };
}

export const requireShellContext = getShellContext;
