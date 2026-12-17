"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Copy, KeyRound, Sparkles } from "lucide-react";

export function TokenAuthCard({
  initialMode = "create",
}: {
  initialMode?: "create" | "login";
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"create" | "login">(initialMode);
  const [name, setName] = useState("");
  const [inputToken, setInputToken] = useState("");
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      let localTopics: Array<{ slug: string; name: string; priority: number }> =
        [];
      try {
        const raw = localStorage.getItem("tageslage_visitor_topics");
        if (raw) localTopics = JSON.parse(raw);
      } catch {
        // Ignore
      }

      const res = await fetch("/api/auth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || undefined,
          selectedTopics: localTopics.length > 0 ? localTopics : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setError(data.error || "Token konnte nicht erstellt werden.");
        return;
      }
      setCreatedToken(data.token);
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/token/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: inputToken.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Anmeldung fehlgeschlagen.");
        return;
      }
      router.push("/");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  async function copyTokenAndLink() {
    if (!createdToken) return;
    const loginUrl = `${window.location.origin}/?token=${encodeURIComponent(createdToken)}`;
    await navigator.clipboard
      .writeText(`Sync-Token: ${createdToken}\nLogin-Link: ${loginUrl}`)
      .catch(() => null);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (createdToken) {
    return (
      <div className="w-full max-w-md rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7 space-y-5">
        <div>
          <span className="font-editorial text-3xl font-semibold tracking-tight">
            tageslage<span className="text-[var(--status-update)]">.</span>
          </span>
          <h1 className="mt-3 font-editorial text-xl font-medium">
            Dein persönlicher Sync-Token
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            Ohne E-Mail und Passwort: Mit diesem Token kannst du deine Themen,
            Lesezeichen und Monitoring-Aufträge auf jedem Gerät synchronisieren.
            Bitte sicher abspeichern.
          </p>
        </div>

        <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            Sync-Token
          </p>
          <p className="mt-1 select-all font-mono text-sm font-semibold tracking-wide text-[var(--text-primary)]">
            {createdToken}
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={copyTokenAndLink}
            className="inline-flex items-center justify-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-4 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--status-new)]" />
                <span>Token & Login-Link kopiert</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Token & Login-Link kopieren</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              router.push("/willkommen");
              router.refresh();
            }}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-[var(--accent-ink)] px-4 py-2.5 text-xs font-medium text-[var(--accent-ink-fg)] hover:opacity-90"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Weiter zum Themen-Picker</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7">
      <div className="mb-6">
        <Link
          href="/"
          className="font-editorial text-3xl font-semibold tracking-tight"
        >
          tageslage<span className="text-[var(--status-update)]">.</span>
        </Link>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Persönlicher Sync ohne E-Mail & Passwort — genau wie ein Schlüssel.
        </p>
      </div>

      <div className="mb-5 grid grid-cols-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-xs font-medium">
        <button
          type="button"
          onClick={() => {
            setMode("create");
            setError(null);
          }}
          className={
            mode === "create"
              ? "rounded-md bg-[var(--bg-surface)] py-1.5 text-[var(--text-primary)] shadow-xs"
              : "py-1.5 text-[var(--text-secondary)]"
          }
        >
          Neuer Token
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setError(null);
          }}
          className={
            mode === "login"
              ? "rounded-md bg-[var(--bg-surface)] py-1.5 text-[var(--text-primary)] shadow-xs"
              : "py-1.5 text-[var(--text-secondary)]"
          }
        >
          Token eingeben
        </button>
      </div>

      {mode === "create" ? (
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label
              htmlFor="display-name"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Anzeigename (optional)
            </label>
            <input
              id="display-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z. B. Leser oder Vorname"
              className="mt-1.5 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none focus:border-[var(--text-primary)]"
            />
          </div>

          {error && (
            <p className="text-xs text-[var(--status-alert)]">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-[var(--accent-ink)] px-4 py-2.5 text-sm font-medium text-[var(--accent-ink-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {loading ? "Erstelle Token …" : "Sync-Token erstellen"}
          </button>
        </form>
      ) : (
        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label
              htmlFor="sync-token"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Dein Sync-Token
            </label>
            <div className="relative mt-1.5">
              <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
              <input
                id="sync-token"
                type="text"
                required
                value={inputToken}
                onChange={(e) => setInputToken(e.target.value)}
                placeholder="tl_xxxx-xxxx-xxxx-xxxx"
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] py-2 pl-9 pr-3 font-mono text-sm outline-none focus:border-[var(--text-primary)]"
              />
            </div>
          </div>

          {error && (
            <p className="text-xs text-[var(--status-alert)]">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-[var(--accent-ink)] px-4 py-2.5 text-sm font-medium text-[var(--accent-ink-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {loading ? "Prüfe Token …" : "Mit Token anmelden"}
          </button>
        </form>
      )}

      <p className="mt-5 text-center text-xs text-[var(--text-muted)]">
        <Link href="/" className="hover:text-[var(--text-primary)] hover:underline">
          Ohne Konto weiterlesen →
        </Link>
      </p>
    </div>
  );
}
