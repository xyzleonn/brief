import { count, desc, eq } from "drizzle-orm";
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

  const topicsRows = await db
    .select()
    .from(monitoringTopics)
    .where(eq(monitoringTopics.userId, shell.effectiveUserId))
    .orderBy(desc(monitoringTopics.isDefault), desc(monitoringTopics.updatedAt));

  const topics: MonitoringTopicCard[] = [];
  for (const t of topicsRows) {
    const [{ value: eventCount }] = await db
      .select({ value: count() })
      .from(monitoringEvents)
      .where(eq(monitoringEvents.topicId, t.id));

    topics.push({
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
      eventCount,
    });
  }

  return (
    <AppShell
      isGuest={shell.isGuest}
      userName={shell.user?.name}
      activeMonitoringCount={shell.activeMonitoringCount}
      nextBriefingLabel={shell.nextBriefingLabel}
      nextBriefingCountdown={shell.nextBriefingCountdown}
    >
      <MonitoringClient topics={topics} />
    </AppShell>
  );
}
