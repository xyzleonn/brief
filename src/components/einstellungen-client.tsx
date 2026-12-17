"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bell,
  Download,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { AiConfig } from "@/db/schema";
import type { ProviderStatus } from "@/lib/ai/providers";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "./theme-toggle";

interface InterestItem {
  id?: number;
  slug: string;
  name: string;
  priority: number;
  sortOrder: number;
  enabled: boolean;
}

interface SourceItem {
  id: number;
  name: string;
  feedUrl: string;
  categorySlug: string;
  active: boolean;
  lastError: string | null;
  lastFetchedLabel: string;
}

interface ResearchRunItem {
  id: number;
  runType: string;
  status: string;
  articlesDiscovered: number;
  articlesPublished: number;
  startedAtLabel: string;
  errorMessage: string | null;
}

interface EinstellungenProps {
  initialInterests: InterestItem[];
  initialMorningTime: string;
  initialEveningTime: string;
  initialDepth: "lean" | "balanced" | "deep";
  initialTokenLimit: number;
  initialSpendLimit: number;
  initialAiConfig: AiConfig;
  providers: ProviderStatus[];
  sources: SourceItem[];
  runs: ResearchRunItem[];
  usageSummary: {
    tokensToday: number;
    spendTodayUsd: number;
    totalRequests: number;
    failedRequests: number;
  };
  vapidPublicKey: string | null;
}

type TabId = "interessen" | "zeitplan" | "ki" | "darstellung" | "system";

