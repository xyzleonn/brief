"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";

export interface BookmarkedArticle {
  id: number;
  slug: string;
  headline: string;
  summary: string;
  categorySlug: string;
  categoryName: string;
  readingTimeMinutes: number;
  publishedLabel: string;
  isRead: boolean;
}

export function LesezeichenClient({
  articles,
  categories,
}: {
  articles: BookmarkedArticle[];
  categories: Array<{ slug: string; name: string }>;
}) {
  const [status, setStatus] = useState<"all" | "unread" | "read">("all");
  const [category, setCategory] = useState("alle");

  const filtered = useMemo(() => {
    return articles.filter((a) => {
      if (status === "unread" && a.isRead) return false;
      if (status === "read" && !a.isRead) return false;
      if (category !== "alle" && a.categorySlug !== category) return false;
      return true;
    });
  }, [articles, status, category]);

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
            Öffne einen Artikel und klicke auf „Merken“, um ihn hier abzulegen.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-hairline)]">
          {filtered.map((a) => (
            <article key={a.id} className="py-4 first:pt-0">
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <span className="font-medium text-[var(--text-primary)]">
                  {a.categoryName}
                </span>
                <span>·</span>
                <span className="tabular-nums">{a.readingTimeMinutes} Min.</span>
                <span>·</span>
                <span className="tabular-nums">{a.publishedLabel}</span>
                <span>·</span>
                <span>{a.isRead ? "Gelesen" : "Ungelesen"}</span>
              </div>
              <Link href={`/artikel/${a.slug}`} className="group mt-1.5 block">
                <h2 className="font-editorial text-xl font-medium group-hover:underline">
                  {a.headline}
                </h2>
                <p className="mt-1 line-clamp-2 text-sm text-[var(--text-secondary)]">
                  {a.summary}
                </p>
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
