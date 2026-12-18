import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, ne } from "drizzle-orm";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { db } from "@/db";
import { bookmarks, interests, rawArticles, sources } from "@/db/schema";
import { DEFAULT_CATEGORIES } from "@/db/seed";
import { AppShell } from "@/components/app-shell";
import { ArticleActions } from "@/components/article-actions";
import { ArticleImage } from "@/components/article-image";
import { KeyFigures } from "@/components/key-figures";
import { classifyArticleCategory } from "@/lib/pipeline/classify";
import { jaccardSimilarity, tokenizeText } from "@/lib/pipeline/clustering";
import { buildExtractiveArticle } from "@/lib/pipeline/extractive";
import { extractArticleWithImage } from "@/lib/pipeline/firecrawl";
import { getShellContext } from "@/lib/queries/shell";
import { formatGermanShortDateTime } from "@/lib/timezone";
import { estimateReadingTimeMinutes } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function MeldungDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [shell, { id }] = await Promise.all([getShellContext(), params]);
  const rawId = Number(id);
  if (!Number.isInteger(rawId) || rawId <= 0) {
    notFound();
  }

  const [rowList, userInterests, bookmarkRows, recentRawRows] =
    await Promise.all([
      db
        .select({
          id: rawArticles.id,
          title: rawArticles.title,
          author: rawArticles.author,
          canonicalUrl: rawArticles.canonicalUrl,
          publishedAt: rawArticles.publishedAt,
          fetchedAt: rawArticles.fetchedAt,
          summarySnippet: rawArticles.summarySnippet,
          extractedContent: rawArticles.extractedContent,
          extractionMethod: rawArticles.extractionMethod,
          imageUrl: rawArticles.imageUrl,
          sourceName: sources.name,
          sourceType: sources.sourceType,
          categorySlug: sources.categorySlug,
          credibilityScore: sources.credibilityScore,
        })
        .from(rawArticles)
        .leftJoin(sources, eq(rawArticles.sourceId, sources.id))
        .where(eq(rawArticles.id, rawId))
        .limit(1),
      shell.isGuest
        ? Promise.resolve(
            DEFAULT_CATEGORIES.map((c) => ({ slug: c.slug, name: c.name })),
          )
        : db
            .select({ slug: interests.slug, name: interests.name })
            .from(interests)
            .where(eq(interests.userId, shell.effectiveUserId)),
      !shell.isGuest && shell.user
        ? db
            .select({ id: bookmarks.id })
            .from(bookmarks)
            .where(
              and(
                eq(bookmarks.userId, shell.user.id),
                eq(bookmarks.rawArticleId, rawId),
              ),
            )
            .limit(1)
        : Promise.resolve([]),
      db
        .select({
          id: rawArticles.id,
          title: rawArticles.title,
          publishedAt: rawArticles.publishedAt,
          fetchedAt: rawArticles.fetchedAt,
          sourceName: sources.name,
        })
        .from(rawArticles)
        .leftJoin(sources, eq(rawArticles.sourceId, sources.id))
        .where(ne(rawArticles.id, rawId))
        .orderBy(desc(rawArticles.fetchedAt))
        .limit(50),
    ]);

  const row = rowList[0];
  if (!row) {
    notFound();
  }

  const catMap = new Map(userInterests.map((c) => [c.slug, c.name]));
  const classifiedSlug = classifyArticleCategory(
    row.title,
    row.summarySnippet,
    row.categorySlug,
  );
  const categoryName =
    catMap.get(classifiedSlug) || classifiedSlug || "Nachrichten";

  // Single HTTP fetch & single DB update for both full text and og:image.
  const { content: fullContent, imageUrl } = await extractArticleWithImage(
    row.id,
    {
      id: row.id,
      title: row.title,
      canonicalUrl: row.canonicalUrl,
      summarySnippet: row.summarySnippet,
      extractedContent: row.extractedContent,
      extractionMethod: row.extractionMethod,
      imageUrl: row.imageUrl,
    },
  ).catch(() => ({
    content: row.summarySnippet || row.title,
    imageUrl: row.imageUrl,
  }));

  const publisher = row.sourceName || "Originalquelle";
  const extractive = buildExtractiveArticle(
    [
      {
        title: row.title,
        publisher,
        content: fullContent || row.summarySnippet || row.title,
        url: row.canonicalUrl,
      },
    ],
    categoryName,
  );

  // Find independent publishers covering the same event (F3)
  const rowTokens = tokenizeText(row.title);
  const seenPublishers = new Set([publisher.toLowerCase()]);
  const relatedSources: Array<{
    id: number;
    title: string;
    sourceName: string;
    publishedLabel: string;
  }> = [];
  if (rowTokens.size >= 3) {
    for (const candidate of recentRawRows) {
      const pub = candidate.sourceName || "Quelle";
      if (seenPublishers.has(pub.toLowerCase())) continue;
      const sim = jaccardSimilarity(rowTokens, tokenizeText(candidate.title));
      if (sim >= 0.42) {
        seenPublishers.add(pub.toLowerCase());
        relatedSources.push({
          id: candidate.id,
          title: candidate.title,
          sourceName: pub,
          publishedLabel: formatGermanShortDateTime(
            candidate.publishedAt ?? candidate.fetchedAt,
          ),
        });
        if (relatedSources.length >= 4) break;
      }
    }
  }

  const readingMinutes = estimateReadingTimeMinutes(
    `${extractive.summary} ${extractive.background}`,
  );
  const publishedAt = row.publishedAt ?? row.fetchedAt;

  return (
    <AppShell
      isGuest={shell.isGuest}
      userName={shell.user?.name}
      activeMonitoringCount={shell.activeMonitoringCount}
      unreadNotificationCount={shell.unreadNotificationCount}
      nextBriefingLabel={shell.nextBriefingLabel}
      nextBriefingCountdown={shell.nextBriefingCountdown}
    >
      <article className="mx-auto max-w-[68ch] space-y-8">
        {/* Top Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Zurück zu Live (24/7)</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <ArticleActions
              articleId={row.id}
              headline={row.title}
              initialBookmarked={bookmarkRows.length > 0}
              isGuest={shell.isGuest}
              kind="live"
              localMeta={{
                key: `live-${row.id}`,
                href: `/meldung/${row.id}`,
                headline: row.title,
                summary: extractive.summary,
                categorySlug: classifiedSlug,
                categoryName,
                readingTimeMinutes: readingMinutes,
                publishedLabel: formatGermanShortDateTime(publishedAt),
              }}
            />

            <a
              href={row.canonicalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <span>Original öffnen</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* Header */}
        <header className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
            <span className="font-medium text-[var(--text-primary)]">
              {categoryName}
            </span>
            <span className="tabular-nums">
              {formatGermanShortDateTime(publishedAt)} Uhr
            </span>
            <span className="tabular-nums">{readingMinutes} Min. Lesezeit</span>
            <span className="font-medium text-[var(--text-primary)]">
              Quelle: {publisher}
            </span>
          </div>

          <h1 className="font-editorial text-3xl font-medium leading-[1.18] tracking-tight sm:text-4xl">
            {extractive.headline}
          </h1>

          {/* Compact Summary Highlight */}
          <div className="border-l-2 border-[var(--text-primary)] pl-4 py-1">
            <p className="text-base leading-relaxed text-[var(--text-primary)]">
              {extractive.summary}
            </p>
          </div>
        </header>

        <ArticleImage src={imageUrl} publisher={publisher} alt={row.title} />

        <KeyFigures text={`${row.title}. ${fullContent || row.summarySnippet}`} />

        {/* Extracted Background / Key Points (only when real additional text exists) */}
        {extractive.background.trim().length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-xs font-medium text-[var(--text-muted)]">
              Zusammenfassung & Kernaussagen
            </h2>
            <p className="text-[15px] leading-[1.7] text-[var(--text-secondary)]">
              {extractive.background}
            </p>
          </section>
        )}

        {/* Related Independent Sources Covering the Same Story */}
        {relatedSources.length > 0 && (
          <section className="space-y-3 border-t border-[var(--border-hairline)] pt-6">
            <h2 className="text-xs font-medium text-[var(--text-muted)]">
              Weitere Quellen zu diesem Thema ({relatedSources.length})
            </h2>
            <div className="divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
              {relatedSources.map((src) => (
                <Link
                  key={src.id}
                  href={`/meldung/${src.id}`}
                  className="block p-3.5 transition-colors hover:bg-[var(--bg-subtle)]/60"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                    <span className="font-medium text-[var(--text-primary)]">
                      {src.sourceName}
                    </span>
                    <span className="tabular-nums">{src.publishedLabel}</span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    {src.title}
                  </p>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Grounded Source Verification */}
        <section className="space-y-3 border-t border-[var(--border-hairline)] pt-6">
          <h2 className="text-xs font-medium text-[var(--text-muted)]">
            Quelle & Beleg
          </h2>
          <a
            href={row.canonicalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 transition-colors hover:bg-[var(--bg-subtle)]/60"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  {publisher}
                </span>
                {row.sourceType === "official" && (
                  <span className="rounded border border-[var(--border-hairline)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                    Primärquelle
                  </span>
                )}
              </div>
              <p className="truncate text-sm text-[var(--text-secondary)]">
                {row.title}
              </p>
            </div>
            <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          </a>
          <p className="text-xs text-[var(--text-muted)]">
            Alle Aussagen stammen direkt aus dem Originalartikel ohne KI-Erfindungen.
          </p>
        </section>
      </article>
    </AppShell>
  );
}
