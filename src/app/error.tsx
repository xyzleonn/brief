"use client";

import Link from "next/link";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] px-4">
      <div className="w-full max-w-md space-y-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7 text-center">
        <p className="font-editorial text-2xl font-semibold tracking-tight">
          tageslage<span className="text-[var(--status-update)]">.</span>
        </p>
        <h1 className="font-editorial text-xl font-medium">
          Ein Fehler ist aufgetreten
        </h1>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          Die angeforderte Ansicht konnte kurzzeitig nicht geladen werden.
          Versuche es erneut oder kehre zur Startseite zurück.
        </p>
        <div className="flex items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-md bg-[var(--accent-ink)] px-4 py-2 text-xs font-medium text-[var(--accent-ink-fg)] hover:opacity-90"
          >
            Erneut versuchen
          </button>
          <Link
            href="/"
            className="rounded-md border border-[var(--border-hairline)] px-4 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)]"
          >
            Zur Startseite
          </Link>
        </div>
      </div>
    </div>
  );
}
