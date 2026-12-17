import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { readingHistory } from "@/db/schema";
import { getSessionUser } from "@/lib/auth/session";

const ReadSchema = z.object({
  readProgress: z.number().int().min(0).max(100).default(100),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  const { id } = await context.params;
  const articleId = Number(id);
  if (!Number.isInteger(articleId) || articleId <= 0) {
    return NextResponse.json({ error: "Ungültige Artikel-ID." }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = ReadSchema.safeParse(body);
  const progress = parsed.success ? parsed.data.readProgress : 100;

  const existing = await db
    .select()
    .from(readingHistory)
    .where(
      and(
        eq(readingHistory.userId, user.id),
        eq(readingHistory.articleId, articleId),
      ),
    )
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(readingHistory)
      .set({
        readProgress: progress,
        completedAt: progress >= 90 ? new Date() : existing[0].completedAt,
        lastReadAt: new Date(),
      })
      .where(eq(readingHistory.id, existing[0].id));
  } else {
    await db.insert(readingHistory).values({
      userId: user.id,
      articleId,
      readProgress: progress,
      completedAt: progress >= 90 ? new Date() : null,
      lastReadAt: new Date(),
    });
  }

  return NextResponse.json({ ok: true, readProgress: progress });
}
