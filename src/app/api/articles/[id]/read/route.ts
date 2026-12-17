import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { generatedArticles, readingHistory } from "@/db/schema";
import { apiRoute, jsonError, parseId } from "@/lib/api/route";

const ReadSchema = z.object({
  readProgress: z.number().int().min(0).max(100).default(100),
});

export const POST = apiRoute<{ id: string }>(
  { rateLimit: { bucket: "read", limit: 120 } },
  async ({ request, user, params }) => {
    const articleId = parseId(params.id);
    if (!articleId) return jsonError("Ungültige Artikel-ID.", 400);

    const [ownedArticle] = await db
      .select({ id: generatedArticles.id })
      .from(generatedArticles)
      .where(
        and(
          eq(generatedArticles.id, articleId),
          eq(generatedArticles.userId, user.id),
        ),
      )
      .limit(1);

    if (!ownedArticle) {
      return jsonError("Artikel nicht gefunden.", 404);
    }

    const body = await request.json().catch(() => ({}));
    const parsed = ReadSchema.safeParse(body);
    const progress = parsed.success ? parsed.data.readProgress : 100;
    const now = new Date();

    await db
      .insert(readingHistory)
      .values({
        userId: user.id,
        articleId,
        readProgress: progress,
        completedAt: progress >= 90 ? now : null,
        lastReadAt: now,
      })
      .onConflictDoUpdate({
        target: [readingHistory.userId, readingHistory.articleId],
        set: {
          readProgress: progress,
          completedAt: progress >= 90 ? now : undefined,
          lastReadAt: now,
        },
      });

    return NextResponse.json({ ok: true, readProgress: progress });
  },
);
