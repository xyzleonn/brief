"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatGermanDateFromKey } from "@/lib/timezone";

export interface ArchiveBriefingItem {
  id: number;
  briefingDate: string;
  edition: "morning" | "evening";
  title: string;
  introSummary: string;
  totalReadingMinutes: number;
  isDemo: boolean;
  articles: Array<{
    id: number;
    slug: string;
    headline: string;
    categoryName: string;
    summary: string;
  }>;
}

export function ArchivClient({
  briefings,
}: {
  briefings: ArchiveBriefingItem[];
}) {
  const [editionFilter, setEditionFilter] = useState<
    "all" | "morning" | "evening"
  >("all");
  const [dateFilter, setDateFilter] = useState("");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return briefings.filter((b) => {
      if (editionFilter !== "all" && b.edition !== editionFilter) return false;
      if (dateFilter && b.briefingDate !== dateFilter) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.articles.some(
          (a) =>
            a.headline.toLowerCase().includes(q) ||
            a.summary.toLowerCase().includes(q),
        )
      );
    });
  }, [briefings, editionFilter, dateFilter, query]);

  return (
    <div className="space-y-6">
      <header className="space-y-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Ausgaben-Historie
          </p>
          <h1 className="mt-1 font-editorial text-3xl font-medium tracking-tight">
            Archiv
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Archiv durchsuchen …"
              aria-label="Archiv durchsuchen"
              className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-2 pl-9 pr-3 text-sm outline-none focus:border-[var(--text-primary)]"
            />
          </div>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Datum filtern"
            className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs tabular-nums"
          />

          <div className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-xs">
            {(
              [
                { id: "all", label: "Alle" },
                { id: "morning", label: "Morgen" },
                { id: "evening", label: "Abend" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={editionFilter === tab.id}
                onClick={() => setEditionFilter(tab.id)}
                className={cn(
                  "rounded px-2.5 py-1 font-medium",
                  editionFilter === tab.id
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-secondary)]">
          Keine archivierten Ausgaben für diese Filter gefunden.
        </div>
      ) : (
        <div className="space-y-6">
          {filtered.map((b) => (
            <section
              key={b.id}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                <div className="flex items-center gap-2">
                  <span className="tabular-nums text-xs font-medium text-[var(--text-muted)]">
                    {formatGermanDateFromKey(b.briefingDate)}
                  </span>
                  <span>·</span>
                  <span className="text-xs font-semibold uppercase tracking-wider">
                    {b.edition === "morning" ? "Morgen-Briefing" : "Abend-Briefing"}
                  </span>
                  {b.isDemo && (
                    <span className="rounded border border-[var(--border-hairline)] px-1.5 py-0.5 text-[10px] text-[var(--status-update)]">
                      Vorschau
                    </span>
                  )}
                </div>
                <span className="tabular-nums text-xs text-[var(--text-muted)]">
                  {b.articles.length} Artikel · {b.totalReadingMinutes} Min.
                </span>
              </div>

              <div className="mt-3 divide-y divide-[var(--border-hairline)]">
                {b.articles.map((art) => (
                  <Link
                    key={art.id}
                    href={`/artikel/${art.slug}`}
                    className="block py-3 first:pt-1 last:pb-0 hover:opacity-80"
                  >
                    <p className="text-xs font-medium text-[var(--text-muted)]">
                      {art.categoryName}
                    </p>
                    <h2 className="mt-0.5 font-editorial text-lg font-medium">
                      {art.headline}
                    </h2>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
