import { chartableFigures, extractFigures, type Figure } from "@/lib/pipeline/figures";

/** Simple, dependency-free figures block: bar chart when comparable, tiles otherwise. */
export function KeyFigures({ text }: { text: string }) {
  const figures = extractFigures(text);
  if (figures.length === 0) return null;

  const chart = chartableFigures(figures);
  const rest = figures.filter((f) => !chart.includes(f));

  return (
    <section className="space-y-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
      <h2 className="text-xs font-medium text-[var(--text-muted)]">Zahlen im Überblick</h2>

      {chart.length >= 2 && <BarChart figures={chart} />}

      {rest.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {rest.map((f) => (
            <li
              key={`${f.unit}-${f.value}`}
              className="rounded-md border border-[var(--border-hairline)] px-3 py-2"
            >
              <p className="text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                {f.display}
              </p>
              <p className="text-xs leading-snug text-[var(--text-secondary)]">{f.label}</p>
            </li>
          ))}
        </ul>
      )}

      <p className="text-[11px] text-[var(--text-muted)]">
        Automatisch aus dem Quellentext übernommen, nicht berechnet. Maßgeblich ist die Originalquelle.
      </p>
    </section>
  );
}

function BarChart({ figures }: { figures: Figure[] }) {
  const max = Math.max(...figures.map((f) => f.value));
  // Percentages are drawn against 100 so small shares are not blown up.
  const scale = figures[0].unit === "percent" ? Math.max(100, max) : max;
  return (
    <ul className="space-y-2.5" aria-label="Vergleich der genannten Werte">
      {figures.map((f) => (
        <li key={`${f.unit}-${f.value}`} className="space-y-1">
          <div className="flex items-baseline justify-between gap-3 text-xs">
            <span className="min-w-0 text-[var(--text-secondary)]">{f.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-[var(--text-primary)]">
              {f.display}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-subtle)]" aria-hidden="true">
            <div
              className="h-full rounded-full bg-[var(--text-primary)]"
              style={{ width: `${Math.max(2, (f.value / scale) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
