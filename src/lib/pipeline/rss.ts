import crypto from "node:crypto";
import { XMLParser } from "fast-xml-parser";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { rawArticles, sources } from "@/db/schema";
import { assertSafeExternalUrl, hashUrl, normalizeUrl, safeFetchText } from "@/lib/security/ssrf";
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
        headers: { "User-Agent": FEED_USER_AGENT },
        redirect: "manual",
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

const MAX_FEED_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const FEED_CONCURRENCY = 4;
// ~4 subrequests per source (robots, feed, insert, update); keeps one run under the
// 50-subrequest Workers Free limit. Least recently fetched sources go first.
const MAX_SOURCES_PER_RUN = 8;
const FEED_USER_AGENT = "tageslage-news-bot/1.0 (+personal-reader)";

/**
 * Fetches a feed with manual redirect handling (each hop is SSRF-checked) and a hard
 * size cap, so a hostile or broken feed cannot exhaust memory.
 */
interface FeedFetchResult {
  notModified: boolean;
  text: string;
  etag: string | null;
  lastModified: string | null;
}

async function fetchFeedText(
  feedUrl: string,
  validators: { etag?: string | null; lastModified?: string | null } = {},
): Promise<FeedFetchResult> {
  const res = await safeFetchText(feedUrl, {
    headers: {
      "User-Agent": FEED_USER_AGENT,
      Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
      ...(validators.etag ? { "If-None-Match": validators.etag } : {}),
      ...(validators.lastModified
        ? { "If-Modified-Since": validators.lastModified }
        : {}),
    },
    timeoutMs: 8000,
    maxBytes: MAX_FEED_BYTES,
    maxRedirects: MAX_REDIRECTS,
  });

  if (res.notModified) {
    return {
      notModified: true,
      text: "",
      etag: res.etag ?? validators.etag ?? null,
      lastModified: res.lastModified ?? validators.lastModified ?? null,
    };
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  return {
    notModified: false,
    text: res.text,
    etag: res.etag,
    lastModified: res.lastModified,
  };
}

/** Exponential backoff for sources that keep failing (0 = fetch now). */
export function sourceBackoffMs(errorCount: number): number {
  if (errorCount < 3) return 0;
  return Math.min(24 * 3600_000, 15 * 60_000 * 2 ** (errorCount - 3));
}

async function runPool<T>(items: T[], size: number, worker: (item: T) => Promise<void>) {
  let next = 0;
  const runners = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++];
      await worker(item);
    }
  });
  await Promise.all(runners);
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

const AD_OR_PAYWALL_TITLE_RE =
  /^(?:anzeige|werbung|heise-?angebot|deal|deals|sponsored|partnerangebot|advertorial)\s*[:|\-–—]|^(?:heise\+|golem\s*plus)\s*[|:\-–—]/i;

export function isSponsoredOrPaywallTitle(title: string): boolean {
  return AD_OR_PAYWALL_TITLE_RE.test(title.trim());
}

