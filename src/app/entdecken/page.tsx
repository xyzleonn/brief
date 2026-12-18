import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { generatedArticles, interests, rawArticles, sources } from "@/db/schema";
import { DEFAULT_CATEGORIES } from "@/db/seed";
import { AppShell } from "@/components/app-shell";
import { EntdeckenClient, type DiscoverItem } from "@/components/entdecken-client";
import {
  classifyArticleCategory,
  extractTrendingTopics,
} from "@/lib/pipeline/classify";
import { groupLiveFeedItems } from "@/lib/pipeline/clustering";
import { cleanFeedSummary, isSponsoredOrPaywallTitle } from "@/lib/pipeline/rss";
import { requireShellContext } from "@/lib/queries/shell";
import { formatGermanShortDateTime } from "@/lib/timezone";

export const dynamic = "force-dynamic";

export default async function EntdeckenPage() {
  const shell = await requireShellContext();
  const preferredLang = !shell.isGuest
    ? shell.prefs?.preferredLanguage || "all"
    : "all";

  const [userInterests, genRows, rawRows] = await Promise.all([
    shell.isGuest
      ? Promise.resolve(
          DEFAULT_CATEGORIES.map((c) => ({ slug: c.slug, name: c.name })),
        )
      : db
          .select({ slug: interests.slug, name: interests.name })
          .from(interests)
          .where(eq(interests.userId, shell.effectiveUserId))
          .orderBy(asc(interests.sortOrder)),
    db
      .select({
        id: generatedArticles.id,
        slug: generatedArticles.slug,
        headline: generatedArticles.headline,
        summary: generatedArticles.summary,
        categorySlug: generatedArticles.categorySlug,
        categoryName: generatedArticles.categoryName,
        publishedAt: generatedArticles.publishedAt,
        significanceScore: generatedArticles.significanceScore,
      })
      .from(generatedArticles)
      .where(eq(generatedArticles.userId, shell.effectiveUserId))
      .orderBy(desc(generatedArticles.publishedAt))
      .limit(30),
    db
      .select({
        id: rawArticles.id,
        title: rawArticles.title,
        summarySnippet: rawArticles.summarySnippet,
        canonicalUrl: rawArticles.canonicalUrl,
        publishedAt: rawArticles.publishedAt,
        fetchedAt: rawArticles.fetchedAt,
        contentHash: rawArticles.contentHash,
        language: rawArticles.language,
        sourceName: sources.name,
        categorySlug: sources.categorySlug,
        credibilityScore: sources.credibilityScore,
      })
      .from(rawArticles)
      .leftJoin(sources, eq(rawArticles.sourceId, sources.id))
      .orderBy(desc(rawArticles.fetchedAt), desc(rawArticles.publishedAt))
      .limit(100),
  ]);

  const catMap = new Map(userInterests.map((c) => [c.slug, c.name]));

  const cleanRawRows = rawRows.filter((r) => {
    if (isSponsoredOrPaywallTitle(r.title)) return false;
    if (preferredLang !== "all" && (r.language || "de") !== preferredLang) {
      return false;
    }
    return true;
  });

  const groupedRaw = groupLiveFeedItems(
    cleanRawRows.map((r) => {
      const summary = cleanFeedSummary(r.summarySnippet, 360);
      const catSlug = classifyArticleCategory(r.title, summary, r.categorySlug);
      const pub = r.publishedAt ?? r.fetchedAt;
      return {
        id: r.id,
        title: r.title,
        summary,
        categorySlug: catSlug,
        categoryName: catMap.get(catSlug) || catSlug,
        sourceName: r.sourceName || "Quelle",
        sourceUrl: r.canonicalUrl,
        contentHash: r.contentHash,
        credibilityScore: r.credibilityScore ?? 75,
        publishedAtMs: pub.getTime(),
        publishedLabel: formatGermanShortDateTime(pub),
      };
    }),
  );

  const items: DiscoverItem[] = [
    ...genRows.map((g) => ({
      id: `gen-${g.id}`,
      kind: "briefing" as const,
      title: g.headline,
      summary: g.summary,
      categorySlug: g.categorySlug,
      categoryName: g.categoryName,
      sourceName: "tageslage. Redaktion",
      publishedAtMs: g.publishedAt.getTime(),
      publishedLabel: formatGermanShortDateTime(g.publishedAt),
      score: g.significanceScore + 25,
      href: `/artikel/${g.slug}`,
      isExternal: false,
    })),
    ...groupedRaw.map((r) => ({
      id: `raw-${r.id}`,
      kind: "raw" as const,
      title: r.title,
      summary: r.summary,
      categorySlug: r.categorySlug,
      categoryName: r.categoryName,
      sourceName: r.sourceName,
      publishedAtMs: r.publishedAtMs,
      publishedLabel: r.publishedLabel,
      score: r.credibilityScore + r.relatedSources.length * 4,
      href: `/meldung/${r.id}`,
      isExternal: false,
    })),
  ];

  const sourceNames = Array.from(new Set(items.map((i) => i.sourceName))).sort();
  const trendingTopics = extractTrendingTopics(cleanRawRows, 6);

  return (
    <AppShell
      isGuest={shell.isGuest}
      userName={shell.user?.name}
      activeMonitoringCount={shell.activeMonitoringCount}
      unreadNotificationCount={shell.unreadNotificationCount}
      nextBriefingLabel={shell.nextBriefingLabel}
      nextBriefingCountdown={shell.nextBriefingCountdown}
    >
      <EntdeckenClient
        items={items}
        categories={userInterests.map((c) => ({ slug: c.slug, name: c.name }))}
        sourceNames={sourceNames}
        trendingTopics={trendingTopics}
      />
    </AppShell>
  );
}
