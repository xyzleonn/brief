import { redirect } from "next/navigation";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { monitoringTopics, userPreferences } from "@/db/schema";
import { getSessionUser, type AuthUser } from "@/lib/auth/session";
import { getNextBriefingSchedule } from "@/lib/timezone";

export async function requireShellContext(): Promise<{
  user: AuthUser;
  activeMonitoringCount: number;
  nextBriefingLabel: string;
  nextBriefingCountdown: string;
}> {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  const [{ value: activeMonitoringCount }] = await db
    .select({ value: count() })
    .from(monitoringTopics)
    .where(
      and(
        eq(monitoringTopics.userId, user.id),
        eq(monitoringTopics.status, "active"),
      ),
    );

  const [prefs] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, user.id))
    .limit(1);

  const next = getNextBriefingSchedule(
    new Date(),
    prefs?.morningTime || "08:00",
    prefs?.eveningTime || "20:00",
  );

  return {
    user,
    activeMonitoringCount,
    nextBriefingLabel: next.label,
    nextBriefingCountdown: next.countdownText,
  };
}
