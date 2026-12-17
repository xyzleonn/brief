import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] px-4">
      <div className="w-full max-w-md space-y-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-7 text-center">
        <p className="font-editorial text-2xl font-semibold tracking-tight">
          tageslage<span className="text-[var(--status-update)]">.</span>
        </p>
        <h1 className="font-editorial text-xl font-medium">
          Seite nicht gefunden
        </h1>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          Der gesuchte Artikel oder Bereich existiert nicht mehr oder wurde
          verschoben.
        </p>
        <div className="pt-2">
          <Link
            href="/"
            className="inline-block rounded-md bg-[var(--accent-ink)] px-4 py-2 text-xs font-medium text-[var(--accent-ink-fg)] hover:opacity-90"
          >
            Zurück zu Heute
          </Link>
        </div>
      </div>
    </div>
  );
}
