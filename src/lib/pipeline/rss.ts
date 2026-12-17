import crypto from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { rawArticles, sources } from "@/db/schema";
import { assertSafeExternalUrl, hashUrl, normalizeUrl } from "@/lib/security/ssrf";
import { sanitizePlainText } from "@/lib/utils";

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  trimValues: true,
});

const robotsCache = new Map<string, { disallow: string[]; fetchedAt: number }>();

export async function isAllowedByRobots(urlStr: string): Promise<boolean> {
  try {
    const url = new URL(urlStr);
    const origin = url.origin;
    const cached = robotsCache.get(origin);
    let disallow: string[] = [];

    if (cached && Date.now() - cached.fetchedAt < 3600_000) {
      disallow = cached.disallow;
    } else {
      const robotsUrl = `${origin}/robots.txt`;
      await assertSafeExternalUrl(robotsUrl);
      const res = await fetch(robotsUrl, {
        headers: { "User-Agent": "brief-news-bot/1.0 (+personal-reader)" },
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const text = await res.text();
        let inWildcard = false;
        for (const rawLine of text.split(/\r?\n/)) {
          const line = rawLine.split("#")[0].trim();
          if (!line) continue;
          const lower = line.toLowerCase();
          if (lower.startsWith("user-agent:")) {
            const agent = line.slice(11).trim();
            inWildcard = agent === "*";
          } else if (inWildcard && lower.startsWith("disallow:")) {
            const rule = line.slice(9).trim();
            if (rule) disallow.push(rule);
          }
        }
      }
      robotsCache.set(origin, { disallow, fetchedAt: Date.now() });
    }

    const path = url.pathname || "/";
    return !disallow.some((rule) => rule === "/" || path.startsWith(rule));
  } catch {
    return true;
  }
}

interface ParsedFeedItem {
  title: string;
  link: string;
  publishedAt: Date | null;
  summary: string;
  author: string | null;
  imageUrl: string | null;
}

function asArray<T>(val: T | T[] | undefined): T[] {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function extractText(val: unknown): string {
  if (typeof val === "string") return val;
  if (typeof val === "number") return String(val);
  if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if (typeof obj["#text"] === "string") return obj["#text"];
    if (typeof obj["@_href"] === "string") return obj["@_href"];
  }
  return "";
}

export function parseFeedXml(xml: string): ParsedFeedItem[] {
  const parsed = xmlParser.parse(xml) as Record<string, unknown>;
  const items: ParsedFeedItem[] = [];

  // RSS 2.0
  const rss = parsed.rss as Record<string, unknown> | undefined;
  const channel = rss?.channel as Record<string, unknown> | undefined;
  if (channel?.item) {
    for (const raw of asArray(channel.item as Record<string, unknown>[])) {
      const title = sanitizePlainText(extractText(raw.title), 300);
      const link = extractText(raw.link).trim();
      if (!title || !link || /^anzeige\s*:/i.test(title)) continue;
      const pubStr = extractText(raw.pubDate || raw["dc:date"]);
      const pubDate = pubStr ? new Date(pubStr) : null;
      const validDate =
        pubDate && !Number.isNaN(pubDate.getTime()) ? pubDate : null;
      const desc = sanitizePlainText(
        extractText(raw["content:encoded"] || raw.description),
        3000,
      );
      const enclosure = raw.enclosure as Record<string, unknown> | undefined;
      const media = raw["media:content"] as Record<string, unknown> | undefined;
      const imageUrl =
        (typeof enclosure?.["@_url"] === "string" ? enclosure["@_url"] : null) ||
        (typeof media?.["@_url"] === "string" ? media["@_url"] : null);

      items.push({
        title,
        link,
        publishedAt: validDate,
        summary: desc,
        author: sanitizePlainText(extractText(raw["dc:creator"] || raw.author), 120) || null,
        imageUrl,
      });
    }
    return items;
  }

  // Atom
  const feed = parsed.feed as Record<string, unknown> | undefined;
  if (feed?.entry) {
    for (const raw of asArray(feed.entry as Record<string, unknown>[])) {
      const title = sanitizePlainText(extractText(raw.title), 300);
      const links = asArray(raw.link as Record<string, unknown>[]);
      const altLink =
        links.find((l) => l?.["@_rel"] === "alternate" || !l?.["@_rel"])?.[
          "@_href"
        ] || extractText(raw.link);
      const link = typeof altLink === "string" ? altLink.trim() : "";
      if (!title || !link) continue;
      const pubStr = extractText(raw.updated || raw.published);
      const pubDate = pubStr ? new Date(pubStr) : null;
      const validDate =
        pubDate && !Number.isNaN(pubDate.getTime()) ? pubDate : null;
      const desc = sanitizePlainText(
        extractText(raw.summary || raw.content),
        3000,
      );
      items.push({
        title,
        link,
        publishedAt: validDate,
        summary: desc,
        author: sanitizePlainText(
          extractText((raw.author as Record<string, unknown> | undefined)?.name),
          120,
        ) || null,
        imageUrl: null,
      });
    }
  }

  return items;
}

export async function ingestRssSources(limitPerSource = 12): Promise<{
  discovered: number;
  deduplicated: number;
  errors: number;
}> {
  const activeSources = await db
    .select()
    .from(sources)
    .where(eq(sources.active, true));

  let discovered = 0;
  let deduplicated = 0;
  let errors = 0;

  for (const src of activeSources) {
    try {
      await assertSafeExternalUrl(src.feedUrl);
      if (src.respectRobots) {
        const allowed = await isAllowedByRobots(src.feedUrl);
        if (!allowed) continue;
      }

      const res = await fetch(src.feedUrl, {
        headers: {
          "User-Agent": "brief-news-bot/1.0 (+personal-reader)",
          Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const xml = await res.text();
      const parsedItems = parseFeedXml(xml).slice(0, limitPerSource);

      for (const item of parsedItems) {
        try {
          await assertSafeExternalUrl(item.link);
          const canonicalUrl = normalizeUrl(item.link);
          const urlHash = hashUrl(canonicalUrl);
          const contentHash = crypto
            .createHash("sha256")
            .update(`${item.title}\n${item.summary}`)
            .digest("hex");

          const inserted = await db
            .insert(rawArticles)
            .values({
              sourceId: src.id,
              canonicalUrl,
              urlHash,
              title: item.title,
              author: item.author,
              publishedAt: item.publishedAt ?? new Date(),
              summarySnippet: item.summary,
              extractedContent: item.summary,
              imageUrl: item.imageUrl,
              language: src.language,
              contentHash,
              extractionMethod: "rss",
            })
            .onConflictDoNothing({ target: rawArticles.canonicalUrl })
            .returning({ id: rawArticles.id });

          if (inserted.length > 0) {
            discovered += 1;
          } else {
            deduplicated += 1;
          }
        } catch {
          // Skip invalid item URL
        }
      }

      await db
        .update(sources)
        .set({
          lastFetchedAt: new Date(),
          lastError: null,
          errorCount: 0,
        })
        .where(eq(sources.id, src.id));
    } catch (err) {
      errors += 1;
      const msg = err instanceof Error ? err.message : "Feed-Fehler";
      await db
        .update(sources)
        .set({
          lastFetchedAt: new Date(),
          lastError: msg.slice(0, 200),
          errorCount: src.errorCount + 1,
        })
        .where(eq(sources.id, src.id));
    }
  }

  return { discovered, deduplicated, errors };
}
