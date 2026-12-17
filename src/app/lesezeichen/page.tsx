import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  bookmarks,
  generatedArticles,
  interests,
  readingHistory,
} from "@/db/schema";
import { AppShell } from "@/components/app-shell";
import {
  LesezeichenClient,
  type BookmarkedArticle,
} from "@/components/lesezeichen-client";
import { requireShellContext } from "@/lib/queries/shell";
import { formatGermanShortDateTime } from "@/lib/timezone";

export const dynamic = "force-dynamic";

export default async function LesezeichenPage() {
  const shell = await requireShellContext();

  const rows =
    !shell.isGuest && shell.user
      ? await db
          .select({
            article: generatedArticles,
          })
          .from(bookmarks)
          .innerJoin(
            generatedArticles,
            eq(bookmarks.articleId, generatedArticles.id),
          )
          .where(
            and(
              eq(bookmarks.userId, shell.user.id),
              eq(generatedArticles.userId, shell.user.id),
            ),
          )
          .orderBy(desc(bookmarks.createdAt))
      : [];

  const readRows =
    !shell.isGuest && shell.user
      ? await db
          .select({ articleId: readingHistory.articleId })
          .from(readingHistory)
          .where(eq(readingHistory.userId, shell.user.id))
      : [];
  const readSet = new Set(readRows.map((r) => r.articleId));

  const userInterests = await db
    .select()
    .from(interests)
    .where(eq(interests.userId, shell.effectiveUserId))
    .orderBy(asc(interests.sortOrder));

  const articles: BookmarkedArticle[] = rows.map(({ article }) => ({
    id: article.id,
    slug: article.slug,
    headline: article.headline,
    summary: article.summary,
    categorySlug: article.categorySlug,
    categoryName: article.categoryName,
    readingTimeMinutes: article.readingTimeMinutes,
    publishedLabel: formatGermanShortDateTime(article.publishedAt),
    isRead: readSet.has(article.id),
  }));

  return (
    <AppShell
      isGuest={shell.isGuest}
      userName={shell.user?.name}
      activeMonitoringCount={shell.activeMonitoringCount}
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
