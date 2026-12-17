import { NextResponse } from "next/server";
import { count, desc, eq } from "drizzle-orm";
import { db, ensureDatabaseSchema } from "@/db";
import { scheduledJobs } from "@/db/schema";

export async function GET() {
  const startedAt = Date.now();
  try {
    await ensureDatabaseSchema();
    const [{ value: failed }] = await db
      .select({ value: count() })
      .from(scheduledJobs)
      .where(eq(scheduledJobs.status, "failed"));
    const [last] = await db
      .select({ completedAt: scheduledJobs.completedAt })
      .from(scheduledJobs)
      .where(eq(scheduledJobs.status, "completed"))
      .orderBy(desc(scheduledJobs.completedAt))
      .limit(1);

    const lastAt = last?.completedAt ?? null;
    // The scheduler ticks every 15 minutes; no completed job for an hour (or never succeeded while failing) means it is degraded.
    const stale = lastAt
      ? Date.now() - lastAt.getTime() > 60 * 60_000
      : failed > 0;

    return NextResponse.json(
      {
        status: stale ? "degraded" : "ok",
        service: "tageslage",
        db: { ok: true, latencyMs: Date.now() - startedAt },
        scheduler: { lastCompletedAt: lastAt, failedJobs: failed, stale },
      },
      { status: stale ? 503 : 200 },
    );
  } catch (err) {
    console.error("[tageslage.health] Prüfung fehlgeschlagen:", err);
    // Details stay in the log; the public response must not leak internals.
    return NextResponse.json(
      { status: "error", service: "tageslage", db: { ok: false } },
      { status: 500 },
    );
  }
}
