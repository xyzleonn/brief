"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  LogOut,
  RefreshCw,
  Trash2,
} from "lucide-react";

export function TokenAuthCard({
  initialMode = "create",
  currentUser = null,
}: {
  initialMode?: "create" | "login";
  currentUser?: { name: string; role: string } | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"create" | "login">(initialMode);
  const [name, setName] = useState("");
  const [inputToken, setInputToken] = useState("");
  const [hashHint, setHashHint] = useState(false);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Read #token=tl_... from URL fragment (never sent to servers/logs) and require explicit user confirmation
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash;
    if (!hash || !hash.includes("token=")) return;
    const params = new URLSearchParams(hash.slice(1));
    const tokenFromHash = params.get("token");
    if (tokenFromHash && tokenFromHash.startsWith("tl_")) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setInputToken(tokenFromHash);
      setMode("login");
      setHashHint(true);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      let localTopics: Array<{ slug: string; name: string; priority: number }> =
        [];
      let preferredLanguage: "all" | "de" | "en" | undefined;
      const localBookmarkRawIds: number[] = [];
      try {
        const raw = localStorage.getItem("tageslage_visitor_topics");
        if (raw) localTopics = JSON.parse(raw);
        const lang = localStorage.getItem("tageslage_visitor_lang");
        if (lang === "all" || lang === "de" || lang === "en") {
          preferredLanguage = lang;
        }
        const rawBm = localStorage.getItem("tageslage_local_bookmarks");
        if (rawBm) {
          const parsedBm = JSON.parse(rawBm) as Array<{ key?: string }>;
          if (Array.isArray(parsedBm)) {
            for (const entry of parsedBm) {
              if (typeof entry?.key === "string" && entry.key.startsWith("live-")) {
                const parsedId = Number(entry.key.slice(5));
                if (Number.isInteger(parsedId) && parsedId > 0) {
                  localBookmarkRawIds.push(parsedId);
                }
              }
            }
          }
        }
      } catch {
        // Ignore
      }

      const res = await fetch("/api/auth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || undefined,
          selectedTopics: localTopics.length > 0 ? localTopics : undefined,
          preferredLanguage,
          localBookmarkRawIds:
            localBookmarkRawIds.length > 0
              ? localBookmarkRawIds.slice(0, 100)
              : undefined,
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

  async function handleRotateToken() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/token", { method: "PATCH" });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setError(data.error || "Token konnte nicht erneuert werden.");
        return;
      }
      setCreatedToken(data.token);
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    setLoading(true);
    setError(null);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteAccount() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/user/account", { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Konto konnte nicht gelöscht werden.");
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
    const loginUrl = `${window.location.origin}/konto#token=${encodeURIComponent(createdToken)}`;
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
            Bitte sicher abspeichern — er wird nur einmal angezeigt.
          </p>
        </div>

        <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] p-3.5">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">
            Sync-Token
          </p>
          <p className="mt-1 select-all break-all font-mono text-xs font-semibold tracking-wide text-[var(--text-primary)]">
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
              router.push(currentUser ? "/" : "/willkommen");
              router.refresh();
            }}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-[var(--accent-ink)] px-4 py-2.5 text-xs font-medium text-[var(--accent-ink-fg)] hover:opacity-90"
          >
            <span>{currentUser ? "Zur Startseite" : "Weiter zum Themen-Picker"}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  // Signed-in account management view (unless user arrived via #token= link to switch account)
  if (currentUser && !hashHint) {
    return (
      <div className="w-full max-w-md rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7 space-y-6">
        <div>
          <Link
            href="/"
            className="font-editorial text-3xl font-semibold tracking-tight"
          >
            tageslage<span className="text-[var(--status-update)]">.</span>
          </Link>
          <h1 className="mt-3 font-editorial text-xl font-medium">
            Aktives Sync-Konto
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Angemeldet als{" "}
            <strong className="font-medium text-[var(--text-primary)]">
              {currentUser.name}
            </strong>
            {currentUser.role === "owner" ? " (System-Owner)" : ""}.
          </p>
        </div>

        {error && (
          <p role="alert" className="text-xs text-[var(--status-alert)]">
            {error}
          </p>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={handleRotateToken}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-4 py-2.5 text-xs font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Neuen Sync-Token erzeugen (andere Geräte abmelden)</span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent-ink)] px-4 py-2.5 text-xs font-medium text-[var(--accent-ink-fg)] hover:opacity-90 disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Auf diesem Gerät abmelden</span>
          </button>
        </div>

        {currentUser.role !== "owner" && (
          <div className="border-t border-[var(--border-hairline)] pt-4 space-y-2.5">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--status-alert)] hover:underline"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Konto und alle gespeicherten Daten löschen</span>
              </button>
            ) : (
              <div className="space-y-2 rounded-md border border-[var(--status-alert)]/40 bg-[var(--bg-page)] p-3">
                <p className="text-xs text-[var(--text-primary)]">
                  Wirklich unwiderruflich löschen? Alle Briefings, Lesezeichen,
                  Monitoring-Themen und Einstellungen werden entfernt.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleDeleteAccount}
                    className="rounded-md bg-[var(--status-alert)] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                  >
                    Endgültig löschen
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-md border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium"
                  >
                    Abbrechen
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <p className="text-center text-xs text-[var(--text-muted)]">
          <Link href="/" className="hover:text-[var(--text-primary)] hover:underline">
            Zurück zu Heute
          </Link>
        </p>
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
        <h1 className="mt-3 font-editorial text-xl font-medium tracking-tight">
          {mode === "create"
            ? "Persönlichen Sync-Token erstellen"
            : "Mit Sync-Token anmelden"}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          Persönlicher Sync ohne E-Mail und Passwort. Funktioniert wie ein Schlüssel.
        </p>
      </div>

      <div className="mb-5 grid grid-cols-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-xs font-medium">
        <button
          type="button"
          aria-pressed={mode === "create"}
          onClick={() => {
            setMode("create");
            setError(null);
            setHashHint(false);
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
          aria-pressed={mode === "login"}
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
            <p role="alert" className="text-xs text-[var(--status-alert)]">
              {error}
            </p>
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
          {hashHint && (
            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)]">
              Sync-Token aus dem Link übernommen. Bitte bestätige die Anmeldung
              bewusst über den Button unten.
            </div>
          )}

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
                placeholder="tl_xxxx-xxxx-xxxx-xxxx…"
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] py-2 pl-9 pr-3 font-mono text-sm outline-none focus:border-[var(--text-primary)]"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs text-[var(--status-alert)]">
              {error}
            </p>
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
          Ohne Konto weiterlesen
        </Link>
      </p>
    </div>
  );
}
