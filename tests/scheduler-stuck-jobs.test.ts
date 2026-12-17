import { beforeAll, describe, expect, it, vi } from "vitest";

// The pipelines hit the network and LLMs; this test is only about job bookkeeping.
const ingest = vi.fn(async () => ({ discovered: 0, deduplicated: 0, errors: 0 }));
vi.mock("../src/lib/pipeline/rss", () => ({ ingestRssSources: ingest }));
vi.mock("../src/lib/pipeline/briefing", () => ({ runBriefingPipeline: vi.fn(async () => undefined) }));
vi.mock("../src/lib/pipeline/monitoring", () => ({ runMonitoringChecks: vi.fn(async () => undefined) }));

beforeAll(async () => {
  const { ensureBootstrapOwner } = await import("../src/db/seed");
  await ensureBootstrapOwner();
});

describe("scheduler with a job that kills its worker", () => {
  it("fails the exhausted stuck job and still processes the jobs behind it", async () => {
    const { db } = await import("../src/db");
    const { scheduledJobs } = await import("../src/db/schema");
    const { eq } = await import("drizzle-orm");

    const longAgo = new Date(Date.now() - 60 * 60_000);
    const [stuck] = await db
      .insert(scheduledJobs)
      .values({
        jobType: "rss_ingest",
        idempotencyKey: "stuck-job",
        payload: {},
        status: "running",
        attempts: 4,
        maxAttempts: 3,
        lockedAt: longAgo,
        nextRunAt: new Date(longAgo.getTime() - 60_000),
      })
      .returning({ id: scheduledJobs.id });
    const [waiting] = await db
      .insert(scheduledJobs)
      .values({
        jobType: "rss_ingest",
        idempotencyKey: "waiting-job",
        payload: {},
        nextRunAt: longAgo,
      })
      .returning({ id: scheduledJobs.id });

    const { tickScheduler } = await import("../src/lib/scheduler/runner");
    await tickScheduler("test");

    const [stuckAfter] = await db.select().from(scheduledJobs).where(eq(scheduledJobs.id, stuck.id));
    const [waitingAfter] = await db.select().from(scheduledJobs).where(eq(scheduledJobs.id, waiting.id));
    expect(stuckAfter.status).toBe("failed");
    expect(stuckAfter.lastError).toContain("Abgebrochen");
    expect(waitingAfter.status).toBe("completed");
  });
});
