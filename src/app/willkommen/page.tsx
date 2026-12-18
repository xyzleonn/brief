import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { interests } from "@/db/schema";
import { DEFAULT_CATEGORIES } from "@/db/seed";
import { AppShell } from "@/components/app-shell";
import { TopicPickerClient } from "@/components/topic-picker-client";
import { getShellContext } from "@/lib/queries/shell";

export const dynamic = "force-dynamic";

export default async function WillkommenPage() {
  const shell = await getShellContext();

  // Guests never inherit owner categories or language preferences.
  const initialCategories = shell.isGuest
    ? DEFAULT_CATEGORIES.map((c) => ({
        slug: c.slug,
        name: c.name,
        description: c.description,
        enabled: true,
        priority: c.priority,
      }))
    : (
        await db
          .select()
          .from(interests)
          .where(eq(interests.userId, shell.effectiveUserId))
          .orderBy(asc(interests.sortOrder))
      ).map((i) => ({
        slug: i.slug,
        name: i.name,
        description: i.description || "Ausgewählte Nachrichten-Kategorie",
        enabled: i.enabled,
        priority: i.priority,
      }));

  const initialLanguage = shell.isGuest
    ? "all"
    : ((shell.prefs?.preferredLanguage as "all" | "de" | "en") || "all");

  return (
    <AppShell
      isGuest={shell.isGuest}
      userName={shell.user?.name}
      activeMonitoringCount={shell.activeMonitoringCount}
      unreadNotificationCount={shell.unreadNotificationCount}
      nextBriefingLabel={shell.nextBriefingLabel}
      nextBriefingCountdown={shell.nextBriefingCountdown}
    >
      <TopicPickerClient
        initialCategories={initialCategories}
        initialLanguage={initialLanguage}
        isGuest={shell.isGuest}
      />
    </AppShell>
  );
}
