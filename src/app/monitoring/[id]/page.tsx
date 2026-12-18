import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { db } from "@/db";
import { monitoringEvents, monitoringTopics } from "@/db/schema";
import { AppShell } from "@/components/app-shell";
import { MonitoringDetailActions } from "@/components/monitoring-detail-actions";
import { requireShellContext } from "@/lib/queries/shell";
import { formatGermanShortDateTime } from "@/lib/timezone";

const CHANGE_TYPE_LABELS: Record<string, string> = {
  legislative: "Gesetzgebung",
  judicial: "Gericht",
  statement: "Stellungnahme",
  update: "Update",
  new: "Neu",
};

export const dynamic = "force-dynamic";

export default async function MonitoringDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const shell = await requireShellContext();
  const { id } = await params;
  const topicId = Number(id);
  if (!Number.isInteger(topicId) || topicId <= 0) {
    notFound();
  }

  const [topic] = await db
    .select()
    .from(monitoringTopics)
    .where(
      shell.isGuest
        ? and(
            eq(monitoringTopics.id, topicId),
            eq(monitoringTopics.userId, shell.effectiveUserId),
            eq(monitoringTopics.isDefault, true),
          )
        : and(
            eq(monitoringTopics.id, topicId),
            eq(monitoringTopics.userId, shell.effectiveUserId),
          ),
    )
    .limit(1);

  if (!topic) {
    notFound();
  }

  const events = await db
    .select()
    .from(monitoringEvents)
    .where(eq(monitoringEvents.topicId, topic.id))
    .orderBy(desc(monitoringEvents.detectedAt));

  return (
    <AppShell
      isGuest={shell.isGuest}
      userName={shell.user?.name}
      activeMonitoringCount={shell.activeMonitoringCount}
      unreadNotificationCount={shell.unreadNotificationCount}
      nextBriefingLabel={shell.nextBriefingLabel}
      nextBriefingCountdown={shell.nextBriefingCountdown}
    >
      <div className="space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
          <Link
            href="/monitoring"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Alle Monitoring-Themen</span>
          </Link>

          <MonitoringDetailActions
            topicId={topic.id}
            initialStatus={topic.status as "active" | "paused" | "archived"}
            isGuest={shell.isGuest}
            isDefault={topic.isDefault}
          />
        </div>

        <header className="space-y-3">
          <h1 className="font-editorial text-3xl font-medium tracking-tight">
            {topic.title}
          </h1>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            {topic.instructions}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {(topic.keywords || []).map((kw) => (
              <span
                key={kw}
                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs text-[var(--text-secondary)]"
              >
                {kw}
              </span>
            ))}
          </div>
        </header>

        {/* Current Baseline */}
        <section className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Aktueller Stand
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-primary)]">
            {topic.previousSummary || "Noch keine Bewertung gespeichert."}
          </p>
        </section>

        {/* Vertical Chronological Timeline */}
        <section className="space-y-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Entwicklungs-Timeline ({events.length})
          </h2>

          {events.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              Noch keine verifizierten Änderungen erkannt.
            </p>
          ) : (
            <div className="relative space-y-6 border-l border-[var(--border-hairline)] pl-6">
              {events.map((evt) => (
                <article key={evt.id} className="relative space-y-2">
                  <span className="absolute -left-[29px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-page)] bg-[var(--text-primary)]" />
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                    <span className="tabular-nums">
                      {formatGermanShortDateTime(evt.detectedAt)} Uhr
                    </span>
                    <span>·</span>
                    <span className="font-medium text-[var(--text-secondary)]">
                      {CHANGE_TYPE_LABELS[evt.changeType] || evt.changeType}
                    </span>
                    {evt.isDemo && (
                      <span className="rounded border border-[var(--border-hairline)] px-1.5 py-0.5 text-[10px]">
                        Ausgangsbasis
                      </span>
                    )}
                  </div>
                  <h3 className="font-editorial text-xl font-medium">
                    {evt.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                    {evt.summary}
                  </p>
                  {evt.impactBalanced && (
                    <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                      <strong className="font-medium text-[var(--text-primary)]">
                        Einordnung:
                      </strong>{" "}
                      {evt.impactBalanced}
                    </div>
                  )}
                  {(evt.sourceLinks || []).length > 0 && (
                    <div className="flex flex-wrap gap-3 pt-1">
                      {evt.sourceLinks.map((src, i) => (
                        <a
                          key={i}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-primary)] hover:underline"
                        >
                          <span>{src.publisher}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
