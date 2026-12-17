import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  briefings,
  generatedArticles,
  interests,
  monitoringEvents,
  monitoringTopics,
  rawArticles,
  readingHistory,
  sourceCitations,
  sources,
  userPreferences,
} from "@/db/schema";
import { AppShell } from "@/components/app-shell";
import {
  HeuteFeed,
  type BriefingArticleCard,
  type LiveNewsCard,
} from "@/components/heute-feed";
import { classifyArticleCategory } from "@/lib/pipeline/classify";
import { cleanFeedSummary, isSponsoredOrPaywallTitle } from "@/lib/pipeline/rss";
import { getShellContext } from "@/lib/queries/shell";
import {
  formatGermanFullDate,
  formatGermanShortDateTime,
  formatGermanTime,
  getBerlinDateKey,
  getBerlinParts,
} from "@/lib/timezone";

export const dynamic = "force-dynamic";

export default async function HeutePage() {
  const shell = await getShellContext();
  const effectiveUserId = shell.effectiveUserId;

  const todayKey = getBerlinDateKey();

  // These four reads are independent, so run them concurrently to cut TTFB.
  const [[prefs], userInterests, rawRows, todayBriefings] = await Promise.all([
    db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, effectiveUserId))
      .limit(1),
    db
      .select()
      .from(interests)
      .where(
        and(
          eq(interests.userId, effectiveUserId),
          eq(interests.enabled, true),
        ),
      )
      .orderBy(asc(interests.sortOrder)),
    db
      .select({
        id: rawArticles.id,
        title: rawArticles.title,
        summarySnippet: rawArticles.summarySnippet,
        canonicalUrl: rawArticles.canonicalUrl,
        publishedAt: rawArticles.publishedAt,
        language: rawArticles.language,
        sourceName: sources.name,
        categorySlug: sources.categorySlug,
      })
      .from(rawArticles)
      .leftJoin(sources, eq(rawArticles.sourceId, sources.id))
      .orderBy(desc(rawArticles.publishedAt), desc(rawArticles.fetchedAt))
      .limit(90),
    db
      .select()
      .from(briefings)
      .where(
        and(
          eq(briefings.userId, effectiveUserId),
          eq(briefings.briefingDate, todayKey),
        ),
      ),
  ]);

  const catNameMap = new Map(userInterests.map((c) => [c.slug, c.name]));

  const liveItems: LiveNewsCard[] = rawRows
    .filter((r) => !isSponsoredOrPaywallTitle(r.title))
    .map((r) => {
      const pub = r.publishedAt ?? new Date();
      const summary = cleanFeedSummary(r.summarySnippet, 360);
      const catSlug = classifyArticleCategory(r.title, summary, r.categorySlug);
      return {
        id: r.id,
        title: r.title,
        summary,
        categorySlug: catSlug,
        categoryName: catNameMap.get(catSlug) || catSlug,
        sourceName: r.sourceName || "Quelle",
        sourceUrl: r.canonicalUrl,
        language: r.language || "de",
        publishedAtLabel: formatGermanShortDateTime(pub),
        publishedAtMs: pub.getTime(),
      };
    });

  const latestBriefings =
    todayBriefings.length > 0
      ? todayBriefings
      : await db
          .select()
          .from(briefings)
          .where(eq(briefings.userId, effectiveUserId))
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
          .select({
            articleId: sourceCitations.articleId,
            publisher: sourceCitations.publisher,
          })
          .from(sourceCitations)
          .where(inArray(sourceCitations.articleId, articleIds))
      : [];

  const citationPublishers = new Map<number, string[]>();
  for (const c of citationRows) {
    const list = citationPublishers.get(c.articleId) ?? [];
    if (!list.includes(c.publisher)) list.push(c.publisher);
    citationPublishers.set(c.articleId, list);
  }

  const readRows =
    !shell.isGuest && shell.user && articleIds.length > 0
      ? await db
          .select({ articleId: readingHistory.articleId })
          .from(readingHistory)
          .where(
            and(
              eq(readingHistory.userId, shell.user.id),
              inArray(readingHistory.articleId, articleIds),
            ),
          )
      : [];
  const readSet = new Set(readRows.map((r) => r.articleId));

  const toCard = (a: (typeof articlesRows)[number]): BriefingArticleCard => {
    const pubs = citationPublishers.get(a.id) ?? [];
    return {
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
      sourceCount: Math.max(1, pubs.length),
      sourceNames: pubs,
      isRead: readSet.has(a.id),
    };
  };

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
      shell.isGuest
        ? and(
            eq(monitoringTopics.userId, effectiveUserId),
            eq(monitoringTopics.status, "active"),
            eq(monitoringTopics.isDefault, true),
          )
        : and(
            eq(monitoringTopics.userId, effectiveUserId),
            eq(monitoringTopics.status, "active"),
          ),
    )
    .orderBy(desc(monitoringTopics.lastChangedAt))
    .limit(4);

  const topicIds = activeTopics.map((t) => t.id);
  const recentEvents =
    topicIds.length > 0
      ? await db
          .select({
            topicId: monitoringEvents.topicId,
            title: monitoringEvents.title,
            detectedAt: monitoringEvents.detectedAt,
          })
          .from(monitoringEvents)
          .where(inArray(monitoringEvents.topicId, topicIds))
          .orderBy(desc(monitoringEvents.detectedAt))
      : [];
  const latestEventByTopic = new Map<number, string>();
  for (const evt of recentEvents) {
    if (!latestEventByTopic.has(evt.topicId)) {
      latestEventByTopic.set(evt.topicId, evt.title);
    }
  }

  const monitoringItems = activeTopics.map((t) => ({
    id: t.id,
    title: t.title,
    lastEventTitle: latestEventByTopic.get(t.id) ?? null,
    lastChangedLabel: t.lastChangedAt
      ? formatGermanShortDateTime(t.lastChangedAt)
      : "Aktiv",
  }));

  const berlinParts = getBerlinParts();
  const baseGreeting =
    berlinParts.hour < 12
      ? "Guten Morgen"
      : berlinParts.hour < 18
        ? "Guten Tag"
        : "Guten Abend";

  const showName =
    !shell.isGuest &&
    shell.user?.name &&
    shell.user.name !== "Leser" &&
    shell.user.name !== "Redaktion";
  const greeting = showName ? `${baseGreeting}, ${shell.user!.name}` : baseGreeting;

  return (
    <AppShell
      isGuest={shell.isGuest}
      userName={shell.user?.name}
      activeMonitoringCount={shell.activeMonitoringCount}
      nextBriefingLabel={shell.nextBriefingLabel}
      nextBriefingCountdown={shell.nextBriefingCountdown}
    >
      <HeuteFeed
        isGuest={shell.isGuest}
        preferredLanguage={
          ((prefs?.preferredLanguage as "all" | "de" | "en") || "all")
        }
        dateLabel={formatGermanFullDate()}
        greeting={greeting}
        morningTime={prefs?.morningTime || "08:00"}
        eveningTime={prefs?.eveningTime || "20:00"}
        liveItems={liveItems}
        morningBriefing={morningBriefing}
        eveningBriefing={eveningBriefing}
        categories={userInterests.map((i) => ({ slug: i.slug, name: i.name }))}
        monitoringItems={monitoringItems}
      />
    </AppShell>
  );
}
