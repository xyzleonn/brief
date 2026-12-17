import { eq } from "drizzle-orm";
import { db } from "@/db";
import { rawArticles } from "@/db/schema";
import { assertSafeExternalUrl, safeFetchText } from "@/lib/security/ssrf";
import { sanitizePlainText } from "@/lib/utils";
import { isAllowedByRobots } from "./rss";

const FAILED_EXTRACT_TTL_MS = 15 * 60_000;
const failedExtractions = new Map<number, number>();

const NAV_BOILERPLATE_RE =
  /zum inhalt zur navigation|\bclose menu\b|sendungen programm podcasts|audio-archiv|menü öffnen|deutschlandradio deutschlandfunk kultur/i;

/** True for cached text that is site navigation instead of article text (older extractor versions). */
export function looksLikeNavBoilerplate(text: string): boolean {
  return NAV_BOILERPLATE_RE.test(text);
}

function cleanPublisherBoilerplate(text: string): string {
  return text
    .replace(/\bvorlesen\b\s*/gi, "")
    .replace(/\bDruckansicht\b\s*/gi, "")
    .replace(/\d+\s+Kommentare?\s+lesen\s*/gi, "")
    .replace(/\(Bild:[^)]+\)\s*/gi, "")
    .replace(/\bLesezeit:\s*\d+\s*Min\.?\s*/gi, "")
    .replace(/\bInhaltsverzeichnis\b\s*/gi, "")
    .replace(/\bheise\+\s*\|\s*/gi, "")
    .replace(/https?:\/\/\S+\.(?:mp4|webm|m3u8|jpg|jpeg|png|webp)\S*/gi, "")
    .replace(/\s*\([^)]{1,45},\s*[^)]{1,45}\)\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts primary article body text from raw HTML while stripping navigation,
 * headers, footers, scripts, SVG, cookie banners and sidebars.
 */
export function extractMainTextFromHtml(html: string, maxLen = 6000): string {
  // Strip noisy non-article blocks first
  let stripped = html
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, " ")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ")
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, " ")
    .replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, " ")
    .replace(/<aside\b[^>]*>[\s\S]*?<\/aside>/gi, " ")
    .replace(/<form\b[^>]*>[\s\S]*?<\/form>/gi, " ")
    .replace(/<figure\b[^>]*>[\s\S]*?<\/figure>/gi, " ");

  // Prefer <article> or <main> region when present
  const articleMatch = stripped.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = !articleMatch
    ? stripped.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)
    : null;
  if (articleMatch?.[1] && articleMatch[1].length > 200) {
    stripped = articleMatch[1];
  } else if (mainMatch?.[1] && mainMatch[1].length > 200) {
    stripped = mainMatch[1];
  }

  // Extract substantial paragraphs to avoid leftover menu/breadcrumb fragments
  const paragraphs: string[] = [];
  const pRegex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let match: RegExpExecArray | null;
  while ((match = pRegex.exec(stripped)) !== null) {
    const plain = sanitizePlainText(match[1], 1200);
    if (
      plain.length >= 45 &&
      !/^(cookie|datenschutz|impressum|anzeige|werbung|jetzt abonnieren|mehr zum thema|lesen sie auch|kommentare?)\b/i.test(
        plain,
      )
    ) {
      paragraphs.push(plain);
    }
    if (paragraphs.join(" ").length >= maxLen) break;
  }

  const combined =
    paragraphs.length >= 2
      ? paragraphs.join(" ")
      : sanitizePlainText(stripped, maxLen);

  return cleanPublisherBoilerplate(combined).slice(0, maxLen).trim();
}

export interface PrefetchedRawArticle {
  id: number;
  title: string;
  canonicalUrl: string;
  summarySnippet: string;
  extractedContent: string;
  extractionMethod?: string;
}

/**
 * Extracts and caches full article text using Firecrawl (when configured)
 * or safe direct HTML-to-text fallback. Respects robots.txt, redirects,
 * byte caps and SSRF rules.
 */
export async function extractArticleContent(
  rawArticleId: number,
  prefetched?: PrefetchedRawArticle,
): Promise<string> {
  const article =
    prefetched ??
    (
      await db
        .select()
        .from(rawArticles)
        .where(eq(rawArticles.id, rawArticleId))
        .limit(1)
    )[0];

  if (!article) return "";

  // Return cached extraction if already substantial
  if (
    article.extractionMethod !== "rss" &&
    article.extractedContent.length > 400 &&
    !looksLikeNavBoilerplate(article.extractedContent)
  ) {
    return article.extractedContent;
  }

  // Avoid repeatedly hammering failing origins on every page view
  const failedAt = failedExtractions.get(rawArticleId);
  if (failedAt && Date.now() - failedAt < FAILED_EXTRACT_TTL_MS) {
    return article.summarySnippet || article.title;
  }

  try {
    await assertSafeExternalUrl(article.canonicalUrl);
    const allowed = await isAllowedByRobots(article.canonicalUrl);
    if (!allowed) return article.summarySnippet || article.title;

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
          const cleaned = cleanPublisherBoilerplate(sanitizePlainText(md, 6000));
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

    // Direct lightweight fallback with manual redirect validation + 1.5 MB byte cap
    const res = await safeFetchText(article.canonicalUrl, {
      headers: {
        "User-Agent": "tageslage-news-bot/1.0 (+personal-reader)",
        Accept: "text/html,application/xhtml+xml",
      },
      timeoutMs: 7000,
      maxBytes: 1_500_000,
      maxRedirects: 3,
    });

    if (res.ok && res.text) {
      // Respect paywall / noarchive hints where clearly declared
      const isPaywalled =
        /"isAccessibleForFree"\s*:\s*(false|"False"|"false")/i.test(res.text);
      if (isPaywalled) {
        failedExtractions.set(rawArticleId, Date.now());
        return article.summarySnippet || article.title;
      }

      const cleaned = extractMainTextFromHtml(res.text, 5000);
      if (cleaned.length > Math.max(180, article.summarySnippet.length)) {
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
    failedExtractions.set(rawArticleId, Date.now());
  } catch {
    failedExtractions.set(rawArticleId, Date.now());
  }

  return article.summarySnippet || article.title;
}
