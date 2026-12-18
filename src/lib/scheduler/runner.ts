import { and, asc, eq, gte, inArray, isNull, lte, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  notifications,
  rateLimits,
  rawArticles,
  researchRuns,
  scheduledJobs,
  sessions,
  storyClusters,
  userPreferences,
  users,
} from "@/db/schema";
import { ensureBootstrapOwner } from "@/db/seed";
import { runBriefingPipeline } from "@/lib/pipeline/briefing";
import { runMonitoringChecks } from "@/lib/pipeline/monitoring";
import { ingestRssSources } from "@/lib/pipeline/rss";
import { sendPushToUser } from "@/lib/push/webpush";
import { isCloudflareWorkers } from "@/lib/security/ssrf";
import {
  berlinWallClockToUtc,
  getBerlinDateKey,
  getBerlinParts,
} from "@/lib/timezone";

export const ACTIVE_USER_WINDOW_DAYS = 14;

export async function enqueueDueJobs(now: Date = new Date()): Promise<void> {
  await ensureBootstrapOwner();
  // Briefings and monitoring cost compute, so only owners and recently active
  // accounts get them. Token accounts that nobody opens stop generating load.
  const activeSince = new Date(now.getTime() - ACTIVE_USER_WINDOW_DAYS * 24 * 3600_000);
  const allUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(or(eq(users.role, "owner"), gte(users.lastSeenAt, activeSince)));

  const parts = getBerlinParts(now);
  const dateKey = getBerlinDateKey(now);

  // Use UTC hour/quarter for periodic keys so Europe/Berlin fall-back DST
  // repeated 02:xx hours never collide or silently skip runs.
  const utcHourKey = now.toISOString().slice(0, 13); // YYYY-MM-DDTHH
  const utcQuarter = Math.floor(now.getUTCMinutes() / 15);

  const jobsToInsert: Array<{
    jobType: string;
    idempotencyKey: string;
    payload: Record<string, unknown>;
    nextRunAt: Date;
  }> = [
    {
      jobType: "rss_ingest",
      idempotencyKey: `rss:${utcHourKey}-q${utcQuarter}`,
      payload: {},
      nextRunAt: now,
    },
  ];

  const userIds = allUsers.map((u) => u.id);
  const prefsRows =
    userIds.length > 0
      ? await db
          .select({
            userId: userPreferences.userId,
            morningTime: userPreferences.morningTime,
            eveningTime: userPreferences.eveningTime,
          })
          .from(userPreferences)
          .where(inArray(userPreferences.userId, userIds))
      : [];
  const prefsByUser = new Map(prefsRows.map((p) => [p.userId, p]));

  for (const user of allUsers) {
    const prefs = prefsByUser.get(user.id);
    const morningTime = prefs?.morningTime || "08:00";
    const eveningTime = prefs?.eveningTime || "20:00";
    const [mH, mM] = morningTime.split(":").map(Number);
    const [eH, eM] = eveningTime.split(":").map(Number);

    const morningAt = berlinWallClockToUtc(
      parts.year,
      parts.month,
      parts.day,
      Number.isFinite(mH) ? mH : 8,
      Number.isFinite(mM) ? mM : 0,
    );
    const eveningAt = berlinWallClockToUtc(
      parts.year,
      parts.month,
      parts.day,
      Number.isFinite(eH) ? eH : 20,
      Number.isFinite(eM) ? eM : 0,
    );

    if (now.getTime() >= morningAt.getTime()) {
      jobsToInsert.push({
        jobType: "morning_briefing",
        idempotencyKey: `morning:${user.id}:${dateKey}`,
        payload: { userId: user.id, edition: "morning" },
        nextRunAt: morningAt,
      });
    }

    if (now.getTime() >= eveningAt.getTime()) {
      jobsToInsert.push({
        jobType: "evening_briefing",
        idempotencyKey: `evening:${user.id}:${dateKey}`,
        payload: { userId: user.id, edition: "evening" },
        nextRunAt: eveningAt,
      });
    }

    jobsToInsert.push({
      jobType: "monitoring_check",
      idempotencyKey: `monitoring:${user.id}:${utcHourKey}`,
      payload: { userId: user.id },
      nextRunAt: now,
    });
  }

  if (jobsToInsert.length > 0) {
    await db
      .insert(scheduledJobs)
      .values(jobsToInsert)
      .onConflictDoNothing({ target: scheduledJobs.idempotencyKey });
  }
}

