import crypto from "node:crypto";

const STOP_WORDS = new Set([
  "der",
  "die",
  "das",
  "und",
  "oder",
  "aber",
  "mit",
  "von",
  "für",
  "auf",
  "ein",
  "eine",
  "einer",
  "eines",
  "dem",
  "den",
  "des",
  "im",
  "in",
  "am",
  "an",
  "zu",
  "zum",
  "zur",
  "ist",
  "sind",
  "war",
  "wird",
  "nach",
  "über",
  "bei",
  "vor",
  "auch",
  "noch",
  "the",
  "and",
  "for",
  "with",
  "from",
  "that",
  "this",
  "are",
  "was",
  "new",
]);

export function tokenizeText(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
  return new Set(tokens);
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export interface ClusterableArticle {
  id: number;
  sourceId?: number | null;
  title: string;
  summarySnippet: string;
  categorySlug: string;
  credibilityScore: number;
  publishedAt: Date;
  priorityWeight: number;
}

export interface ArticleCluster {
  clusterKey: string;
  topicLabel: string;
  categorySlug: string;
  importanceScore: number;
  articles: ClusterableArticle[];
}

export function clusterArticles(
  items: ClusterableArticle[],
  similarityThreshold = 0.24,
): ArticleCluster[] {
  const clusters: Array<{
    tokens: Set<string>;
    articles: ClusterableArticle[];
  }> = [];

  for (const item of items) {
    const tokens = tokenizeText(`${item.title} ${item.summarySnippet.slice(0, 220)}`);
    let bestCluster: (typeof clusters)[number] | null = null;
    let bestSim = 0;

    for (const c of clusters) {
      const sim = jaccardSimilarity(tokens, c.tokens);
      if (sim >= similarityThreshold && sim > bestSim) {
        bestSim = sim;
        bestCluster = c;
      }
    }

    if (bestCluster) {
      bestCluster.articles.push(item);
      // Keep seed tokens frozen to prevent cluster topic drift
    } else {
      clusters.push({ tokens, articles: [item] });
    }
  }

  const now = Date.now();
  return clusters
    .map((c) => {
      const lead = c.articles[0];
      const avgCredibility =
        c.articles.reduce((sum, a) => sum + a.credibilityScore, 0) /
        c.articles.length;
      const newestMs = Math.max(
        ...c.articles.map((a) => a.publishedAt.getTime()),
      );
      const ageHours = Math.max(0.5, (now - newestMs) / 3_600_000);
      const freshnessScore = Math.max(10, 100 - ageHours * 3.5);
      const distinctSources = new Set(
        c.articles.map((a) => a.sourceId ?? a.id),
      ).size;
      const multiSourceBonus = Math.min(25, Math.max(0, distinctSources - 1) * 10);
      const priorityBonus = lead.priorityWeight * 4;

      const importanceScore = Math.round(
        avgCredibility * 0.4 +
          freshnessScore * 0.35 +
          multiSourceBonus +
          priorityBonus,
      );

      const clusterKey = crypto
        .createHash("sha256")
        .update(
          c.articles
            .map((a) => a.id)
            .sort((a, b) => a - b)
            .join(","),
        )
        .digest("hex")
        .slice(0, 24);

      return {
        clusterKey,
        topicLabel: lead.title,
        categorySlug: lead.categorySlug,
        importanceScore,
        articles: c.articles,
      };
    })
    .sort((a, b) => b.importanceScore - a.importanceScore);
}