export function cleanFeedSummary(rawText: string, maxLength = 480): string {
  const cleaned = sanitizePlainText(rawText, maxLength * 2)
    .replace(/https?:\/\/\S+\.(?:mp4|webm|m3u8|jpg|jpeg|png|webp)\S*/gi, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\s*\([^)]{1,45},\s*[^)]{1,45}\)\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= maxLength) return cleaned;
  const cut = cleaned.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 120 ? cut.slice(0, lastSpace) : cut).trim()} …`;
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
      if (!title || !link || isSponsoredOrPaywallTitle(title)) continue;
      const pubStr = extractText(raw.pubDate || raw["dc:date"]);
      const pubDate = pubStr ? new Date(pubStr) : null;
      const validDate =
        pubDate && !Number.isNaN(pubDate.getTime()) ? pubDate : null;
      // Prefer concise <description> over full WordPress <content:encoded> HTML dumps
      const desc = cleanFeedSummary(
        extractText(raw.description || raw["content:encoded"]),
        480,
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
      if (!title || !link || isSponsoredOrPaywallTitle(title)) continue;
      const pubStr = extractText(raw.updated || raw.published);
      const pubDate = pubStr ? new Date(pubStr) : null;
      const validDate =
        pubDate && !Number.isNaN(pubDate.getTime()) ? pubDate : null;
      const desc = cleanFeedSummary(
        extractText(raw.summary || raw.content),
        480,
      );
      const enclosureLink = links.find(
        (l) =>
          l?.["@_rel"] === "enclosure" &&
          typeof l?.["@_type"] === "string" &&
          String(l["@_type"]).startsWith("image/"),
      );
      const media = raw["media:content"] as Record<string, unknown> | undefined;
      const imageUrl =
        (typeof enclosureLink?.["@_href"] === "string"
          ? enclosureLink["@_href"]
          : null) ||
        (typeof media?.["@_url"] === "string" ? media["@_url"] : null);

      items.push({
        title,
        link,
        publishedAt: validDate,
        summary: desc,
        author: sanitizePlainText(
          extractText((raw.author as Record<string, unknown> | undefined)?.name),
          120,
        ) || null,
        imageUrl,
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

  const hostChecks = new Map<string, Promise<boolean>>();
  const isSafeItemUrl = (link: string): Promise<boolean> => {
    let key: string;
    try {
      const parsed = new URL(link);
      key = `${parsed.protocol}//${parsed.host}`;
    } catch {
      return Promise.resolve(false);
    }
    let check = hostChecks.get(key);
    if (!check) {
      check = assertSafeExternalUrl(link).then(
        () => true,
        () => false,
      );
      hostChecks.set(key, check);
    }
    return check;
  };

  const processSource = async (src: (typeof activeSources)[number]) => {
    const sourceStart = Date.now();
    console.log(`[tageslage.rss] Quelle ${src.id} (${src.name}) gestartet`);
    const backoff = sourceBackoffMs(src.errorCount);
    if (
      backoff > 0 &&
      src.lastFetchedAt &&
      Date.now() - src.lastFetchedAt.getTime() < backoff
    ) {
      return;
    }
    try {
      if (src.respectRobots) {
        const allowed = await isAllowedByRobots(src.feedUrl);
        if (!allowed) return;
      }

      const feed = await fetchFeedText(src.feedUrl, {
        etag: src.etag,
        lastModified: src.lastModified,
      });
      if (feed.notModified) {
        await db
          .update(sources)
          .set({ lastFetchedAt: new Date(), lastError: null, errorCount: 0 })
          .where(eq(sources.id, src.id));
        return;
      }
      const parsedItems = parseFeedXml(feed.text).slice(0, limitPerSource);

      // One multi-row insert per source: every DB query is an HTTP subrequest on
      // Workers (50 per invocation on the Free plan), so per-item inserts exhaust it.
      const rows: (typeof rawArticles.$inferInsert)[] = [];
      for (const item of parsedItems) {
        try {
          if (!(await isSafeItemUrl(item.link))) continue;
          const canonicalUrl = normalizeUrl(item.link);
          rows.push({
            sourceId: src.id,
            canonicalUrl,
            urlHash: hashUrl(canonicalUrl),
            title: item.title,
            author: item.author,
            publishedAt: item.publishedAt ?? new Date(),
            summarySnippet: item.summary,
            extractedContent: item.summary,
            imageUrl: item.imageUrl,
            language: src.language,
            contentHash: crypto
              .createHash("sha256")
              .update(`${item.title}\n${item.summary}`)
              .digest("hex"),
            extractionMethod: "rss",
          });
        } catch {
          // Skip invalid item URL
        }
      }
      if (rows.length > 0) {
        const inserted = await db
          .insert(rawArticles)
          .values(rows)
          .onConflictDoNothing({ target: rawArticles.canonicalUrl })
          .returning({ id: rawArticles.id });
        discovered += inserted.length;
        deduplicated += rows.length - inserted.length;
      }

      await db
        .update(sources)
        .set({
          lastFetchedAt: new Date(),
          lastError: null,
          errorCount: 0,
          etag: feed.etag,
          lastModified: feed.lastModified,
        })
        .where(eq(sources.id, src.id));
      console.log(
        `[tageslage.rss] Quelle ${src.id} fertig in ${Date.now() - sourceStart} ms (${parsedItems.length} Einträge)`,
      );
    } catch (err) {
      errors += 1;
      const msg = err instanceof Error ? err.message : "Feed-Fehler";
      console.error(`[tageslage.rss] Quelle ${src.id} Fehler: ${msg}`, err instanceof Error ? err.cause : "");
      await db
        .update(sources)
        .set({
          lastFetchedAt: new Date(),
          lastError: msg.slice(0, 200),
          errorCount: src.errorCount + 1,
        })
        .where(eq(sources.id, src.id));
    }
  };

  const queue = [...activeSources]
    .sort((a, b) => (a.lastFetchedAt?.getTime() ?? 0) - (b.lastFetchedAt?.getTime() ?? 0))
    .slice(0, MAX_SOURCES_PER_RUN);
  await runPool(queue, FEED_CONCURRENCY, processSource);

  return { discovered, deduplicated, errors };
}
