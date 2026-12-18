"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  LOCAL_BOOKMARKS_KEY,
  type LocalBookmarkItem,
} from "./article-actions";

export interface BookmarkedArticle {
  id: number;
  kind: "briefing" | "live";
  key: string;
  href: string;
  headline: string;
  summary: string;
  categorySlug: string;
  categoryName: string;
  readingTimeMinutes: number;
  publishedLabel: string;
  isRead: boolean;
}

interface UnifiedBookmark {
  id?: number;
  kind?: "briefing" | "live";
  key: string;
  href: string;
  headline: string;
  summary: string;
  categorySlug: string;
  categoryName: string;
  readingTimeMinutes: number;
  publishedLabel: string;
  isRead: boolean;
  isLocal: boolean;
}

export function LesezeichenClient({
  isGuest = false,
  articles,
  categories,
}: {
  isGuest?: boolean;
  articles: BookmarkedArticle[];
  categories: Array<{ slug: string; name: string }>;
}) {
  const [status, setStatus] = useState<"all" | "unread" | "read">("all");
  const [category, setCategory] = useState("alle");
  const [removedServerKeys, setRemovedServerKeys] = useState<string[]>([]);
  const [localItems, setLocalItems] = useState<LocalBookmarkItem[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(LOCAL_BOOKMARKS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (Array.isArray(parsed)) setLocalItems(parsed as LocalBookmarkItem[]);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  function removeLocal(key: string) {
    const next = localItems.filter((i) => i.key !== key);
    setLocalItems(next);
    try {
      localStorage.setItem(LOCAL_BOOKMARKS_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }

  async function removeServer(item: UnifiedBookmark) {
    if (!item.id || !item.kind) return;
    setRemovedServerKeys((curr) => [...curr, item.key]);
    try {
      const res = await fetch(`/api/articles/${item.id}/bookmark`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: item.kind }),
      });
      if (!res.ok) {
        setRemovedServerKeys((curr) => curr.filter((k) => k !== item.key));
      }
    } catch {
      setRemovedServerKeys((curr) => curr.filter((k) => k !== item.key));
    }
  }

  const combined = useMemo<UnifiedBookmark[]>(() => {
    const removedSet = new Set(removedServerKeys);
    const serverEntries: UnifiedBookmark[] = articles
      .filter((a) => !removedSet.has(a.key))
      .map((a) => ({
        id: a.id,
        kind: a.kind,
        key: a.key,
        href: a.href,
        headline: a.headline,
        summary: a.summary,
        categorySlug: a.categorySlug,
        categoryName: a.categoryName,
        readingTimeMinutes: a.readingTimeMinutes,
        publishedLabel: a.publishedLabel,
        isRead: a.isRead,
        isLocal: false,
      }));

    const serverKeys = new Set(serverEntries.map((s) => s.key));
    const localEntries: UnifiedBookmark[] = localItems
      .filter((l) => !serverKeys.has(l.key))
      .map((l) => ({
        key: l.key,
        href: l.href,
        headline: l.headline,
        summary: l.summary,
        categorySlug: l.categorySlug,
        categoryName: l.categoryName,
        readingTimeMinutes: l.readingTimeMinutes,
        publishedLabel: l.publishedLabel,
        isRead: false,
        isLocal: true,
      }));

    return [...localEntries, ...serverEntries];
  }, [articles, removedServerKeys, localItems]);

  const filtered = useMemo(() => {
    return combined.filter((a) => {
      if (status === "unread" && a.isRead) return false;
      if (status === "read" && !a.isRead) return false;
      if (category !== "alle" && a.categorySlug !== category) return false;
      return true;
    });
  }, [combined, status, category]);

  return (
    <div className="space-y-6">
      <header className="space-y-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Gespeicherte Artikel
          </p>
          <h1 className="mt-1 font-editorial text-3xl font-medium tracking-tight">
            Lesezeichen
          </h1>
        </div>

        {isGuest && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs text-[var(--text-secondary)]">
            <span>
              Im Besucher-Modus werden Lesezeichen lokal in diesem Browser
              gespeichert.
            </span>
            <Link
              href="/konto"
              className="font-medium text-[var(--text-primary)] underline underline-offset-2"
            >
              Mit Sync-Token geräteübergreifend sichern
            </Link>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-xs">
            {(
              [
                { id: "all", label: "Alle" },
                { id: "unread", label: "Ungelesen" },
                { id: "read", label: "Gelesen" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={status === tab.id}
                onClick={() => setStatus(tab.id)}
                className={cn(
                  "rounded px-2.5 py-1 font-medium",
                  status === tab.id
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Kategorie filtern"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
          >
            <option value="alle">Alle Kategorien</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </header>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
          <p className="font-editorial text-lg">Keine gespeicherten Artikel</p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Öffne einen Artikel oder eine Live-Meldung und klicke auf „Merken“,
            um sie hier abzulegen.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-hairline)]">
          {filtered.map((a) => (
            <article key={a.key} className="py-4 first:pt-0">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-[var(--text-primary)]">
                    {a.categoryName}
                  </span>
                  <span>·</span>
                  <span className="tabular-nums">{a.readingTimeMinutes} Min.</span>
                  <span>·</span>
                  <span className="tabular-nums">{a.publishedLabel}</span>
                  <span>·</span>
                  <span>
                    {a.isLocal
                      ? "Lokal gespeichert"
                      : a.isRead
                        ? "Gelesen"
                        : "Ungelesen"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    a.isLocal ? removeLocal(a.key) : void removeServer(a)
                  }
                  aria-label="Lesezeichen entfernen"
                  className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--status-alert)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <Link href={a.href} className="group mt-1.5 block">
                <h2 className="font-editorial text-xl font-medium group-hover:underline">
                  {a.headline}
                </h2>
                {a.summary && (
                  <p className="mt-1 line-clamp-2 text-sm text-[var(--text-secondary)]">
                    {a.summary}
                  </p>
                )}
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
