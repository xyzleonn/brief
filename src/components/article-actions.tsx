"use client";

import { useEffect, useState } from "react";
import { Bookmark, Check, Share2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function ArticleActions({
  articleId,
  headline,
  initialBookmarked,
}: {
  articleId: number;
  headline: string;
  initialBookmarked: boolean;
}) {
  const [bookmarked, setBookmarked] = useState(initialBookmarked);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    // Mark article as read after short reading dwell
    const timer = setTimeout(() => {
      fetch(`/api/articles/${articleId}/read`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ readProgress: 100 }),
      }).catch(() => null);
    }, 1500);
    return () => clearTimeout(timer);
  }, [articleId]);

  async function toggleBookmark() {
    const prev = bookmarked;
    setBookmarked(!prev);
    try {
      const res = await fetch(`/api/articles/${articleId}/bookmark`, {
        method: "POST",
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
