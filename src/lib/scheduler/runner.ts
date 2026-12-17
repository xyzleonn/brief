import { and, eq, isNull, lte, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { scheduledJobs, userPreferences, users } from "@/db/schema";
import { ensureBootstrapOwner } from "@/db/seed";
import { runBriefingPipeline } from "@/lib/pipeline/briefing";
import { runMonitoringChecks } from "@/lib/pipeline/monitoring";
import { ingestRssSources } from "@/lib/pipeline/rss";
import {
  berlinWallClockToUtc,
  getBerlinDateKey,
  getBerlinParts,
} from "@/lib/timezone";

export async function enqueueDueJobs(now: Date = new Date()): Promise<void> {
  await ensureBootstrapOwner();
  const allUsers = await db.select({ id: users.id }).from(users);
  const parts = getBerlinParts(now);
  const dateKey = getBerlinDateKey(now);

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

    // 15-minute 24/7 RSS discovery job
    const quarter = Math.floor(parts.minute / 15);
    const quarterKey = `${dateKey}-${String(parts.hour).padStart(2, "0")}-q${quarter}`;
    await db
      .insert(scheduledJobs)
      .values({
        jobType: "rss_ingest",
        idempotencyKey: `rss:${quarterKey}`,
        payload: { userId: user.id },
        nextRunAt: now,
      })
      .onConflictDoNothing({ target: scheduledJobs.idempotencyKey });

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

export async function tickScheduler(workerId = "web-cron"): Promise<{
  processed: number;
  failed: number;
}> {
  const now = new Date();
  await enqueueDueJobs(now);

  const staleLockCutoff = new Date(now.getTime() - 10 * 60_000);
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
      .where(eq(scheduledJobs.id, job.id))
      .returning();

    if (locked.length === 0) continue;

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
    } catch (err) {
      failed += 1;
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
