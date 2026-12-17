"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DiscoverItem {
  id: string;
  kind: "briefing" | "raw";
  title: string;
  summary: string;
  categorySlug: string;
  categoryName: string;
  sourceName: string;
  publishedAtMs: number;
  publishedLabel: string;
  score: number;
  href: string;
  isExternal: boolean;
}

export function EntdeckenClient({
  items,
  categories,
  sourceNames,
  trendingTopics,
}: {
  items: DiscoverItem[];
  categories: Array<{ slug: string; name: string }>;
  sourceNames: string[];
  trendingTopics: string[];
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("alle");
  const [source, setSource] = useState("alle");
  const [sortBy, setSortBy] = useState<"relevanz" | "neueste">("relevanz");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((item) => {
        if (category !== "alle" && item.categorySlug !== category) return false;
        if (source !== "alle" && item.sourceName !== source) return false;
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q) ||
          item.sourceName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === "neueste") return b.publishedAtMs - a.publishedAtMs;
        return b.score - a.score;
      });
  }, [items, query, category, source, sortBy]);

  return (
    <div className="space-y-6">
      <header className="space-y-4 border-b border-[var(--border-hairline)] pb-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Recherche & Themenradar
            </p>
            <h1 className="mt-1 font-editorial text-3xl font-medium tracking-tight">
              Entdecken
            </h1>
          </div>
          <span className="tabular-nums text-xs text-[var(--text-muted)]">
            {filtered.length}{" "}
            {filtered.length === 1 ? "Meldung" : "Meldungen"}
          </span>
        </div>

        {/* Minimalist Search Bar with ⌘K */}
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Themen, Quellen oder Stichworte durchsuchen …"
            aria-label="Artikel durchsuchen"
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-2.5 pl-9 pr-14 text-sm outline-none transition-colors focus:border-[var(--text-primary)]"
          />
          <kbd className="pointer-events-none absolute right-3 hidden rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)] sm:inline-block">
            ⌘K
          </kbd>
        </div>

        {/* Trending Topics Strip */}
        {trendingTopics.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--text-muted)]">Aktuell:</span>
            {trendingTopics.map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => setQuery(topic)}
                className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {topic}
              </button>
            ))}
          </div>
        )}

        {/* Filter & Sort Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Kategorie filtern"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            >
              <option value="alle">Alle Kategorien</option>
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Quelle filtern"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            >
              <option value="alle">Alle Quellen</option>
              {sourceNames.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-xs">
            <button
              type="button"
              aria-pressed={sortBy === "relevanz"}
              onClick={() => setSortBy("relevanz")}
              className={cn(
                "rounded px-2.5 py-1 font-medium",
                sortBy === "relevanz"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]",
              )}
            >
              Relevanz
            </button>
            <button
              type="button"
              aria-pressed={sortBy === "neueste"}
              onClick={() => setSortBy("neueste")}
              className={cn(
                "rounded px-2.5 py-1 font-medium",
                sortBy === "neueste"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]",
              )}
            >
              Neueste
            </button>
          </div>
        </div>
      </header>

      {/* Feed */}
      {filtered.length === 0 ? (
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
          <p className="font-editorial text-lg">Keine passenden Meldungen gefunden</p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Passe Suchbegriff oder Filter an, oder aktualisiere das Briefing auf der Startseite.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-hairline)]">
          {filtered.map((item) => (
            <article key={item.id} className="py-4 first:pt-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                <span className="font-medium text-[var(--text-primary)]">
                  {item.sourceName}
                </span>
                <span>·</span>
                <span>{item.categoryName}</span>
                <span>·</span>
                <span className="tabular-nums">{item.publishedLabel}</span>
                {item.kind === "briefing" && (
                  <span className="rounded border border-[var(--border-hairline)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                    Briefing
                  </span>
                )}
              </div>

              {item.isExternal ? (
                <a
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group mt-1.5 flex items-start justify-between gap-3"
                >
                  <div>
                    <h2 className="font-editorial text-lg font-medium leading-snug group-hover:underline">
                      {item.title}
                    </h2>
                    {item.summary && (
                      <p className="mt-1 line-clamp-2 text-sm text-[var(--text-secondary)]">
                        {item.summary}
                      </p>
                    )}
                  </div>
                  <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                </a>
              ) : (
                <Link href={item.href} className="group mt-1.5 block">
                  <h2 className="font-editorial text-lg font-medium leading-snug group-hover:underline">
                    {item.title}
                  </h2>
                  {item.summary && (
                    <p className="mt-1 line-clamp-2 text-sm text-[var(--text-secondary)]">
                      {item.summary}
                    </p>
                  )}
                </Link>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
