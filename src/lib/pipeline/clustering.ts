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
  // Institutional & boilerplate words that otherwise merge unrelated parliamentary items
  "bundestag",
  "bundesregierung",
  "gesetz",
  "gesetzentwurf",
  "antrag",
  "anträge",
  "dokument",
  "öffnet",
  "neues",
  "fenster",
  "fraktion",
  "fraktionen",
  "beschluss",
  "beschließt",
  "ausschuss",
  "beratung",
  "debatte",
  "sitzung",
  "plenum",
  "mitteilung",
  "mehr",
  "deutschland",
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
  similarityThreshold = 0.32,
): ArticleCluster[] {
  const clusters: Array<{
    tokens: Set<string>;
    articles: ClusterableArticle[];
  }> = [];

  for (const item of items) {
    const tokens = tokenizeText(`${item.title} ${item.summarySnippet.slice(0, 180)}`);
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
    } else {
      clusters.push({ tokens, articles: [item] });
    }
  }

  const now = Date.now();
  return clusters
    .map((c) => {
      // Rank articles inside a cluster by credibility and recency so the strongest source leads
      const sortedArticles = [...c.articles].sort((a, b) => {
        if (b.credibilityScore !== a.credibilityScore) {
          return b.credibilityScore - a.credibilityScore;
        }
        return b.publishedAt.getTime() - a.publishedAt.getTime();
      });
      const lead = sortedArticles[0];
      const avgCredibility =
        sortedArticles.reduce((sum, a) => sum + a.credibilityScore, 0) /
        sortedArticles.length;
      const newestMs = Math.max(
        ...sortedArticles.map((a) => a.publishedAt.getTime()),
      );
      const ageHours = Math.max(0.5, (now - newestMs) / 3_600_000);
      const freshnessScore = Math.max(10, 100 - ageHours * 3.5);
      const distinctSources = new Set(
        sortedArticles.map((a) => a.sourceId ?? a.id),
      ).size;
      const multiSourceBonus = Math.min(25, Math.max(0, distinctSources - 1) * 10);
      const maxPriority = Math.max(...sortedArticles.map((a) => a.priorityWeight));
      const priorityBonus = maxPriority * 4;

      const importanceScore = Math.round(
        avgCredibility * 0.4 +
          freshnessScore * 0.35 +
          multiSourceBonus +
          priorityBonus,
      );

      const clusterKey = crypto
        .createHash("sha256")
        .update(
          sortedArticles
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
        articles: sortedArticles,
      };
    })
    .sort((a, b) => b.importanceScore - a.importanceScore);
}

export interface LiveGroupableItem {
  id: number;
  title: string;
  summary: string;
  sourceName: string;
  sourceUrl: string;
  contentHash?: string | null;
}

export interface RelatedSourceRef {
  id: number;
  sourceName: string;
  title: string;
}

/**
 * Deduplicates identical live articles (exact title / contentHash) and clusters
 * closely related cross-publisher coverage so the 24/7 feed shows one clean lead
 * card with "+ N weitere Quellen" instead of repeating the same wire story.
 */
export function groupLiveFeedItems<T extends LiveGroupableItem>(
  items: T[],
): Array<T & { relatedSources: RelatedSourceRef[] }> {
  const seenTitleNorm = new Set<string>();
  const seenContentHash = new Set<string>();
  const deduped: T[] = [];

  for (const item of items) {
    const normTitle = item.title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
    const samePublisherKey = `${item.sourceName.toLowerCase()}::${normTitle}`;
    if (seenTitleNorm.has(samePublisherKey)) continue;
    if (item.contentHash && seenContentHash.has(item.contentHash)) continue;
    seenTitleNorm.add(samePublisherKey);
    if (item.contentHash) seenContentHash.add(item.contentHash);
    deduped.push(item);
  }

  const groups: Array<{
    lead: T;
    tokens: Set<string>;
    relatedSources: RelatedSourceRef[];
    publishers: Set<string>;
  }> = [];

  for (const item of deduped) {
    const tokens = tokenizeText(item.title);
    let matchedGroup: (typeof groups)[number] | null = null;
    let bestSim = 0;

    if (tokens.size >= 3) {
      for (const g of groups) {
        const sim = jaccardSimilarity(tokens, g.tokens);
        if (sim >= 0.48 && sim > bestSim) {
          bestSim = sim;
          matchedGroup = g;
        }
      }
    }

    if (matchedGroup) {
      // Only attach distinct publishers as corroborating sources; drop same-publisher dupes
      if (!matchedGroup.publishers.has(item.sourceName)) {
        matchedGroup.publishers.add(item.sourceName);
        matchedGroup.relatedSources.push({
          id: item.id,
          sourceName: item.sourceName,
          title: item.title,
        });
      }
    } else {
      groups.push({
        lead: item,
        tokens,
        relatedSources: [],
        publishers: new Set([item.sourceName]),
      });
    }
  }

  return groups.map((g) => ({
    ...g.lead,
    relatedSources: g.relatedSources,
  }));
}
