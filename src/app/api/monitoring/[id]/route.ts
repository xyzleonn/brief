import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { monitoringTopics } from "@/db/schema";
import { apiRoute, jsonError, parseId } from "@/lib/api/route";

const PatchTopicSchema = z.object({
  status: z.enum(["active", "paused", "archived"]).optional(),
  instructions: z.string().min(10).max(2000).optional(),
  checkFrequencyMinutes: z.number().int().min(30).max(10080).optional(),
  notifyOnChange: z.boolean().optional(),
  relevanceThreshold: z.number().min(0.1).max(1).optional(),
});

export const PATCH = apiRoute<{ id: string }>(
  { rateLimit: { bucket: "monitoring-patch", limit: 30 } },
  async ({ request, user, params }) => {
    const topicId = parseId(params.id);
    if (!topicId) return jsonError("Ungültige Thema-ID.", 400);

    const body = await request.json().catch(() => null);
    const parsed = PatchTopicSchema.safeParse(body);
    if (!parsed.success) return jsonError("Ungültige Daten.", 400);

    const [updated] = await db
      .update(monitoringTopics)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(
        and(
          eq(monitoringTopics.id, topicId),
          eq(monitoringTopics.userId, user.id),
        ),
      )
      .returning();

    if (!updated) return jsonError("Nicht gefunden.", 404);
    return NextResponse.json({ topic: updated });
  },
);

export const DELETE = apiRoute<{ id: string }>(
  { rateLimit: { bucket: "monitoring-delete", limit: 20 } },
  async ({ user, params }) => {
    const topicId = parseId(params.id);
    if (!topicId) return jsonError("Ungültige Thema-ID.", 400);

    await db
      .delete(monitoringTopics)
      .where(
        and(
          eq(monitoringTopics.id, topicId),
          eq(monitoringTopics.userId, user.id),
        ),
      );

    return NextResponse.json({ ok: true });
  },
);
