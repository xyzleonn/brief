import { eq } from "drizzle-orm";
import { db } from "@/db";
import { rawArticles } from "@/db/schema";
import { assertSafeExternalUrl } from "@/lib/security/ssrf";
import { sanitizePlainText } from "@/lib/utils";
import { isAllowedByRobots } from "./rss";

function cleanPublisherBoilerplate(text: string): string {
  return text
    .replace(/\bvorlesen\b\s*/gi, "")
    .replace(/\bDruckansicht\b\s*/gi, "")
    .replace(/\d+\s+Kommentare?\s+lesen\s*/gi, "")
    .replace(/\(Bild:[^)]+\)\s*/gi, "")
    .replace(/\bLesezeit:\s*\d+\s*Min\.?\s*/gi, "")
    .replace(/\bInhaltsverzeichnis\b\s*/gi, "")
    .replace(/\bheise\+\s*\|\s*/gi, "")
    .replace(/\s*\([^)]{1,45},\s*[^)]{1,45}\)\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts and caches full article text using Firecrawl (when configured)
 * or safe direct HTML-to-text fallback. Respects robots.txt and SSRF rules.
 */
export async function extractArticleContent(
  rawArticleId: number,
): Promise<string> {
  const [article] = await db
    .select()
    .from(rawArticles)
    .where(eq(rawArticles.id, rawArticleId))
    .limit(1);

  if (!article) return "";

  // Return cached extraction if already substantial
  if (
    article.extractionMethod !== "rss" &&
    article.extractedContent.length > 400
  ) {
    return article.extractedContent;
  }

  try {
    await assertSafeExternalUrl(article.canonicalUrl);
    const allowed = await isAllowedByRobots(article.canonicalUrl);
    if (!allowed) return article.summarySnippet;

    const firecrawlKey = process.env.FIRECRAWL_API_KEY;
    if (firecrawlKey) {
      const baseUrl = (
        process.env.FIRECRAWL_BASE_URL || "https://api.firecrawl.dev"
      ).replace(/\/$/, "");
      const res = await fetch(`${baseUrl}/v1/scrape`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${firecrawlKey}`,
        },
        body: JSON.stringify({
          url: article.canonicalUrl,
          formats: ["markdown"],
          onlyMainContent: true,
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (res.ok) {
        const json = (await res.json()) as {
          success?: boolean;
          data?: { markdown?: string };
        };
        const md = json.data?.markdown;
        if (md && md.length > 100) {
          const cleaned = cleanPublisherBoilerplate(sanitizePlainText(md, 8000));
          await db
            .update(rawArticles)
            .set({
              extractedContent: cleaned,
              extractionMethod: "firecrawl",
            })
            .where(eq(rawArticles.id, rawArticleId));
          return cleaned;
        }
      }
    }

    // Direct lightweight fallback
    const res = await fetch(article.canonicalUrl, {
      headers: {
        "User-Agent": "tageslage-news-bot/1.0 (+personal-reader)",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(7000),
    });

    if (res.ok) {
      const html = await res.text();
      const cleaned = cleanPublisherBoilerplate(sanitizePlainText(html, 6000));
      if (cleaned.length > article.summarySnippet.length) {
        await db
          .update(rawArticles)
          .set({
            extractedContent: cleaned,
            extractionMethod: "fetch",
          })
          .where(eq(rawArticles.id, rawArticleId));
        return cleaned;
      }
    }
  } catch {
    // Graceful fallback to RSS snippet
  }

  return article.summarySnippet || article.title;
}
