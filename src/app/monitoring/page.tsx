import { and, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { monitoringEvents, monitoringTopics } from "@/db/schema";
import { AppShell } from "@/components/app-shell";
import {
  MonitoringClient,
  type MonitoringTopicCard,
} from "@/components/monitoring-client";
import { requireShellContext } from "@/lib/queries/shell";
import { formatGermanShortDateTime } from "@/lib/timezone";

export const dynamic = "force-dynamic";

export default async function MonitoringPage() {
  const shell = await requireShellContext();

  // Guests may only see public default topics, never private owner topics.
  const topicsRows = await db
    .select()
    .from(monitoringTopics)
    .where(
      shell.isGuest
        ? and(
            eq(monitoringTopics.userId, shell.effectiveUserId),
            eq(monitoringTopics.isDefault, true),
          )
        : eq(monitoringTopics.userId, shell.effectiveUserId),
    )
    .orderBy(desc(monitoringTopics.isDefault), desc(monitoringTopics.updatedAt));

  const topicIds = topicsRows.map((t) => t.id);
  const countRows =
    topicIds.length > 0
      ? await db
          .select({
            topicId: monitoringEvents.topicId,
            value: count(),
          })
          .from(monitoringEvents)
          .where(inArray(monitoringEvents.topicId, topicIds))
          .groupBy(monitoringEvents.topicId)
      : [];
  const countMap = new Map(countRows.map((r) => [r.topicId, Number(r.value)]));

  const topics: MonitoringTopicCard[] = topicsRows.map((t) => ({
    id: t.id,
    title: t.title,
    instructions: t.instructions,
    status: t.status as "active" | "paused" | "archived",
    isDefault: t.isDefault,
    lastChangedLabel: t.lastChangedAt
      ? formatGermanShortDateTime(t.lastChangedAt)
      : "—",
    lastCheckedLabel: t.lastCheckedAt
      ? formatGermanShortDateTime(t.lastCheckedAt)
      : "Ausstehend",
    eventCount: countMap.get(t.id) ?? 0,
  }));

  return (
    <AppShell
      isGuest={shell.isGuest}
      userName={shell.user?.name}
      activeMonitoringCount={shell.activeMonitoringCount}
      unreadNotificationCount={shell.unreadNotificationCount}
      nextBriefingLabel={shell.nextBriefingLabel}
      nextBriefingCountdown={shell.nextBriefingCountdown}
    >
      <MonitoringClient topics={topics} isGuest={shell.isGuest} />
    </AppShell>
  );
}
