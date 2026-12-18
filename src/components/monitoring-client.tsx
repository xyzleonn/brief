"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MonitoringTopicCard {
  id: number;
  title: string;
  instructions: string;
  status: "active" | "paused" | "archived";
  isDefault: boolean;
  lastChangedLabel: string;
  lastCheckedLabel: string;
  eventCount: number;
}

export function MonitoringClient({
  topics,
  isGuest = false,
}: {
  topics: MonitoringTopicCard[];
  isGuest?: boolean;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [filter, setFilter] = useState<"all" | "active" | "paused" | "archived">(
    "all",
  );

  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [keywords, setKeywords] = useState("");
  const [preferredSources, setPreferredSources] = useState("");
  const [frequency, setFrequency] = useState(360);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = topics.filter((t) =>
    filter === "all" ? true : t.status === filter,
  );

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/monitoring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          instructions: instructions.trim(),
          checkFrequencyMinutes: frequency,
          keywords: keywords
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          preferredSources: preferredSources
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Speichern fehlgeschlagen.");
        return;
      }
      setTitle("");
      setInstructions("");
      setKeywords("");
      setPreferredSources("");
      dialogRef.current?.close();
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Langzeit-Beobachtung
          </p>
          <h1 className="mt-1 font-editorial text-3xl font-medium tracking-tight">
            Monitoring
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Verfolgt laufende Entwicklungen und benachrichtigt nur bei
            verifizierten Änderungen.
          </p>
        </div>

        {isGuest ? (
          <Link
            href="/konto"
            className="inline-flex shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-md bg-[var(--accent-ink)] px-3.5 py-2 text-xs font-medium text-[var(--accent-ink-fg)] transition-opacity hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Mit Sync-Token anlegen</span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => dialogRef.current?.showModal()}
            className="inline-flex shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-md bg-[var(--accent-ink)] px-3.5 py-2 text-xs font-medium text-[var(--accent-ink-fg)] transition-opacity hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Neues Thema</span>
          </button>
        )}
      </header>

      {/* Status Filter */}
      <div className="flex gap-4 border-b border-[var(--border-hairline)] pb-2 text-xs font-medium">
        {(
          [
            { id: "all", label: "Alle" },
            { id: "active", label: "Aktiv" },
            { id: "paused", label: "Pausiert" },
            { id: "archived", label: "Archiviert" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={cn(
              "pb-1 border-b-2 transition-colors",
              filter === tab.id
                ? "border-[var(--text-primary)] text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Topic List */}
      <div className="divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        {filtered.length === 0 ? (
          <div className="p-8 text-center">
            {isGuest && topics.length === 0 ? (
              <div className="mx-auto max-w-md space-y-3">
                <p className="font-editorial text-lg font-medium text-[var(--text-primary)]">
                  Persönliche Themen-Beobachtung
                </p>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Mit einem kostenlosen Sync-Token kannst du laufende Gesetze,
                  Verfahren oder Produkte gezielt beobachten lassen und wirst
                  nur bei verifizierten Änderungen informiert.
                </p>
                <Link
                  href="/konto"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-ink)] px-3.5 py-2 text-xs font-medium text-[var(--accent-ink-fg)] hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Sync-Token erstellen</span>
                </Link>
              </div>
            ) : (
              <p className="text-sm text-[var(--text-secondary)]">
                Keine Themen in dieser Ansicht.
              </p>
            )}
          </div>
        ) : (
          filtered.map((t) => (
            <Link
              key={t.id}
              href={`/monitoring/${t.id}`}
              className="block p-5 transition-colors hover:bg-[var(--bg-subtle)]/50"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      t.status === "active"
                        ? "bg-[var(--status-new)]"
                        : t.status === "paused"
                          ? "bg-[var(--status-update)]"
                          : "bg-[var(--text-muted)]",
                    )}
                  />
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {t.status === "active"
                      ? "Aktiv"
                      : t.status === "paused"
                        ? "Pausiert"
                        : "Archiviert"}
                  </span>
                  {t.isDefault && (
                    <span className="rounded border border-[var(--border-hairline)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                      Standard
                    </span>
                  )}
                </div>

                <span className="tabular-nums text-xs text-[var(--text-muted)]">
                  Letzte Änderung: {t.lastChangedLabel}
                </span>
              </div>

              <h2 className="mt-2 font-editorial text-xl font-medium tracking-tight">
                {t.title}
              </h2>
              <p className="mt-1 line-clamp-2 text-sm text-[var(--text-secondary)]">
                {t.instructions}
              </p>

              <div className="mt-3 flex items-center gap-4 text-xs text-[var(--text-muted)] tabular-nums">
                <span>
                  {t.eventCount === 1
                    ? "1 dokumentiertes Ereignis"
                    : `${t.eventCount} dokumentierte Ereignisse`}
                </span>
                <span>·</span>
                <span>Zuletzt geprüft: {t.lastCheckedLabel}</span>
              </div>
            </Link>
          ))
        )}
      </div>

      {/* Native <dialog> Modal for New Topic */}
      <dialog
        ref={dialogRef}
        aria-labelledby="new-topic-title"
        className="m-auto w-[min(92vw,34rem)] rounded-lg p-6 shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
          <h2 id="new-topic-title" className="font-editorial text-xl font-medium">
            Neues Monitoring-Thema
          </h2>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Dialog schließen"
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="topic-title"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Titel
            </label>
            <input
              id="topic-title"
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="z. B. EU AI Act Umsetzung in Deutschland"
              className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none focus:border-[var(--text-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="topic-instructions"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Recherche-Anweisungen (natürliche Sprache)
            </label>
            <textarea
              id="topic-instructions"
              required
              rows={4}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Welche Dokumente, Entscheidungen oder Stellungnahmen sollen verfolgt werden?"
              className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none focus:border-[var(--text-primary)]"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="topic-keywords"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Schlagworte (kommagetrennt)
              </label>
              <input
                id="topic-keywords"
                type="text"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder="AI Act, Bundesnetzagentur"
                className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none focus:border-[var(--text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="topic-freq"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Prüfintervall
              </label>
              <select
                id="topic-freq"
                value={frequency}
                onChange={(e) => setFrequency(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              >
                <option value={60}>Stündlich</option>
                <option value={360}>Alle 6 Stunden</option>
                <option value={720}>Alle 12 Stunden</option>
                <option value={1440}>Täglich</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="topic-sources"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Bevorzugte Domains (optional, kommagetrennt)
            </label>
            <input
              id="topic-sources"
              type="text"
              value={preferredSources}
              onChange={(e) => setPreferredSources(e.target.value)}
              placeholder="bundestag.de, heise.de"
              className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none focus:border-[var(--text-primary)]"
            />
          </div>

          {error && (
            <p className="text-xs text-[var(--status-alert)]">{error}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded-md border border-[var(--border-hairline)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-[var(--accent-ink)] px-4 py-2 text-xs font-medium text-[var(--accent-ink-fg)] disabled:opacity-50"
            >
              {submitting ? "Speichere …" : "Thema anlegen"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
