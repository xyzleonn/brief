import { and, asc, eq, gte, inArray, isNull, lte, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { rateLimits, scheduledJobs, sessions, userPreferences, users } from "@/db/schema";
import { ensureBootstrapOwner } from "@/db/seed";
import { runBriefingPipeline } from "@/lib/pipeline/briefing";
import { runMonitoringChecks } from "@/lib/pipeline/monitoring";
import { ingestRssSources } from "@/lib/pipeline/rss";
import {
  berlinWallClockToUtc,
  getBerlinDateKey,
  getBerlinParts,
} from "@/lib/timezone";

export const ACTIVE_USER_WINDOW_DAYS = 14;

export async function enqueueDueJobs(now: Date = new Date()): Promise<void> {
  await ensureBootstrapOwner();
  // Briefings and monitoring cost LLM budget, so only owners and recently active
  // accounts get them. Token accounts that nobody opens stop generating cost.
  const activeSince = new Date(now.getTime() - ACTIVE_USER_WINDOW_DAYS * 24 * 3600_000);
  const allUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(or(eq(users.role, "owner"), gte(users.lastSeenAt, activeSince)));
  const parts = getBerlinParts(now);
  const dateKey = getBerlinDateKey(now);

  // RSS discovery is global (shared sources), so enqueue exactly one job per 15 minutes.
  const quarter = Math.floor(parts.minute / 15);
  const quarterKey = `${dateKey}-${String(parts.hour).padStart(2, "0")}-q${quarter}`;
  await db
    .insert(scheduledJobs)
    .values({
      jobType: "rss_ingest",
      idempotencyKey: `rss:${quarterKey}`,
      payload: {},
      nextRunAt: now,
    })
    .onConflictDoNothing({ target: scheduledJobs.idempotencyKey });

  for (const user of allUsers) {
    const [prefs] = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, user.id))
      .limit(1);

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
      await db
        .insert(scheduledJobs)
        .values({
          jobType: "morning_briefing",
          idempotencyKey: `morning:${user.id}:${dateKey}`,
          payload: { userId: user.id, edition: "morning" },
          nextRunAt: morningAt,
        })
        .onConflictDoNothing({ target: scheduledJobs.idempotencyKey });
    }

    if (now.getTime() >= eveningAt.getTime()) {
      await db
        .insert(scheduledJobs)
        .values({
          jobType: "evening_briefing",
          idempotencyKey: `evening:${user.id}:${dateKey}`,
          payload: { userId: user.id, edition: "evening" },
          nextRunAt: eveningAt,
        })
        .onConflictDoNothing({ target: scheduledJobs.idempotencyKey });
    }

    // Hourly monitoring check key
    const hourKey = `${dateKey}-${String(parts.hour).padStart(2, "0")}`;
    await db
      .insert(scheduledJobs)
      .values({
        jobType: "monitoring_check",
        idempotencyKey: `monitoring:${user.id}:${hourKey}`,
        payload: { userId: user.id },
        nextRunAt: now,
      })
      .onConflictDoNothing({ target: scheduledJobs.idempotencyKey });
  }
}

/** Removes expired sessions and finished jobs older than 14 days. */
export async function cleanupExpiredData(now: Date = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - 14 * 24 * 3600_000);
  await db.delete(sessions).where(lt(sessions.expiresAt, now));
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, now));
  await db
    .delete(scheduledJobs)
    .where(
      and(
        inArray(scheduledJobs.status, ["completed", "failed"]),
        lt(scheduledJobs.createdAt, cutoff),
      ),
    );
}

export async function tickScheduler(workerId = "web-cron"): Promise<{
  processed: number;
  failed: number;
}> {
  const now = new Date();
  await enqueueDueJobs(now);
  if (now.getUTCMinutes() < 15) {
    // Roughly once per hour, independent of how often ticks arrive.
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
    .orderBy(asc(scheduledJobs.nextRunAt), asc(scheduledJobs.id))
    .limit(5);

  let processed = 0;
  let failed = 0;

  for (const job of dueJobs) {
    const locked = await db
      .update(scheduledJobs)
      .set({
        status: "running",
        lockedAt: new Date(),
        lockedBy: workerId,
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
        await runBriefingPipeline({ userId, edition: "morning" });
      } else if (job.jobType === "evening_briefing") {
        await runBriefingPipeline({ userId, edition: "evening" });
      } else if (job.jobType === "monitoring_check") {
        await runMonitoringChecks({ userId });
      } else if (job.jobType === "rss_ingest") {
        await ingestRssSources(12);
      }

      await db
        .update(scheduledJobs)
        .set({
          status: "completed",
          lockedAt: null,
          completedAt: new Date(),
          lastError: null,
        })
        .where(eq(scheduledJobs.id, job.id));

      processed += 1;
      console.log(
        `[tageslage.scheduler] Job ${job.id} fertig in ${Date.now() - startedAt} ms`,
      );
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
        .where(eq(scheduledJobs.id, job.id));
    }
  }

  return { processed, failed };
}
