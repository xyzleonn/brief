"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Check, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PickerCategory {
  slug: string;
  name: string;
  description: string;
  enabled: boolean;
  priority: number;
}

const SUGGESTED_EXTRA_TOPICS = [
  {
    slug: "wissenschaft-klima",
    name: "Wissenschaft & Klima",
    description: "Forschung, Raumfahrt, Medizin und Klimapolitik.",
  },
  {
    slug: "cybersicherheit-netzpolitik",
    name: "Cybersicherheit & Netzpolitik",
    description: "Datenschutz, IT-Sicherheit, Gesetzgebung und Bürgerrechte.",
  },
  {
    slug: "sport-motorsport",
    name: "Sport & Motorsport",
    description: "Bundesliga, Champions League, Formel 1 und Großereignisse.",
  },
];

export function TopicPickerClient({
  initialCategories,
  initialLanguage,
  isGuest,
}: {
  initialCategories: PickerCategory[];
  initialLanguage: "all" | "de" | "en";
  isGuest: boolean;
}) {
  const router = useRouter();
  const [topics, setTopics] = useState<PickerCategory[]>(() => {
    const existingSlugs = new Set(initialCategories.map((c) => c.slug));
    const extras = SUGGESTED_EXTRA_TOPICS.filter(
      (e) => !existingSlugs.has(e.slug),
    ).map((e) => ({
      ...e,
      enabled: false,
      priority: 7,
    }));
    return [...initialCategories, ...extras];
  });
  const [language, setLanguage] = useState<"all" | "de" | "en">(initialLanguage);
  const [customTopic, setCustomTopic] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Hydrate previously saved guest selections from localStorage without overwriting them
  useEffect(() => {
    if (!isGuest) return;
    try {
      const raw = localStorage.getItem("tageslage_visitor_topics");
      if (raw) {
        const saved = JSON.parse(raw) as Array<{
          slug: string;
          name: string;
          priority?: number;
        }>;
        if (Array.isArray(saved) && saved.length > 0) {
          const savedSlugs = new Set(saved.map((s) => s.slug));
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setTopics((prev) => {
            const updated = prev.map((t) => ({
              ...t,
              enabled: savedSlugs.has(t.slug),
            }));
            const existingSlugs = new Set(updated.map((u) => u.slug));
            for (const s of saved) {
              if (!existingSlugs.has(s.slug)) {
                updated.push({
                  slug: s.slug,
                  name: s.name,
                  description: "Eigenes Wunsch-Thema",
                  enabled: true,
                  priority: s.priority ?? 8,
                });
              }
            }
            return updated;
          });
        }
      }
      const savedLang = localStorage.getItem("tageslage_visitor_lang");
      if (savedLang === "all" || savedLang === "de" || savedLang === "en") {
        setLanguage(savedLang);
      }
    } catch {
      // Ignore storage errors
    }
  }, [isGuest]);

  function toggleTopic(slug: string) {
    setTopics((prev) =>
      prev.map((t) => (t.slug === slug ? { ...t, enabled: !t.enabled } : t)),
    );
  }

  function addCustomTopic() {
    const name = customTopic.trim();
    if (!name) return;
    const slug = name
      .toLowerCase()
      .replace(/ä/g, "ae")
      .replace(/ö/g, "oe")
      .replace(/ü/g, "ue")
      .replace(/ß/g, "ss")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (!slug || topics.some((t) => t.slug === slug)) {
      setCustomTopic("");
      return;
    }
    setTopics((prev) => [
      ...prev,
      {
        slug,
        name,
        description: "Eigenes Wunsch-Thema",
        enabled: true,
        priority: 9,
      },
    ]);
    setCustomTopic("");
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const enabledTopics = topics.filter((t) => t.enabled);
      try {
        localStorage.setItem(
          "tageslage_visitor_topics",
          JSON.stringify(
            enabledTopics.map((t) => ({
              slug: t.slug,
              name: t.name,
              priority: t.priority,
            })),
          ),
        );
        localStorage.setItem("tageslage_visitor_lang", language);
      } catch {
        // Ignore storage errors
      }

      if (!isGuest) {
        const res = await fetch("/api/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            preferredLanguage: language,
            interests: topics.map((t, idx) => ({
              slug: t.slug,
              name: t.name,
              priority: t.priority,
              sortOrder: idx,
              enabled: t.enabled,
            })),
          }),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setError(data.error || "Einstellungen konnten nicht gespeichert werden.");
          return;
        }
      }

      router.push("/");
      router.refresh();
    } catch {
      setError("Verbindungsfehler beim Speichern.");
    } finally {
      setSaving(false);
    }
  }

  const selectedCount = topics.filter((t) => t.enabled).length;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-1.5 border-b border-[var(--border-hairline)] pb-4">
        <p className="text-xs font-medium text-[var(--text-muted)]">
          Personalisierung
        </p>
        <h1 className="font-editorial text-3xl font-medium tracking-tight">
          Worüber möchtest du informiert werden?
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Wähle deine Themenbereiche und füge eigene Stichworte hinzu. Dein
          24/7-Nachrichtenstrom passt sich sofort an.
        </p>
      </header>

      {/* Topic Grid */}
      <section className="grid gap-2.5 sm:grid-cols-2">
        {topics.map((topic) => (
          <button
            key={topic.slug}
            type="button"
            onClick={() => toggleTopic(topic.slug)}
            aria-pressed={topic.enabled}
            className={cn(
              "flex items-start justify-between gap-3 rounded-lg border p-3.5 text-left transition-colors",
              topic.enabled
                ? "border-[var(--text-primary)] bg-[var(--bg-surface)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-surface)]/50 hover:border-[var(--text-secondary)]",
            )}
          >
            <div>
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {topic.name}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                {topic.description}
              </p>
            </div>
            <span
              className={cn(
                "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                topic.enabled
                  ? "border-[var(--text-primary)] bg-[var(--accent-ink)] text-[var(--accent-ink-fg)]"
                  : "border-[var(--border-hairline)]",
              )}
            >
              {topic.enabled && <Check className="h-3 w-3" />}
            </span>
          </button>
        ))}
      </section>

      {/* Custom Topic Input */}
      <section className="space-y-2">
        <label
          htmlFor="custom-topic"
          className="block text-xs font-medium text-[var(--text-secondary)]"
        >
          Eigenes Thema oder Stichwort hinzufügen
        </label>
        <div className="flex gap-2">
          <input
            id="custom-topic"
            type="text"
            value={customTopic}
            onChange={(e) => setCustomTopic(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustomTopic();
              }
            }}
            placeholder="z. B. Energiewende, Startups …"
            className="min-w-0 flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-sm outline-none focus:border-[var(--text-primary)]"
          />
          <button
            type="button"
            onClick={addCustomTopic}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Hinzufügen</span>
          </button>
        </div>
      </section>

      {/* Language Preference */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <div>
          <p className="text-sm font-medium">Quellen-Sprache</p>
          <p className="text-xs text-[var(--text-secondary)]">
            Welche Quellen sollen im 24/7-Feed bevorzugt werden?
          </p>
        </div>
        <div className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-xs">
          {(
            [
              { id: "all", label: "Alle" },
              { id: "de", label: "Deutsch" },
              { id: "en", label: "International" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={language === opt.id}
              onClick={() => setLanguage(opt.id)}
              className={cn(
                "rounded px-2.5 py-1 font-medium",
                language === opt.id
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <p role="alert" className="text-xs text-[var(--status-alert)]">
          {error}
        </p>
      )}

      {/* Action Row */}
      <div className="flex flex-col gap-3 border-t border-[var(--border-hairline)] pt-4 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-xs text-[var(--text-secondary)]">
          {selectedCount} Themen ausgewählt
          {isGuest && " · Lokal im Browser gespeichert"}
        </span>

        <button
          type="button"
          disabled={saving || selectedCount === 0}
          onClick={handleSave}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent-ink)] px-5 py-2.5 text-xs font-medium text-[var(--accent-ink-fg)] hover:opacity-90 disabled:opacity-50 sm:w-auto"
        >
          <span>{saving ? "Speichere …" : "Mein tageslage. öffnen"}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
