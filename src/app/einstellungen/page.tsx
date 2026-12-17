import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  DEFAULT_AI_CONFIG,
  aiUsageLogs,
  interests,
  researchRuns,
  sources,
  userPreferences,
} from "@/db/schema";
import { DEFAULT_CATEGORIES } from "@/db/seed";
import { AppShell } from "@/components/app-shell";
import { EinstellungenClient } from "@/components/einstellungen-client";
import {
  decryptUserApiKeys,
  getProviderAvailability,
} from "@/lib/ai/providers";
import { requireShellContext } from "@/lib/queries/shell";
import { formatGermanShortDateTime, getBerlinMidnightUtc } from "@/lib/timezone";

export const dynamic = "force-dynamic";

export default async function EinstellungenPage() {
  const shell = await requireShellContext();
  const isGuest = shell.isGuest || !shell.user;
  const isOwner = shell.user?.role === "owner";

  // Never load or decrypt owner preferences, BYOK keys, or telemetry for guests.
  if (isGuest || !shell.user) {
    return (
      <AppShell
        isGuest={true}
        userName={undefined}
        activeMonitoringCount={shell.activeMonitoringCount}
        nextBriefingLabel={shell.nextBriefingLabel}
        nextBriefingCountdown={shell.nextBriefingCountdown}
      >
        <EinstellungenClient
          isGuest={true}
          isOwner={false}
          initialInterests={DEFAULT_CATEGORIES.map((c) => ({
            slug: c.slug,
            name: c.name,
            priority: c.priority,
            sortOrder: c.sortOrder,
            enabled: true,
          }))}
          initialMorningTime="08:00"
          initialEveningTime="20:00"
          initialDepth="balanced"
          initialTokenLimit={250000}
          initialSpendLimit={2.5}
          initialAiConfig={DEFAULT_AI_CONFIG}
          providers={getProviderAvailability({})}
          sources={[]}
          runs={[]}
          usageSummary={{
            tokensToday: 0,
            spendTodayUsd: 0,
            totalRequests: 0,
            failedRequests: 0,
          }}
          vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null}
        />
      </AppShell>
    );
  }

  const userId = shell.user.id;
  const startOfDay = getBerlinMidnightUtc();

  const [[prefs], userInterests, [todayUsage], [totals], sourceRows, runRows] =
    await Promise.all([
      db
        .select()
        .from(userPreferences)
        .where(eq(userPreferences.userId, userId))
        .limit(1),
      db
        .select()
        .from(interests)
        .where(eq(interests.userId, userId))
        .orderBy(asc(interests.sortOrder)),
      db
        .select({
          tokensToday: sql<number>`COALESCE(SUM(${aiUsageLogs.totalTokens}), 0)::int`,
          spendTodayUsd: sql<number>`COALESCE(SUM(${aiUsageLogs.estimatedCostUsd}), 0)::real`,
        })
        .from(aiUsageLogs)
        .where(
          and(
            eq(aiUsageLogs.userId, userId),
            gte(aiUsageLogs.createdAt, startOfDay),
          ),
        ),
      db
        .select({
          totalRequests: sql<number>`COUNT(*)::int`,
          failedRequests: sql<number>`COUNT(*) FILTER (WHERE ${aiUsageLogs.success} = false)::int`,
        })
        .from(aiUsageLogs)
        .where(eq(aiUsageLogs.userId, userId)),
      isOwner
        ? db.select().from(sources).orderBy(asc(sources.name))
        : Promise.resolve([]),
      isOwner
        ? db
            .select()
            .from(researchRuns)
            .orderBy(desc(researchRuns.startedAt))
            .limit(12)
        : Promise.resolve([]),
    ]);

  return (
    <AppShell
      isGuest={false}
      userName={shell.user.name}
      activeMonitoringCount={shell.activeMonitoringCount}
      nextBriefingLabel={shell.nextBriefingLabel}
      nextBriefingCountdown={shell.nextBriefingCountdown}
    >
      <EinstellungenClient
        isGuest={false}
        isOwner={isOwner}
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
