"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Registrierung fehlgeschlagen.");
        return;
      }
      router.push("/");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] px-4">
      <div className="w-full max-w-sm rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7">
        <div className="mb-6">
          <span className="font-editorial text-3xl font-semibold tracking-tight">
            tageslage<span className="text-[var(--status-update)]">.</span>
          </span>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Neues Konto erstellen · Ohne API-Schlüssel im Extraktions-Modus nutzbar
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="name"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Name
            </label>
            <input
              id="name"
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none focus:border-[var(--text-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="email"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              E-Mail
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none focus:border-[var(--text-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Passwort (mind. 8 Zeichen)
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none focus:border-[var(--text-primary)]"
            />
          </div>

          {error && (
            <p className="text-xs text-[var(--status-alert)]">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-[var(--accent-ink)] px-4 py-2 text-sm font-medium text-[var(--accent-ink-fg)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {loading ? "Erstelle Konto …" : "Konto erstellen"}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[var(--text-secondary)]">
          Bereits ein Konto?{" "}
          <Link href="/login" className="font-medium text-[var(--text-primary)] hover:underline">
            Anmelden
          </Link>
        </p>
      </div>
    </div>
  );
}
