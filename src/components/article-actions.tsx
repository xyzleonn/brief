"use client";

import { useEffect, useState } from "react";
import { Bookmark, Check, Share2 } from "lucide-react";
import { cn } from "@/lib/utils";

export const LOCAL_BOOKMARKS_KEY = "tageslage_local_bookmarks";

export interface LocalBookmarkItem {
  key: string;
  href: string;
  headline: string;
  summary: string;
  categorySlug: string;
  categoryName: string;
  readingTimeMinutes: number;
  publishedLabel: string;
  savedAt: number;
}

function readLocalBookmarks(): LocalBookmarkItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalBookmarkItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalBookmarks(items: LocalBookmarkItem[]) {
  try {
    localStorage.setItem(LOCAL_BOOKMARKS_KEY, JSON.stringify(items.slice(0, 100)));
  } catch {
    // Ignore storage errors
  }
}

export function ArticleActions({
  articleId,
  headline,
  initialBookmarked,
  isGuest = false,
  kind = "briefing",
  localMeta,
}: {
  articleId: number;
  headline: string;
  initialBookmarked: boolean;
  isGuest?: boolean;
  kind?: "briefing" | "live";
  localMeta?: Omit<LocalBookmarkItem, "savedAt">;
}) {
  const [bookmarked, setBookmarked] = useState(initialBookmarked);
  const [copied, setCopied] = useState(false);

  const useLocalStorage = isGuest;
  const localKey = localMeta?.key ?? `${kind}-${articleId}`;

  useEffect(() => {
    if (!useLocalStorage) return;
    const list = readLocalBookmarks();
    // localStorage is only readable after hydration
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBookmarked(list.some((item) => item.key === localKey));
  }, [useLocalStorage, localKey]);

  useEffect(() => {
    // Only mark briefing articles as read for signed-in users (prevents guest 401 noise)
    if (isGuest || kind !== "briefing") return;
    const timer = setTimeout(() => {
      fetch(`/api/articles/${articleId}/read`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ readProgress: 100 }),
      }).catch(() => null);
    }, 1500);
    return () => clearTimeout(timer);
  }, [articleId, isGuest, kind]);

  async function toggleBookmark() {
    if (useLocalStorage) {
      const current = readLocalBookmarks();
      const exists = current.some((i) => i.key === localKey);
      if (exists) {
        writeLocalBookmarks(current.filter((i) => i.key !== localKey));
        setBookmarked(false);
      } else {
        const entry: LocalBookmarkItem = localMeta
          ? { ...localMeta, savedAt: Date.now() }
          : {
              key: localKey,
              href: window.location.pathname,
              headline,
              summary: "",
              categorySlug: "alle",
              categoryName: "Nachrichten",
              readingTimeMinutes: 2,
              publishedLabel: "Gespeichert",
              savedAt: Date.now(),
            };
        writeLocalBookmarks([entry, ...current]);
        setBookmarked(true);
      }
      return;
    }

    const prev = bookmarked;
    setBookmarked(!prev);
    try {
      const res = await fetch(`/api/articles/${articleId}/bookmark`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind }),
      });
      if (res.ok) {
        const data = (await res.json()) as { bookmarked: boolean };
        setBookmarked(data.bookmarked);
      } else {
        setBookmarked(prev);
      }
    } catch {
      setBookmarked(prev);
    }
  }

  async function handleShare() {
    const url = window.location.href;
    if (navigator.share) {
      await navigator.share({ title: headline, url }).catch(() => null);
      return;
    }
    await navigator.clipboard.writeText(url).catch(() => null);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={toggleBookmark}
        aria-pressed={bookmarked}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] px-2.5 py-1.5 text-xs font-medium transition-colors",
          bookmarked
            ? "bg-[var(--accent-ink)] text-[var(--accent-ink-fg)]"
            : "bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
        )}
      >
        <Bookmark
          className={cn("h-3.5 w-3.5", bookmarked && "fill-current")}
        />
        <span>{bookmarked ? "Gespeichert" : "Merken"}</span>
      </button>

      <button
        type="button"
        onClick={handleShare}
        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5" />
            <span>Link kopiert</span>
          </>
        ) : (
          <>
            <Share2 className="h-3.5 w-3.5" />
            <span>Teilen</span>
          </>
        )}
      </button>
    </div>
  );
}
