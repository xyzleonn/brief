import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookmarks, generatedArticles, rawArticles } from "@/db/schema";
import { apiRoute, jsonError, parseId } from "@/lib/api/route";

export const POST = apiRoute<{ id: string }>(
  { rateLimit: { bucket: "bookmark", limit: 60 } },
  async ({ request, user, params }) => {
    const targetId = parseId(params.id);
    if (!targetId) return jsonError("Ungültige Artikel-ID.", 400);

    const body = (await request.json().catch(() => null)) as {
      kind?: string;
    } | null;
    const kind = body?.kind === "live" ? "live" : "briefing";

    if (kind === "live") {
      const [rawArticle] = await db
        .select({ id: rawArticles.id })
        .from(rawArticles)
        .where(eq(rawArticles.id, targetId))
        .limit(1);

      if (!rawArticle) {
        return jsonError("Meldung nicht gefunden.", 404);
      }

      const existing = await db
        .select({ id: bookmarks.id })
        .from(bookmarks)
        .where(
          and(
            eq(bookmarks.userId, user.id),
            eq(bookmarks.rawArticleId, targetId),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        await db.delete(bookmarks).where(eq(bookmarks.id, existing[0].id));
        return NextResponse.json({ bookmarked: false, kind: "live" });
      }

      await db
        .insert(bookmarks)
        .values({ userId: user.id, rawArticleId: targetId })
        .onConflictDoNothing({
          target: [bookmarks.userId, bookmarks.rawArticleId],
        });
      return NextResponse.json({ bookmarked: true, kind: "live" });
    }

    const [ownedArticle] = await db
      .select({ id: generatedArticles.id })
      .from(generatedArticles)
      .where(
        and(
          eq(generatedArticles.id, targetId),
          eq(generatedArticles.userId, user.id),
        ),
      )
      .limit(1);

    if (!ownedArticle) {
      return jsonError("Artikel nicht gefunden.", 404);
    }

    const existing = await db
      .select({ id: bookmarks.id })
      .from(bookmarks)
      .where(
        and(eq(bookmarks.userId, user.id), eq(bookmarks.articleId, targetId)),
      )
      .limit(1);

    if (existing.length > 0) {
      await db.delete(bookmarks).where(eq(bookmarks.id, existing[0].id));
      return NextResponse.json({ bookmarked: false, kind: "briefing" });
    }

    await db
      .insert(bookmarks)
      .values({ userId: user.id, articleId: targetId })
      .onConflictDoNothing({
        target: [bookmarks.userId, bookmarks.articleId],
      });
    return NextResponse.json({ bookmarked: true, kind: "briefing" });
  },
);
