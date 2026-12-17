import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  briefings,
  generatedArticles,
  interests,
  monitoringEvents,
  monitoringTopics,
  readingHistory,
  sourceCitations,
  userPreferences,
} from "@/db/schema";
import { AppShell } from "@/components/app-shell";
import { HeuteFeed, type BriefingArticleCard } from "@/components/heute-feed";
import { requireShellContext } from "@/lib/queries/shell";
import {
  formatGermanFullDate,
  formatGermanShortDateTime,
  formatGermanTime,
  getBerlinDateKey,
  getBerlinParts,
} from "@/lib/timezone";

export const dynamic = "force-dynamic";

export default async function HeutePage() {
  const shell = await requireShellContext();
  const user = shell.user;

  const [prefs] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, user.id))
    .limit(1);

  const userInterests = await db
    .select()
    .from(interests)
    .where(and(eq(interests.userId, user.id), eq(interests.enabled, true)))
    .orderBy(asc(interests.sortOrder));

  const todayKey = getBerlinDateKey();
  const todayBriefings = await db
    .select()
    .from(briefings)
    .where(
      and(
        eq(briefings.userId, user.id),
        eq(briefings.briefingDate, todayKey),
      ),
    );

  // Fallback to latest briefing if today has none yet
  const latestBriefings =
    todayBriefings.length > 0
      ? todayBriefings
      : await db
          .select()
          .from(briefings)
          .where(eq(briefings.userId, user.id))
          .orderBy(desc(briefings.publishedAt))
          .limit(2);

  const morningRow =
    latestBriefings.find((b) => b.edition === "morning") ?? null;
  const eveningRow =
    latestBriefings.find((b) => b.edition === "evening") ?? null;

  const briefingIds = [morningRow?.id, eveningRow?.id].filter(
    (id): id is number => Boolean(id),
  );

  const articlesRows =
    briefingIds.length > 0
      ? await db
          .select()
          .from(generatedArticles)
          .where(inArray(generatedArticles.briefingId, briefingIds))
          .orderBy(desc(generatedArticles.significanceScore))
      : [];

  const articleIds = articlesRows.map((a) => a.id);
  const citationRows =
    articleIds.length > 0
      ? await db
          .select({ articleId: sourceCitations.articleId })
          .from(sourceCitations)
          .where(inArray(sourceCitations.articleId, articleIds))
      : [];

  const citationCounts = new Map<number, number>();
  for (const c of citationRows) {
    citationCounts.set(c.articleId, (citationCounts.get(c.articleId) ?? 0) + 1);
  }

  const readRows =
    articleIds.length > 0
      ? await db
          .select({ articleId: readingHistory.articleId })
          .from(readingHistory)
          .where(
            and(
              eq(readingHistory.userId, user.id),
              inArray(readingHistory.articleId, articleIds),
            ),
          )
      : [];
  const readSet = new Set(readRows.map((r) => r.articleId));

  const toCard = (a: (typeof articlesRows)[number]): BriefingArticleCard => ({
    id: a.id,
    slug: a.slug,
    headline: a.headline,
    categorySlug: a.categorySlug,
    categoryName: a.categoryName,
    summary: a.summary,
    readingTimeMinutes: a.readingTimeMinutes,
    isUpdate: a.isUpdate,
    isDemo: a.isDemo,
    publishedAtLabel: `${formatGermanTime(a.publishedAt)} Uhr`,
    sourceCount: citationCounts.get(a.id) ?? 1,
    isRead: readSet.has(a.id),
  });

  const morningBriefing = morningRow
    ? {
        id: morningRow.id,
        isDemo: morningRow.isDemo,
        introSummary: morningRow.introSummary,
        articles: articlesRows
          .filter((a) => a.briefingId === morningRow.id)
          .map(toCard),
      }
    : null;

  const eveningBriefing = eveningRow
    ? {
        id: eveningRow.id,
        isDemo: eveningRow.isDemo,
        introSummary: eveningRow.introSummary,
        articles: articlesRows
          .filter((a) => a.briefingId === eveningRow.id)
          .map(toCard),
      }
    : null;

  const activeTopics = await db
    .select()
    .from(monitoringTopics)
    .where(
      and(
        eq(monitoringTopics.userId, user.id),
        eq(monitoringTopics.status, "active"),
      ),
    )
    .orderBy(desc(monitoringTopics.lastChangedAt))
    .limit(4);

  const monitoringItems = [];
  for (const t of activeTopics) {
    const [latestEvt] = await db
      .select({ title: monitoringEvents.title })
      .from(monitoringEvents)
      .where(eq(monitoringEvents.topicId, t.id))
      .orderBy(desc(monitoringEvents.detectedAt))
      .limit(1);

    monitoringItems.push({
      id: t.id,
      title: t.title,
      lastEventTitle: latestEvt?.title ?? null,
      lastChangedLabel: t.lastChangedAt
        ? formatGermanShortDateTime(t.lastChangedAt)
        : "Aktiv",
    });
  }

  const berlinParts = getBerlinParts();
  const greeting =
    berlinParts.hour < 12
      ? `Guten Morgen, ${user.name}`
      : berlinParts.hour < 18
        ? `Guten Tag, ${user.name}`
        : `Guten Abend, ${user.name}`;

  const initialEdition =
    berlinParts.hour >= 19 && eveningBriefing ? "evening" : "morning";

  return (
    <AppShell
      activeMonitoringCount={shell.activeMonitoringCount}
      nextBriefingLabel={shell.nextBriefingLabel}
      nextBriefingCountdown={shell.nextBriefingCountdown}
    >
      <HeuteFeed
        dateLabel={formatGermanFullDate()}
        greeting={greeting}
        morningTime={prefs?.morningTime || "08:00"}
        eveningTime={prefs?.eveningTime || "20:00"}
        initialEdition={initialEdition}
        morningBriefing={morningBriefing}
        eveningBriefing={eveningBriefing}
        categories={userInterests.map((i) => ({ slug: i.slug, name: i.name }))}
        monitoringItems={monitoringItems}
      />
    </AppShell>
  );
}
