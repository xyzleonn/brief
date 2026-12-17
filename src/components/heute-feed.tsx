"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, RefreshCw, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

export interface BriefingArticleCard {
  id: number;
  slug: string;
  headline: string;
  categorySlug: string;
  categoryName: string;
  summary: string;
  readingTimeMinutes: number;
  isUpdate: boolean;
  isDemo: boolean;
  publishedAtLabel: string;
  sourceCount: number;
  isRead: boolean;
}

export interface MonitoringStripItem {
  id: number;
  title: string;
  lastEventTitle: string | null;
  lastChangedLabel: string;
}

interface HeuteFeedProps {
  dateLabel: string;
  greeting: string;
  morningTime: string;
  eveningTime: string;
  initialEdition: "morning" | "evening";
  morningBriefing: {
    id: number;
    isDemo: boolean;
    introSummary: string;
    articles: BriefingArticleCard[];
  } | null;
  eveningBriefing: {
    id: number;
    isDemo: boolean;
    introSummary: string;
    articles: BriefingArticleCard[];
  } | null;
  categories: Array<{ slug: string; name: string }>;
  monitoringItems: MonitoringStripItem[];
}

export function HeuteFeed({
  dateLabel,
  greeting,
  morningTime,
  eveningTime,
  initialEdition,
  morningBriefing,
  eveningBriefing,
  categories,
  monitoringItems,
}: HeuteFeedProps) {
  const router = useRouter();
  const [edition, setEdition] = useState<"morning" | "evening">(initialEdition);
  const [selectedCategory, setSelectedCategory] = useState<string>("alle");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const activeBriefing =
    edition === "morning" ? morningBriefing : eveningBriefing;

  const articles = activeBriefing?.articles ?? [];
  const filteredArticles = useMemo(() => {
    if (selectedCategory === "alle") return articles;
    return articles.filter((a) => a.categorySlug === selectedCategory);
  }, [articles, selectedCategory]);

  const readCount = articles.filter((a) => a.isRead).length;
  const totalCount = articles.length;
  const progressPct =
    totalCount > 0 ? Math.round((readCount / totalCount) * 100) : 0;

  const featured = filteredArticles[0] ?? null;
  const remaining = filteredArticles.slice(1);

  async function handleGenerate() {
    setGenerating(true);
    setGenError(null);
    try {
      const res = await fetch("/api/briefings/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ edition, force: true }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setGenError(data.error || "Generierung fehlgeschlagen.");
        return;
      }
      router.refresh();
    } catch {
      setGenError("Netzwerkfehler bei der Briefing-Generierung.");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Editorial Header */}
      <header className="space-y-5 border-b border-[var(--border-hairline)] pb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
              {dateLabel}
            </p>
            <h1 className="mt-1.5 font-editorial text-3xl font-medium tracking-tight sm:text-4xl">
              {greeting}
            </h1>
          </div>

          {/* Morning / Evening Segmented Toggle */}
          <div
            role="tablist"
            aria-label="Briefing-Ausgabe"
            className="inline-flex self-start rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={edition === "morning"}
              onClick={() => setEdition("morning")}
              className={cn(
                "tabular-nums rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                edition === "morning"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              )}
            >
              Morgen ({morningTime})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={edition === "evening"}
              onClick={() => setEdition("evening")}
              className={cn(
                "tabular-nums rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                edition === "evening"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              )}
            >
              Abend ({eveningTime})
            </button>
          </div>
        </div>

        {/* Reading Progress Bar + Generate Trigger */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 items-center gap-3">
            <div className="h-1.5 w-36 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                className="h-full bg-[var(--accent-ink)] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="tabular-nums text-xs text-[var(--text-secondary)]">
              {readCount} von {totalCount} gelesen
            </span>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="inline-flex items-center gap-1.5 self-start rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-50"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", generating && "animate-spin")}
            />
            <span>
              {generating ? "Recherchiere Quellen …" : "Jetzt aktualisieren"}
            </span>
          </button>
        </div>

        {genError && (
          <p className="text-xs text-[var(--status-alert)]">{genError}</p>
        )}

        {/* Demo / Preview Banner */}
        {activeBriefing?.isDemo && (
          <div className="flex flex-col gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-update)]" />
              <span>
                <strong className="font-medium text-[var(--text-primary)]">
                  Vorschau-Ausgabe:
                </strong>{" "}
                Noch kein Live-Briefing für heute generiert. Klicke auf „Jetzt
                aktualisieren“, um echte RSS- und Web-Quellen abzurufen.
              </span>
            </div>
          </div>
        )}
      </header>

      {/* Horizontal Category Filter Strip */}
      <div className="no-scrollbar flex items-center gap-5 overflow-x-auto border-b border-[var(--border-hairline)] pb-2.5">
        <button
          type="button"
          onClick={() => setSelectedCategory("alle")}
          className={cn(
            "shrink-0 pb-1 text-xs font-medium transition-colors border-b-2",
            selectedCategory === "alle"
              ? "border-[var(--text-primary)] text-[var(--text-primary)]"
              : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]",
          )}
        >
          Alle Themen
        </button>
        {categories.map((cat) => (
          <button
            key={cat.slug}
            type="button"
            onClick={() => setSelectedCategory(cat.slug)}
            className={cn(
              "shrink-0 pb-1 text-xs font-medium transition-colors border-b-2",
              selectedCategory === cat.slug
                ? "border-[var(--text-primary)] text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]",
            )}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Empty State */}
      {!featured ? (
        <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
          <p className="font-editorial text-xl font-medium">
            {activeBriefing
              ? "Keine Meldungen in dieser Kategorie"
              : `Noch kein ${edition === "morning" ? "Morgen" : "Abend"}-Briefing für heute`}
          </p>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            {activeBriefing
              ? "Wähle „Alle Themen“ oder aktualisiere das Briefing über den Button oben."
              : "Das Abend-Briefing erscheint planmäßig um 20:00 Uhr oder lässt sich jederzeit manuell anstoßen."}
          </p>
        </section>
      ) : (
        <>
          {/* Featured Top Story */}
          <article className="border-b border-[var(--border-hairline)] pb-8">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-primary)]">
                {featured.categoryName}
              </span>
              <span>·</span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 font-medium",
                  featured.isUpdate
                    ? "text-[var(--status-update)]"
                    : "text-[var(--status-new)]",
                )}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {featured.isUpdate ? "Update" : "Neu"}
              </span>
              <span>·</span>
              <span className="tabular-nums">
                {featured.readingTimeMinutes} Min. Lesezeit
              </span>
              <span>·</span>
              <span className="tabular-nums">{featured.publishedAtLabel}</span>
              <span>·</span>
              <span className="tabular-nums">
                {featured.sourceCount} Quellen
              </span>
              {featured.isRead && (
                <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                  · <CheckCircle2 className="h-3 w-3" /> Gelesen
                </span>
              )}
            </div>

            <Link href={`/artikel/${featured.slug}`} className="group block mt-3">
              <h2 className="font-editorial text-2xl font-medium leading-[1.2] tracking-tight group-hover:underline decoration-1 underline-offset-4 sm:text-3xl">
                {featured.headline}
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-[var(--text-secondary)]">
                {featured.summary}
              </p>
            </Link>
          </article>

          {/* Remaining Briefing Articles */}
          {remaining.length > 0 && (
            <section aria-label="Weitere Meldungen" className="divide-y divide-[var(--border-hairline)]">
              {remaining.map((article) => (
                <article key={article.id} className="py-5 first:pt-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">
                      {article.categoryName}
                    </span>
                    <span>·</span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 font-medium",
                        article.isUpdate
                          ? "text-[var(--status-update)]"
                          : "text-[var(--status-new)]",
                      )}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      {article.isUpdate ? "Update" : "Neu"}
                    </span>
                    <span>·</span>
                    <span className="tabular-nums">
                      {article.readingTimeMinutes} Min.
                    </span>
                    <span>·</span>
                    <span className="tabular-nums">
                      {article.sourceCount} Quellen
                    </span>
                    {article.isRead && (
                      <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                        · <CheckCircle2 className="h-3 w-3" /> Gelesen
                      </span>
                    )}
                  </div>

                  <Link
                    href={`/artikel/${article.slug}`}
                    className="group mt-2 block"
                  >
                    <h3 className="font-editorial text-xl font-medium leading-snug tracking-tight group-hover:underline decoration-1 underline-offset-4">
                      {article.headline}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                      {article.summary}
                    </p>
                  </Link>
                </article>
              ))}
            </section>
          )}
        </>
      )}

      {/* Latest Monitored Developments Strip */}
      {monitoringItems.length > 0 && (
        <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Aktives Themen-Monitoring
            </h2>
            <Link
              href="/monitoring"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <span>Alle Themen</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="mt-3 divide-y divide-[var(--border-hairline)]">
            {monitoringItems.map((item) => (
              <Link
                key={item.id}
                href={`/monitoring/${item.id}`}
                className="flex flex-col gap-1 py-3 first:pt-1 last:pb-0 hover:opacity-80 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    {item.title}
                  </p>
                  {item.lastEventTitle && (
                    <p className="text-xs text-[var(--text-secondary)]">
                      {item.lastEventTitle}
                    </p>
                  )}
                </div>
                <span className="tabular-nums shrink-0 text-xs text-[var(--text-muted)]">
                  {item.lastChangedLabel}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