/** Removes expired sessions, rate-limit buckets, stale runs and old raw articles. */
export async function cleanupExpiredData(now: Date = new Date()): Promise<void> {
  const cutoff14d = new Date(now.getTime() - 14 * 24 * 3600_000);
  const cutoff30d = new Date(now.getTime() - 30 * 24 * 3600_000);
  const cutoff45d = new Date(now.getTime() - 45 * 24 * 3600_000);
  const staleRunCutoff = new Date(now.getTime() - 15 * 60_000);

  await Promise.all([
    db.delete(sessions).where(lt(sessions.expiresAt, now)),
    db.delete(rateLimits).where(lt(rateLimits.resetAt, now)),
    db
      .delete(scheduledJobs)
      .where(
        and(
          inArray(scheduledJobs.status, ["completed", "failed"]),
          lt(scheduledJobs.createdAt, cutoff14d),
        ),
      ),
    db
      .update(researchRuns)
      .set({
        status: "failed",
        errorMessage: "Zeitüberschreitung oder Worker-Neustart.",
        finishedAt: now,
      })
      .where(
        and(
          eq(researchRuns.status, "running"),
          lt(researchRuns.startedAt, staleRunCutoff),
        ),
      ),
    db.delete(researchRuns).where(lt(researchRuns.startedAt, cutoff30d)),
    db.delete(notifications).where(lt(notifications.createdAt, cutoff30d)),
    db.delete(rawArticles).where(lt(rawArticles.fetchedAt, cutoff45d)),
    db.delete(storyClusters).where(lt(storyClusters.createdAt, cutoff45d)),
  ]);
}

