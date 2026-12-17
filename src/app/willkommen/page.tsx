import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { interests, userPreferences } from "@/db/schema";
import { AppShell } from "@/components/app-shell";
import { TopicPickerClient } from "@/components/topic-picker-client";
import { getShellContext } from "@/lib/queries/shell";

export const dynamic = "force-dynamic";

export default async function WillkommenPage() {
  const shell = await getShellContext();

  const userInterests = await db
    .select()
    .from(interests)
    .where(eq(interests.userId, shell.effectiveUserId))
    .orderBy(asc(interests.sortOrder));

  const [prefs] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, shell.effectiveUserId))
    .limit(1);

  return (
    <AppShell
      isGuest={shell.isGuest}
      userName={shell.user?.name}
      activeMonitoringCount={shell.activeMonitoringCount}
      nextBriefingLabel={shell.nextBriefingLabel}
      nextBriefingCountdown={shell.nextBriefingCountdown}
    >
      <TopicPickerClient
        initialCategories={userInterests.map((i) => ({
          slug: i.slug,
          name: i.name,
          description: i.description || "Ausgewählte Nachrichten-Kategorie",
          enabled: i.enabled,
          priority: i.priority,
        }))}
        initialLanguage={
          (prefs?.preferredLanguage as "all" | "de" | "en") || "all"
        }
        isGuest={shell.isGuest}
      />
    </AppShell>
  );
}
