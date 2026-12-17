import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { generatedArticles, interests, rawArticles, sources } from "@/db/schema";
import { AppShell } from "@/components/app-shell";
import { EntdeckenClient, type DiscoverItem } from "@/components/entdecken-client";
import { requireShellContext } from "@/lib/queries/shell";
import { formatGermanShortDateTime } from "@/lib/timezone";

export const dynamic = "force-dynamic";

export default async function EntdeckenPage() {
  const shell = await requireShellContext();

  const userInterests = await db
    .select()
    .from(interests)
    .where(eq(interests.userId, shell.effectiveUserId))
    .orderBy(asc(interests.sortOrder));

  const catMap = new Map(userInterests.map((c) => [c.slug, c.name]));

  const genRows = await db
    .select()
    .from(generatedArticles)
    .where(eq(generatedArticles.userId, shell.effectiveUserId))
    .orderBy(desc(generatedArticles.publishedAt))
    .limit(30);

  const rawRows = await db
    .select({
      id: rawArticles.id,
      title: rawArticles.title,
      summarySnippet: rawArticles.summarySnippet,
      canonicalUrl: rawArticles.canonicalUrl,
      publishedAt: rawArticles.publishedAt,
      sourceName: sources.name,
      categorySlug: sources.categorySlug,
      credibilityScore: sources.credibilityScore,
    })
    .from(rawArticles)
    .leftJoin(sources, eq(rawArticles.sourceId, sources.id))
    .orderBy(desc(rawArticles.publishedAt))
    .limit(60);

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
    ...rawRows.map((r) => {
      const catSlug = r.categorySlug || "politik-weltgeschehen";
      const pub = r.publishedAt ?? new Date();
      return {
        id: `raw-${r.id}`,
        kind: "raw" as const,
        title: r.title,
        summary: r.summarySnippet,
        categorySlug: catSlug,
        categoryName: catMap.get(catSlug) || catSlug,
        sourceName: r.sourceName || "Quelle",
        publishedAtMs: pub.getTime(),
        publishedLabel: formatGermanShortDateTime(pub),
        score: r.credibilityScore ?? 75,
        href: `/meldung/${r.id}`,
        isExternal: false,
      };
    }),
  ];

  const sourceNames = Array.from(new Set(items.map((i) => i.sourceName))).sort();
  const trendingTopics = ["KI", "Bundestag", "NRW", "OpenAI", "Datenschutz"];

  return (
    <AppShell
      isGuest={shell.isGuest}
      userName={shell.user?.name}
      activeMonitoringCount={shell.activeMonitoringCount}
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