export async function tickScheduler(workerId = "web-cron"): Promise<{
  processed: number;
  failed: number;
}> {
  const now = new Date();
  await enqueueDueJobs(now);
  // Run cleanup in the :45 slot (never at :00 when morning/evening briefings fire)
  // so Cloudflare Workers stays well below its 50-subrequest Free tier cap.
  if (now.getUTCMinutes() >= 45) {
    await cleanupExpiredData(now).catch((err) =>
      console.error("[tageslage.scheduler] Cleanup fehlgeschlagen:", err),
    );
  }

  const staleLockCutoff = new Date(now.getTime() - 10 * 60_000);
  // A worker that dies mid-job never reaches the catch block below. Without this,
  // such a job is re-claimed forever and starves every job behind it.
  await db
    .update(scheduledJobs)
    .set({
      status: "failed",
      lockedAt: null,
      lastError: "Abgebrochen: Worker beendet oder Zeitüberschreitung.",
    })
    .where(
      and(
        eq(scheduledJobs.status, "running"),
        lt(scheduledJobs.lockedAt, staleLockCutoff),
        gte(scheduledJobs.attempts, scheduledJobs.maxAttempts),
      ),
    );

  // rss_ingest and monitoring_check are periodic: a newer run does the same work,
  // so an old pending one is dead weight. Without this, a backlog of them queues
  // in front of the briefings (oldest first) and the briefing runs hours late.
  const supersededCutoff = new Date(now.getTime() - 30 * 60_000);
  await db
    .delete(scheduledJobs)
    .where(
      and(
        eq(scheduledJobs.status, "pending"),
        inArray(scheduledJobs.jobType, ["rss_ingest", "monitoring_check"]),
        lt(scheduledJobs.nextRunAt, supersededCutoff),
      ),
    );

  // Stay comfortably inside Cloudflare Workers' 50-subrequest Free tier limit per cron tick.
  const maxJobsPerTick = isCloudflareWorkers() ? 2 : 5;

  const dueJobs = await db
    .select()
    .from(scheduledJobs)
    .where(
      and(
        or(
          eq(scheduledJobs.status, "pending"),
          and(
            eq(scheduledJobs.status, "running"),
            lt(scheduledJobs.lockedAt, staleLockCutoff),
          ),
        ),
        lte(scheduledJobs.nextRunAt, now),
        or(
          isNull(scheduledJobs.lockedAt),
          lt(scheduledJobs.lockedAt, staleLockCutoff),
        ),
      ),
    )
    // Briefings are what users wait for, so they go first; the rest by age.
    .orderBy(
      sql`case when ${scheduledJobs.jobType} in ('morning_briefing', 'evening_briefing') then 0 else 1 end`,
      asc(scheduledJobs.nextRunAt),
      asc(scheduledJobs.id),
    )
    .limit(maxJobsPerTick);

  let processed = 0;
  let failed = 0;

  for (const job of dueJobs) {
    const claimId = `${workerId}-${job.id}-${Date.now()}`;
    const locked = await db
      .update(scheduledJobs)
      .set({
        status: "running",
        lockedAt: new Date(),
        lockedBy: claimId,
        attempts: job.attempts + 1,
      })
      .where(
        and(
          eq(scheduledJobs.id, job.id),
          // Atomic claim: only succeeds while the job is still unclaimed or its lock is stale.
          or(
            eq(scheduledJobs.status, "pending"),
            and(
              eq(scheduledJobs.status, "running"),
              lt(scheduledJobs.lockedAt, staleLockCutoff),
            ),
          ),
        ),
      )
      .returning();

    if (locked.length === 0) continue;

    const startedAt = Date.now();
    console.log(`[tageslage.scheduler] Job ${job.id} (${job.jobType}) gestartet`);
    try {
      const payload = job.payload as { userId?: number };
      const userId = payload.userId ?? (await ensureBootstrapOwner());

      if (job.jobType === "morning_briefing") {
        const res = await runBriefingPipeline({
          userId,
          edition: "morning",
          skipIngest: true,
        });
        if (res && res.articlesPublished > 0) {
          await sendPushToUser(userId, {
            title: "tageslage. Morgen-Briefing",
            body: `${res.articlesPublished} neue Entwicklungen stehen bereit.`,
            url: "/",
          }).catch(() => null);
        }
      } else if (job.jobType === "evening_briefing") {
        const res = await runBriefingPipeline({
          userId,
          edition: "evening",
          skipIngest: true,
        });
        if (res && res.articlesPublished > 0) {
          await sendPushToUser(userId, {
            title: "tageslage. Abend-Briefing",
            body: `${res.articlesPublished} neue Entwicklungen stehen bereit.`,
            url: "/",
          }).catch(() => null);
        }
      } else if (job.jobType === "monitoring_check") {
        await runMonitoringChecks({ userId, skipIngest: true });
      } else if (job.jobType === "rss_ingest") {
        await ingestRssSources(10);
      }

      await db
        .update(scheduledJobs)
        .set({
          status: "completed",
          lockedAt: null,
          completedAt: new Date(),
          lastError: null,
        })
        .where(
          and(
            eq(scheduledJobs.id, job.id),
            eq(scheduledJobs.lockedBy, claimId),
          ),
        );

      processed += 1;
      console.log(
        `[tageslage.scheduler] Job ${job.id} fertig in ${Date.now() - startedAt} ms`,
      );

      // On Cloudflare Workers Free (50 subrequest cap), stop after any heavy job
      // so the next 15-min tick finishes the remaining queue safely.
      if (
        isCloudflareWorkers() &&
        (job.jobType === "rss_ingest" ||
          job.jobType === "morning_briefing" ||
          job.jobType === "evening_briefing")
      ) {
        break;
      }
    } catch (err) {
      failed += 1;
      console.error(`[tageslage.scheduler] Job ${job.id} fehlgeschlagen:`, err);
      const msg = err instanceof Error ? err.message : "Job-Fehler";
      const nextAttempts = job.attempts + 1;
      const exhausted = nextAttempts >= job.maxAttempts;
      const backoffMs = Math.min(30 * 60_000, nextAttempts * 2 * 60_000);

      await db
        .update(scheduledJobs)
        .set({
          status: exhausted ? "failed" : "pending",
          lockedAt: null,
          lastError: msg.slice(0, 400),
          nextRunAt: new Date(Date.now() + backoffMs),
        })
        .where(
          and(
            eq(scheduledJobs.id, job.id),
            eq(scheduledJobs.lockedBy, claimId),
          ),
        );
    }
  }

  return { processed, failed };
}
