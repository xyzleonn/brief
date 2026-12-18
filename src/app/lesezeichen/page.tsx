import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  bookmarks,
  generatedArticles,
  interests,
  rawArticles,
  readingHistory,
  sources,
} from "@/db/schema";
import { DEFAULT_CATEGORIES } from "@/db/seed";
import { AppShell } from "@/components/app-shell";
import {
  LesezeichenClient,
  type BookmarkedArticle,
} from "@/components/lesezeichen-client";
import { classifyArticleCategory } from "@/lib/pipeline/classify";
import { cleanFeedSummary } from "@/lib/pipeline/rss";
import { requireShellContext } from "@/lib/queries/shell";
import { formatGermanShortDateTime } from "@/lib/timezone";
import { estimateReadingTimeMinutes } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function LesezeichenPage() {
  const shell = await requireShellContext();
  const userId = !shell.isGuest && shell.user ? shell.user.id : null;

  const [briefingRows, liveRows, userInterests] = await Promise.all([
    userId
      ? db
          .select({
            createdAt: bookmarks.createdAt,
            id: generatedArticles.id,
            slug: generatedArticles.slug,
            headline: generatedArticles.headline,
            summary: generatedArticles.summary,
            categorySlug: generatedArticles.categorySlug,
            categoryName: generatedArticles.categoryName,
            readingTimeMinutes: generatedArticles.readingTimeMinutes,
            publishedAt: generatedArticles.publishedAt,
          })
          .from(bookmarks)
          .innerJoin(
            generatedArticles,
            eq(bookmarks.articleId, generatedArticles.id),
          )
          .where(
            and(
              eq(bookmarks.userId, userId),
              eq(generatedArticles.userId, userId),
            ),
          )
          .orderBy(desc(bookmarks.createdAt))
      : Promise.resolve([]),
    userId
      ? db
          .select({
            createdAt: bookmarks.createdAt,
            id: rawArticles.id,
            title: rawArticles.title,
            summarySnippet: rawArticles.summarySnippet,
            publishedAt: rawArticles.publishedAt,
            fetchedAt: rawArticles.fetchedAt,
            sourceCategorySlug: sources.categorySlug,
          })
          .from(bookmarks)
          .innerJoin(rawArticles, eq(bookmarks.rawArticleId, rawArticles.id))
          .leftJoin(sources, eq(rawArticles.sourceId, sources.id))
          .where(eq(bookmarks.userId, userId))
          .orderBy(desc(bookmarks.createdAt))
      : Promise.resolve([]),
    shell.isGuest
      ? Promise.resolve(
          DEFAULT_CATEGORIES.map((c) => ({ slug: c.slug, name: c.name })),
        )
      : db
          .select({ slug: interests.slug, name: interests.name })
          .from(interests)
          .where(eq(interests.userId, shell.effectiveUserId))
          .orderBy(asc(interests.sortOrder)),
  ]);

  const briefingArticleIds = briefingRows.map((r) => r.id);
  const readRows =
    userId && briefingArticleIds.length > 0
      ? await db
          .select({ articleId: readingHistory.articleId })
          .from(readingHistory)
          .where(
            and(
              eq(readingHistory.userId, userId),
              inArray(readingHistory.articleId, briefingArticleIds),
            ),
          )
      : [];
  const readSet = new Set(readRows.map((r) => r.articleId));
  const catMap = new Map(userInterests.map((c) => [c.slug, c.name]));

  const combinedServer: Array<{ item: BookmarkedArticle; savedAtMs: number }> = [
    ...briefingRows.map((article) => ({
      savedAtMs: article.createdAt.getTime(),
      item: {
        id: article.id,
        kind: "briefing" as const,
        key: `briefing-${article.id}`,
        href: `/artikel/${article.slug}`,
        headline: article.headline,
        summary: article.summary,
        categorySlug: article.categorySlug,
        categoryName: article.categoryName,
        readingTimeMinutes: article.readingTimeMinutes,
        publishedLabel: formatGermanShortDateTime(article.publishedAt),
        isRead: readSet.has(article.id),
      },
    })),
    ...liveRows.map((raw) => {
      const summary = cleanFeedSummary(raw.summarySnippet, 280);
      const catSlug = classifyArticleCategory(
        raw.title,
        summary,
        raw.sourceCategorySlug,
      );
      return {
        savedAtMs: raw.createdAt.getTime(),
        item: {
          id: raw.id,
          kind: "live" as const,
          key: `live-${raw.id}`,
          href: `/meldung/${raw.id}`,
          headline: raw.title,
          summary,
          categorySlug: catSlug,
          categoryName: catMap.get(catSlug) || catSlug,
          readingTimeMinutes: estimateReadingTimeMinutes(`${raw.title} ${summary}`),
          publishedLabel: formatGermanShortDateTime(raw.publishedAt ?? raw.fetchedAt),
          isRead: false,
        },
      };
    }),
  ].sort((a, b) => b.savedAtMs - a.savedAtMs);

  const articles: BookmarkedArticle[] = combinedServer.map((entry) => entry.item);

  return (
    <AppShell
      isGuest={shell.isGuest}
      userName={shell.user?.name}
      activeMonitoringCount={shell.activeMonitoringCount}
      unreadNotificationCount={shell.unreadNotificationCount}
      nextBriefingLabel={shell.nextBriefingLabel}
      nextBriefingCountdown={shell.nextBriefingCountdown}
    >
      <LesezeichenClient
        isGuest={shell.isGuest}
        articles={articles}
        categories={userInterests.map((c) => ({ slug: c.slug, name: c.name }))}
      />
    </AppShell>
  );
}
