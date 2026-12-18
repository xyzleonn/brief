import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { briefings, generatedArticles } from "@/db/schema";
import { AppShell } from "@/components/app-shell";
import { ArchivClient, type ArchiveBriefingItem } from "@/components/archiv-client";
import { requireShellContext } from "@/lib/queries/shell";

export const dynamic = "force-dynamic";

export default async function ArchivPage() {
  const shell = await requireShellContext();

  const briefingRows = await db
    .select()
    .from(briefings)
    .where(eq(briefings.userId, shell.effectiveUserId))
    .orderBy(desc(briefings.briefingDate), desc(briefings.publishedAt))
    .limit(40);

  const ids = briefingRows.map((b) => b.id);
  const articleRows =
    ids.length > 0
      ? await db
          .select({
            id: generatedArticles.id,
            briefingId: generatedArticles.briefingId,
            slug: generatedArticles.slug,
            headline: generatedArticles.headline,
            categoryName: generatedArticles.categoryName,
            summary: generatedArticles.summary,
          })
          .from(generatedArticles)
          .where(inArray(generatedArticles.briefingId, ids))
          .orderBy(desc(generatedArticles.significanceScore))
      : [];

  const items: ArchiveBriefingItem[] = briefingRows.map((b) => ({
    id: b.id,
    briefingDate: b.briefingDate,
    edition: b.edition as "morning" | "evening",
    title: b.title,
    introSummary: b.introSummary,
    totalReadingMinutes: b.totalReadingMinutes,
    isDemo: b.isDemo,
    articles: articleRows
      .filter((a) => a.briefingId === b.id)
      .map((a) => ({
        id: a.id,
        slug: a.slug,
        headline: a.headline,
        categoryName: a.categoryName,
        summary: a.summary,
      })),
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
      <ArchivClient briefings={items} />
    </AppShell>
  );
}