export function EinstellungenClient(props: EinstellungenProps) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("interessen");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Interests state
  const [interestList, setInterestList] = useState<InterestItem[]>(
    props.initialInterests,
  );
  const [newCatName, setNewCatName] = useState("");

  // Schedule & Limits
  const [morningTime, setMorningTime] = useState(props.initialMorningTime);
  const [eveningTime, setEveningTime] = useState(props.initialEveningTime);
  const [depth, setDepth] = useState(props.initialDepth);
  const [tokenLimit, setTokenLimit] = useState(props.initialTokenLimit);
  const [spendLimit, setSpendLimit] = useState(props.initialSpendLimit);

  // AI Config
  const [aiConfig, setAiConfig] = useState<AiConfig>(props.initialAiConfig);
  const [byokGemini, setByokGemini] = useState("");
  const [byokOpenai, setByokOpenai] = useState("");
  const [byokCompatUrl, setByokCompatUrl] = useState("");
  const [byokCompatKey, setByokCompatKey] = useState("");
  const [byokOllamaUrl, setByokOllamaUrl] = useState("");

  // New RSS source
  const [newSourceName, setNewSourceName] = useState("");
  const [newSourceUrl, setNewSourceUrl] = useState("");
  const [newSourceCat, setNewSourceCat] = useState(
    props.initialInterests[0]?.slug || "politik-weltgeschehen",
  );

  // Manual generation
  const [generating, setGenerating] = useState(false);

  async function savePayload(payload: Record<string, unknown>, msg: string) {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setNotice(d.error || "Fehler beim Speichern.");
        return;
      }
      setNotice(msg);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  function moveInterest(index: number, delta: -1 | 1) {
    const next = [...interestList];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setInterestList(next.map((item, i) => ({ ...item, sortOrder: i })));
  }

  function addCategory() {
    const name = newCatName.trim();
    if (!name) return;
    setInterestList([
      ...interestList,
      {
        slug: name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, ""),
        name,
        priority: 6,
        sortOrder: interestList.length,
        enabled: true,
      },
    ]);
    setNewCatName("");
  }

  async function handleEnablePush() {
    if (!props.vapidPublicKey) {
      setNotice(
        "Web Push benötigt NEXT_PUBLIC_VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY in .env.",
      );
      return;
    }
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setNotice("Web Push wird von diesem Browser nicht unterstützt.");
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      setNotice("Benachrichtigungs-Berechtigung nicht erteilt.");
      return;
    }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: props.vapidPublicKey,
    });
    const json = sub.toJSON();
    await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(json),
    });
    setNotice("Web Push Benachrichtigungen aktiviert.");
  }

  async function triggerBriefing(edition: "morning" | "evening") {
    setGenerating(true);
    setNotice(null);
    try {
      const res = await fetch("/api/briefings/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ edition, force: true }),
      });
      if (res.ok) {
        const d = (await res.json()) as { articlesPublished: number };
        setNotice(
          `${edition === "morning" ? "Morgen" : "Abend"}-Briefing generiert (${d.articlesPublished} Artikel).`,
        );
        router.refresh();
      } else {
        setNotice("Briefing-Generierung fehlgeschlagen.");
      }
    } finally {
      setGenerating(false);
    }
  }

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: "interessen", label: "Interessen" },
    { id: "zeitplan", label: "Zeitplan & Limits" },
    { id: "ki", label: "KI-Modelle" },
    { id: "darstellung", label: "Darstellung & Push" },
    { id: "system", label: "System & Kosten" },
  ];

  return (
    <div className="space-y-6">
      <header className="space-y-4 border-b border-[var(--border-hairline)] pb-5">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Konfiguration & Betrieb
          </p>
          <h1 className="mt-1 font-editorial text-3xl font-medium tracking-tight">
            Einstellungen
          </h1>
        </div>

        <div className="no-scrollbar flex gap-5 overflow-x-auto text-xs font-medium">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setNotice(null);
              }}
              className={cn(
                "shrink-0 pb-1.5 border-b-2 transition-colors",
                tab === t.id
                  ? "border-[var(--text-primary)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {notice && (
        <div role="status" className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-2.5 text-xs text-[var(--text-primary)]">
          {notice}
        </div>
      )}

      {/* TAB 1: Interessen */}
      {tab === "interessen" && (
        <section className="space-y-4">
          <div className="flex gap-2">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Neue Kategorie hinzufügen …"
              className="flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-sm outline-none focus:border-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={addCategory}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Hinzufügen</span>
            </button>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            {interestList.map((item, idx) => (
              <div
                key={`${item.slug}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5"
              >
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={item.enabled}
                    aria-label={`${item.name} aktivieren`}
                    onChange={(e) => {
                      const next = [...interestList];
                      next[idx] = { ...item, enabled: e.target.checked };
                      setInterestList(next);
                    }}
                  />
                  <span className="text-sm font-medium">{item.name}</span>
                </div>

                <div className="flex items-center gap-2">
                  <label className="text-xs text-[var(--text-muted)]">
                    Priorität:
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={item.priority}
                      onChange={(e) => {
                        const next = [...interestList];
                        next[idx] = {
                          ...item,
                          priority: Math.max(
                            1,
                            Math.min(10, Number(e.target.value) || 5),
                          ),
                        };
                        setInterestList(next);
                      }}
                      className="ml-1.5 w-12 rounded border border-[var(--border-hairline)] bg-[var(--bg-page)] px-1.5 py-0.5 text-center text-xs tabular-nums"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => moveInterest(idx, -1)}
                    aria-label="Nach oben"
                    className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveInterest(idx, 1)}
                    aria-label="Nach unten"
                    className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setInterestList(interestList.filter((_, i) => i !== idx))
                    }
                    aria-label="Entfernen"
                    className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--status-alert)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() =>
              savePayload(
                { interests: interestList },
                "Kategorien und Prioritäten gespeichert.",
              )
            }
            className="rounded-md bg-[var(--accent-ink)] px-4 py-2 text-xs font-medium text-[var(--accent-ink-fg)] disabled:opacity-50"
          >
            {saving ? "Speichere …" : "Interessen speichern"}
          </button>
        </section>
      )}

      {/* TAB 2: Zeitplan & Limits */}
      {tab === "zeitplan" && (
        <section className="space-y-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <p className="text-xs text-[var(--text-secondary)]">
            Zeitzone: <strong className="text-[var(--text-primary)]">Europe/Berlin</strong> (inkl. automatischer Sommer-/Winterzeit-Umstellung).
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Morgen-Briefing
              </label>
              <input
                type="time"
                value={morningTime}
                onChange={(e) => setMorningTime(e.target.value)}
                className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Abend-Briefing
              </label>
              <input
                type="time"
                value={eveningTime}
                onChange={(e) => setEveningTime(e.target.value)}
                className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Recherchetiefe
              </label>
              <select
                value={depth}
                onChange={(e) =>
                  setDepth(e.target.value as "lean" | "balanced" | "deep")
                }
                className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2 text-sm"
              >
                <option value="lean">Sparsam (RSS-Fokus)</option>
                <option value="balanced">Ausgewogen</option>
                <option value="deep">Tief (Volltext-Extraktion)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Tages-Tokenlimit
              </label>
              <input
                type="number"
                value={tokenLimit}
                onChange={(e) => setTokenLimit(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Tages-Budget (USD)
              </label>
              <input
                type="number"
                step="0.25"
                value={spendLimit}
                onChange={(e) => setSpendLimit(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() =>
              savePayload(
                {
                  morningTime,
                  eveningTime,
                  researchDepth: depth,
                  dailyTokenLimit: tokenLimit,
                  dailySpendLimitUsd: spendLimit,
                },
                "Zeitplan und Kostenlimits gespeichert.",
              )
            }
            className="rounded-md bg-[var(--accent-ink)] px-4 py-2 text-xs font-medium text-[var(--accent-ink-fg)]"
          >
            Speichern
          </button>
        </section>
      )}

      {/* TAB 3: KI-Modelle */}
      {tab === "ki" && (
        <section className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {props.providers.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium">{p.label}</p>
                  <p className="text-xs text-[var(--text-muted)]">{p.note}</p>
                </div>
                <span
                  className={cn(
                    "h-2.5 w-2.5 rounded-full",
                    p.configured
                      ? "bg-[var(--status-new)]"
                      : "bg-[var(--border-hairline)]",
                  )}
                />
              </div>
            ))}
          </div>

          <div className="space-y-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            {(
              [
                { key: "research", label: "Recherche & Analyse" },
                { key: "classification", label: "Klassifikation & Deduplizierung" },
                { key: "summarization", label: "Redaktionelle Synthese" },
                { key: "verification", label: "Fakten- & Monitoring-Prüfung" },
              ] as const
            ).map((task) => {
              const route = aiConfig[task.key];
              return (
                <div
                  key={task.key}
                  className="grid gap-2 border-b border-[var(--border-hairline)] pb-3 last:border-b-0 last:pb-0 sm:grid-cols-3 sm:items-center"
                >
                  <span className="text-xs font-medium">{task.label}</span>
                  <select
                    value={route.provider}
                    onChange={(e) =>
                      setAiConfig({
                        ...aiConfig,
                        [task.key]: {
                          ...route,
                          provider: e.target.value as typeof route.provider,
                        },
                      })
                    }
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2.5 py-1.5 text-xs"
                  >
                    <option value="gemini">Google Gemini</option>
                    <option value="openai">OpenAI</option>
                    <option value="nvidia">NVIDIA NIM</option>
                    <option value="openai-compatible">OpenAI-kompatibel</option>
                    <option value="ollama">Ollama (Lokal)</option>
                  </select>
                  <input
                    type="text"
                    value={route.model}
                    onChange={(e) =>
                      setAiConfig({
                        ...aiConfig,
                        [task.key]: { ...route, model: e.target.value },
                      })
                    }
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              );
            })}

            <button
              type="button"
              disabled={saving}
              onClick={() =>
                savePayload(
                  { aiConfig },
                  "KI-Modellrouting gespeichert.",
                )
              }
              className="mt-2 rounded-md bg-[var(--accent-ink)] px-4 py-2 text-xs font-medium text-[var(--accent-ink-fg)]"
            >
              Modell-Konfiguration speichern
            </button>
          </div>

          {/* Per-User BYOK Keys */}
          <div className="space-y-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <div>
              <h2 className="text-sm font-medium">
                Eigene API-Schlüssel (BYOK · optional)
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Ohne Schlüssel arbeitet tageslage. im kostenlosen Extraktions-Modus. Hinterlegte Schlüssel werden verschlüsselt gespeichert und niemals im Klartext zurückgesendet.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Google Gemini API Key
                </label>
                <input
                  type="password"
                  placeholder="AIza… (leer lassen = unverändert)"
                  value={byokGemini}
                  onChange={(e) => setByokGemini(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  OpenAI API Key
                </label>
                <input
                  type="password"
                  placeholder="sk-… (leer lassen = unverändert)"
                  value={byokOpenai}
                  onChange={(e) => setByokOpenai(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  OpenRouter / Groq Base-URL
                </label>
                <input
                  type="url"
                  placeholder="https://openrouter.ai/api/v1"
                  value={byokCompatUrl}
                  onChange={(e) => setByokCompatUrl(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  OpenRouter / Groq API Key
                </label>
                <input
                  type="password"
                  placeholder="sk-or-…"
                  value={byokCompatKey}
                  onChange={(e) => setByokCompatKey(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Lokales Ollama (Base-URL)
                </label>
                <input
                  type="url"
                  placeholder="http://localhost:11434/v1"
                  value={byokOllamaUrl}
                  onChange={(e) => setByokOllamaUrl(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() => {
                const byokKeys: Record<string, string> = {};
                if (byokGemini.trim()) byokKeys.gemini = byokGemini.trim();
                if (byokOpenai.trim()) byokKeys.openai = byokOpenai.trim();
                if (byokCompatUrl.trim())
                  byokKeys.openaiCompatibleBaseUrl = byokCompatUrl.trim();
                if (byokCompatKey.trim())
                  byokKeys.openaiCompatibleKey = byokCompatKey.trim();
                if (byokOllamaUrl.trim())
                  byokKeys.ollamaBaseUrl = byokOllamaUrl.trim();
                savePayload(
                  { byokKeys },
                  "Persönliche API-Schlüssel verschlüsselt gespeichert.",
                );
                setByokGemini("");
                setByokOpenai("");
                setByokCompatKey("");
              }}
              className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-4 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)]"
            >
              BYOK-Schlüssel speichern
            </button>
          </div>
        </section>
      )}

      {/* TAB 4: Darstellung & Push */}
      {tab === "darstellung" && (
        <section className="space-y-5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">Erscheinungsbild</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Hell, Dunkel oder automatisch nach Systemeinstellung.
              </p>
            </div>
            <ThemeToggle />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
            <div>
              <p className="text-sm font-medium">Web Push Benachrichtigungen</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Informiert bei neuen Briefings und verifizierten Monitoring-Änderungen.
              </p>
            </div>
            <button
              type="button"
              onClick={handleEnablePush}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>Push aktivieren</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
            <div>
              <p className="text-sm font-medium">Eigene Daten exportieren</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Vollständiger JSON-Export aller Briefings, Lesezeichen und Einstellungen.
              </p>
            </div>
            <a
              href="/api/user/export"
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>JSON-Export</span>
            </a>
          </div>
        </section>
      )}

      {/* TAB 5: System & Kosten */}
      {tab === "system" && (
        <section className="space-y-6">
          {/* Manual Trigger & Usage Metrics */}
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                Tokens heute
              </p>
              <p className="mt-1 tabular-nums font-mono text-xl font-medium">
                {props.usageSummary.tokensToday.toLocaleString("de-DE")}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                Kosten heute
              </p>
              <p className="mt-1 tabular-nums font-mono text-xl font-medium">
                ${props.usageSummary.spendTodayUsd.toFixed(4)}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                KI-Anfragen
              </p>
              <p className="mt-1 tabular-nums font-mono text-xl font-medium">
                {props.usageSummary.totalRequests}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                Fehlgeschlagen
              </p>
              <p className="mt-1 tabular-nums font-mono text-xl font-medium">
                {props.usageSummary.failedRequests}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={generating}
              onClick={() => triggerBriefing("morning")}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-ink)] px-3.5 py-2 text-xs font-medium text-[var(--accent-ink-fg)] disabled:opacity-50"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", generating && "animate-spin")}
              />
              <span>Jetzt Morgen-Briefing generieren</span>
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={() => triggerBriefing("evening")}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-50"
            >
              <span>Jetzt Abend-Briefing generieren</span>
            </button>
          </div>

          {/* Sources Health + Add Source */}
          <div className="space-y-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Quellen-Status ({props.sources.length})
            </h2>

            <div className="grid gap-2 sm:grid-cols-3">
              <input
                type="text"
                placeholder="Name (z. B. Netzpolitik)"
                value={newSourceName}
                onChange={(e) => setNewSourceName(e.target.value)}
                className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2.5 py-1.5 text-xs"
              />
              <input
                type="url"
                placeholder="RSS-Feed-URL (https://…)"
                value={newSourceUrl}
                onChange={(e) => setNewSourceUrl(e.target.value)}
                className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2.5 py-1.5 text-xs"
              />
              <div className="flex gap-2">
                <select
                  value={newSourceCat}
                  onChange={(e) => setNewSourceCat(e.target.value)}
                  className="flex-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2 py-1.5 text-xs"
                >
                  {interestList.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!newSourceName || !newSourceUrl) return;
                    savePayload(
                      {
                        newSource: {
                          name: newSourceName,
                          feedUrl: newSourceUrl,
                          categorySlug: newSourceCat,
                        },
                      },
                      "Quelle hinzugefügt.",
                    );
                    setNewSourceName("");
                    setNewSourceUrl("");
                  }}
                  className="rounded-md border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
                >
                  +
                </button>
              </div>
            </div>

            <div className="divide-y divide-[var(--border-hairline)] text-xs">
              {props.sources.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[var(--text-primary)]">
                      {s.name}
                    </span>
                    <span className="ml-2 text-[var(--text-muted)]">
                      {s.lastFetchedLabel}
                    </span>
                    {s.lastError && (
                      <p className="text-[var(--status-alert)]">
                        {s.lastError}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      savePayload(
                        { toggleSourceId: s.id },
                        `Quelle ${s.name} aktualisiert.`,
                      )
                    }
                    className="rounded border border-[var(--border-hairline)] px-2 py-0.5 text-[11px]"
                  >
                    {s.active ? "Aktiv" : "Deaktiviert"}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Research Runs */}
          <div className="space-y-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Letzte Recherche-Läufe
            </h2>
            {props.runs.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Noch keine Läufe protokolliert.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)] text-xs">
                {props.runs.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <div>
                      <span className="font-medium">{r.runType}</span>
                      <span className="ml-2 text-[var(--text-muted)] tabular-nums">
                        {r.startedAtLabel}
                      </span>
                    </div>
                    <div className="tabular-nums text-[var(--text-secondary)]">
                      {r.status} · {r.articlesDiscovered} entdeckt ·{" "}
                      {r.articlesPublished} veröffentlicht
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
