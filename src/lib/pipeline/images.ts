import { eq, isNull, and } from "drizzle-orm";
import { db } from "@/db";
import { rawArticles } from "@/db/schema";
import { assertSafeExternalUrl, safeFetchText } from "@/lib/security/ssrf";

const IMAGE_EXT_RE = /\.(?:jpe?g|png|webp|avif|gif)(?:[?#]|$)/i;
const MAX_URL_LENGTH = 1000;

/** Returns a safe absolute https image URL, or null. Relative URLs need `base`. */
export function normalizeImageUrl(value: unknown, base?: string): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim().replace(/&amp;/g, "&");
  if (!raw || raw.length > MAX_URL_LENGTH) return null;
  try {
    const url = new URL(raw, base);
    if (url.protocol === "http:") url.protocol = "https:";
    if (url.protocol !== "https:") return null;
    if (/\.svg(?:[?#]|$)/i.test(url.pathname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function isImageNode(node: Record<string, unknown>): boolean {
  const type = String(node["@_type"] ?? "").toLowerCase();
  const medium = String(node["@_medium"] ?? "").toLowerCase();
  const url = String(node["@_url"] ?? node["@_href"] ?? "");
  if (type.startsWith("image/") || medium === "image") return true;
  // Untyped nodes count only when the URL looks like an image (not audio/video).
  return !type && !medium && IMAGE_EXT_RE.test(url);
}

function firstImgFromHtml(html: unknown): string | null {
  if (typeof html !== "string") return null;
  const match = html.match(/<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/i);
  return match ? match[1] : null;
}

/**
 * Picks the best image of one RSS/Atom item: media:content, media:thumbnail,
 * image enclosures, then the first <img> in the item HTML.
 */
export function pickFeedImage(raw: Record<string, unknown>): string | null {
  type Obj = Record<string, unknown>;
  const list = (v: unknown) => asArray(v as Obj | Obj[]).filter((n) => n && typeof n === "object");
  const nodes: { node: Obj; thumb: boolean }[] = [
    ...list(raw["media:content"]).map((node) => ({ node, thumb: false })),
    // media:thumbnail has no type/medium: it is an image by definition.
    ...list(raw["media:thumbnail"]).map((node) => ({ node, thumb: true })),
    ...list(raw.enclosure).map((node) => ({ node, thumb: false })),
    ...list(raw.link)
      .filter((l) => l["@_rel"] === "enclosure")
      .map((node) => ({ node, thumb: false })),
  ];

  for (const { node, thumb } of nodes) {
    if (!thumb && !isImageNode(node)) continue;
    const url = normalizeImageUrl(node["@_url"] ?? node["@_href"]);
    if (url) return url;
  }

  for (const key of ["content:encoded", "description", "content", "summary"]) {
    const field = raw[key];
    const html = typeof field === "string" ? field : (field as Record<string, unknown> | undefined)?.["#text"];
    const url = normalizeImageUrl(firstImgFromHtml(html));
    if (url) return url;
  }
  return null;
}

/** Reads og:image / twitter:image from page HTML. */
export function extractOgImage(html: string, pageUrl: string): string | null {
  const head = html.slice(0, 200_000);
  const metas = head.match(/<meta\b[^>]*>/gi) ?? [];
  const wanted = ["og:image:secure_url", "og:image", "twitter:image", "twitter:image:src"];
  const found = new Map<string, string>();
  for (const tag of metas) {
    const key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    const content = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1];
    if (key && content && wanted.includes(key) && !found.has(key)) found.set(key, content);
  }
  for (const key of wanted) {
    const url = normalizeImageUrl(found.get(key), pageUrl);
    if (url) return url;
  }
  return null;
}

const FAILED_TTL_MS = 30 * 60_000;
const MAX_FAILED_IMAGES = 300;
const failed = new Map<number, number>();

function markImageFailed(id: number) {
  if (failed.size >= MAX_FAILED_IMAGES) {
    const oldest = failed.keys().next().value;
    if (oldest !== undefined) failed.delete(oldest);
  }
  failed.set(id, Date.now());
}

/** Looks up the article page's og:image once and stores it. Never throws. */
export async function ensureArticleImage(
  id: number,
  canonicalUrl: string,
  current: string | null,
): Promise<string | null> {
  if (current) return current;
  const failedAt = failed.get(id);
  if (failedAt && Date.now() - failedAt < FAILED_TTL_MS) return null;
  try {
    await assertSafeExternalUrl(canonicalUrl);
    const res = await safeFetchText(canonicalUrl, {
      headers: {
        "User-Agent": "tageslage-news-bot/1.0 (+personal-reader)",
        Accept: "text/html,application/xhtml+xml",
      },
      timeoutMs: 4000,
      maxBytes: 400_000,
      maxRedirects: 3,
    });
    const image = res.ok && res.text ? extractOgImage(res.text, canonicalUrl) : null;
    if (!image) {
      markImageFailed(id);
      return null;
    }
    await db
      .update(rawArticles)
      .set({ imageUrl: image })
      .where(and(eq(rawArticles.id, id), isNull(rawArticles.imageUrl)));
    return image;
  } catch {
    markImageFailed(id);
    return null;
  }
}
