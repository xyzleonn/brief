import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/pipeline/rss", async (orig) => ({
  ...(await orig<typeof import("../src/lib/pipeline/rss")>()),
  ingestRssSources: vi.fn(async () => ({ discovered: 0, deduplicated: 0, errors: 0 })),
}));
vi.mock("../src/lib/pipeline/firecrawl", () => ({
  extractArticleContent: vi.fn(async (_id: number, a?: { summarySnippet: string }) => a?.summarySnippet ?? ""),
}));

let ownerId = 0;
beforeAll(async () => {
  const { ensureBootstrapOwner, seedSourcesIfEmpty } = await import("../src/db/seed");
  ownerId = await ensureBootstrapOwner();
  await seedSourcesIfEmpty();
});

const TOPICS = [
  ["Bundestag beschließt neues Rentenpaket nach langer Debatte", "politik-weltgeschehen"],
  ["Hochwasser am Rhein erreicht kritische Pegelstände in Köln", "politik-weltgeschehen"],
  ["Chiphersteller kündigt neue Fabrik in Sachsen an", "wirtschaft"],
  ["Forscher entdecken neuen Exoplaneten im Sternbild Leier", "wissenschaft"],
  ["Datenschützer kritisieren geplante Gesichtserkennung am Bahnhof", "technologie"],
];

describe("briefing persistence", () => {
  it("stores all articles with citations and revisions in order", async () => {
    const { db } = await import("../src/db");
    const { rawArticles, sources, generatedArticles, sourceCitations, articleRevisions } = await import("../src/db/schema");
    const { eq, inArray } = await import("drizzle-orm");
    const [src] = await db.select().from(sources).limit(1);
    const rows = await db
      .insert(rawArticles)
      .values(
        TOPICS.map(([title], i) => ({
          sourceId: src.id,
          canonicalUrl: `https://example.org/persist-${i}`,
          urlHash: `persist-hash-${i}`,
          title,
          publishedAt: new Date(Date.now() - i * 60_000),
          summarySnippet: `${title}. Weitere Einzelheiten zum Thema ${i}.`,
          extractedContent: `${title}. Weitere Einzelheiten zum Thema ${i}.`,
        })),
      )
      .returning({ id: rawArticles.id });
    expect(rows).toHaveLength(5);

    const { runBriefingPipeline } = await import("../src/lib/pipeline/briefing");
    const res = await runBriefingPipeline({ userId: ownerId, edition: "evening", skipIngest: true, force: true });
    expect(res.articlesPublished).toBeGreaterThan(1);

    const articles = await db.select().from(generatedArticles).where(eq(generatedArticles.briefingId, res.briefingId!));
    expect(articles).toHaveLength(res.articlesPublished);
    const ids = articles.map((a) => a.id);
    const cites = await db.select().from(sourceCitations).where(inArray(sourceCitations.articleId, ids));
    const revs = await db.select().from(articleRevisions).where(inArray(articleRevisions.articleId, ids));
    expect(revs).toHaveLength(articles.length);
    for (const a of articles) {
      expect(cites.some((c) => c.articleId === a.id)).toBe(true);
      expect(a.clusterId).not.toBeNull();
    }
  });

  it("regenerates a published briefing that has no articles (killed mid-save)", async () => {
    const { db } = await import("../src/db");
    const { briefings, generatedArticles } = await import("../src/db/schema");
    const { and, eq } = await import("drizzle-orm");
    const { getBerlinDateKey } = await import("../src/lib/timezone");

    // The seed already creates a demo morning briefing for this day; replace it with an empty shell.
    // Earlier articles would make the same stories count as "unchanged", so clear them too.
    await db.delete(generatedArticles).where(eq(generatedArticles.userId, ownerId));
    await db.delete(briefings).where(and(eq(briefings.userId, ownerId), eq(briefings.edition, "morning")));
    const [shell] = await db
      .insert(briefings)
      .values({
        userId: ownerId,
        briefingDate: getBerlinDateKey(),
        edition: "morning",
        title: "leer",
        introSummary: "5 kuratierte Entwicklungen",
        totalReadingMinutes: 1,
        status: "published",
        isDemo: false,
        publishedAt: new Date(),
      })
      .returning({ id: briefings.id });

    const { runBriefingPipeline } = await import("../src/lib/pipeline/briefing");
    const res = await runBriefingPipeline({ userId: ownerId, edition: "morning", skipIngest: true });
    expect(res.articlesPublished).toBeGreaterThan(0);
    expect(res.briefingId).not.toBe(shell.id);
    const arts = await db.select().from(generatedArticles).where(eq(generatedArticles.briefingId, res.briefingId!));
    expect(arts.length).toBe(res.articlesPublished);
  });
});
