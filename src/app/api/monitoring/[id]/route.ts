import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { monitoringTopics } from "@/db/schema";
import { getSessionUser } from "@/lib/auth/session";

const PatchTopicSchema = z.object({
  status: z.enum(["active", "paused", "archived"]).optional(),
  instructions: z.string().min(10).max(2000).optional(),
  checkFrequencyMinutes: z.number().int().min(30).max(10080).optional(),
  notifyOnChange: z.boolean().optional(),
  relevanceThreshold: z.number().min(0.1).max(1).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  const { id } = await context.params;
  const topicId = Number(id);
  if (!Number.isInteger(topicId) || topicId <= 0) {
    return NextResponse.json({ error: "Ungültige Thema-ID." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = PatchTopicSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Ungültige Daten." }, { status: 400 });
  }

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

  if (!updated) {
    return NextResponse.json({ error: "Nicht gefunden." }, { status: 404 });
  }

  return NextResponse.json({ topic: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  const { id } = await context.params;
  const topicId = Number(id);
  if (!Number.isInteger(topicId) || topicId <= 0) {
    return NextResponse.json({ error: "Ungültige Thema-ID." }, { status: 400 });
  }

  await db
    .delete(monitoringTopics)
    .where(
      and(
        eq(monitoringTopics.id, topicId),
        eq(monitoringTopics.userId, user.id),
      ),
    );

  return NextResponse.json({ ok: true });
}
