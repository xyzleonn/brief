import { asc, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  DEFAULT_AI_CONFIG,
  aiUsageLogs,
  interests,
  researchRuns,
  sources,
  userPreferences,
} from "@/db/schema";
import { AppShell } from "@/components/app-shell";
import { EinstellungenClient } from "@/components/einstellungen-client";
import {
  decryptUserApiKeys,
  getProviderAvailability,
} from "@/lib/ai/providers";
import { requireShellContext } from "@/lib/queries/shell";
import { formatGermanShortDateTime } from "@/lib/timezone";

export const dynamic = "force-dynamic";

export default async function EinstellungenPage() {
  const shell = await requireShellContext();

  const [prefs] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, shell.effectiveUserId))
    .limit(1);

  const userInterests = await db
    .select()
    .from(interests)
    .where(eq(interests.userId, shell.effectiveUserId))
    .orderBy(asc(interests.sortOrder));

  const sourceRows = await db
    .select()
    .from(sources)
    .orderBy(asc(sources.name));

  const runRows = await db
    .select()
    .from(researchRuns)
    .orderBy(desc(researchRuns.startedAt))
    .limit(12);

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [todayUsage] = await db
    .select({
      tokensToday: sql<number>`COALESCE(SUM(${aiUsageLogs.totalTokens}), 0)::int`,
      spendTodayUsd: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)::real`,
    })
    .from(aiUsageLogs)
    .where(gte(aiUsageLogs.createdAt, startOfDay));

  const [totals] = await db
    .select({
      totalRequests: sql<number>`COUNT(*)::int`,
      failedRequests: sql<number>`COUNT(*) FILTER (WHERE ${aiUsageLogs.success} = false)::int`,
    })
    .from(aiUsageLogs);

  return (
    <AppShell
      isGuest={shell.isGuest}
      userName={shell.user?.name}
      activeMonitoringCount={shell.activeMonitoringCount}
      nextBriefingLabel={shell.nextBriefingLabel}
      nextBriefingCountdown={shell.nextBriefingCountdown}
    >
      <EinstellungenClient
        initialInterests={userInterests.map((i) => ({
          id: i.id,
          slug: i.slug,
          name: i.name,
          priority: i.priority,
          sortOrder: i.sortOrder,
          enabled: i.enabled,
        }))}
        initialMorningTime={prefs?.morningTime || "08:00"}
        initialEveningTime={prefs?.eveningTime || "20:00"}
        initialDepth={
          (prefs?.researchDepth as "lean" | "balanced" | "deep") || "balanced"
        }
        initialTokenLimit={prefs?.dailyTokenLimit ?? 250000}
        initialSpendLimit={prefs?.dailySpendLimitUsd ?? 2.5}
        initialAiConfig={prefs?.aiConfig ?? DEFAULT_AI_CONFIG}
        providers={getProviderAvailability(
          decryptUserApiKeys(prefs?.encryptedApiKeys),
        )}
        sources={sourceRows.map((s) => ({
          id: s.id,
          name: s.name,
          feedUrl: s.feedUrl,
          categorySlug: s.categorySlug,
          active: s.active,
          lastError: s.lastError,
          lastFetchedLabel: s.lastFetchedAt
            ? formatGermanShortDateTime(s.lastFetchedAt)
            : "Noch nicht abgerufen",
        }))}
        runs={runRows.map((r) => ({
          id: r.id,
          runType: r.runType,
          status: r.status,
          articlesDiscovered: r.articlesDiscovered,
          articlesPublished: r.articlesPublished,
          startedAtLabel: formatGermanShortDateTime(r.startedAt),
          errorMessage: r.errorMessage,
        }))}
        usageSummary={{
          tokensToday: Number(todayUsage?.tokensToday ?? 0),
          spendTodayUsd: Number(todayUsage?.spendTodayUsd ?? 0),
          totalRequests: Number(totals?.totalRequests ?? 0),
          failedRequests: Number(totals?.failedRequests ?? 0),
        }}
        vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null}
      />
    </AppShell>
  );
}
