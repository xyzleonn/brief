import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookmarks } from "@/db/schema";
import { apiRoute, jsonError, parseId } from "@/lib/api/route";

export const POST = apiRoute<{ id: string }>(
  { rateLimit: { bucket: "bookmark", limit: 60 } },
  async ({ user, params }) => {
    const articleId = parseId(params.id);
    if (!articleId) return jsonError("Ungültige Artikel-ID.", 400);

    const existing = await db
      .select()
      .from(bookmarks)
      .where(
        and(eq(bookmarks.userId, user.id), eq(bookmarks.articleId, articleId)),
      )
      .limit(1);

    if (existing.length > 0) {
      await db.delete(bookmarks).where(eq(bookmarks.id, existing[0].id));
      return NextResponse.json({ bookmarked: false });
    }

    await db.insert(bookmarks).values({ userId: user.id, articleId });
    return NextResponse.json({ bookmarked: true });
  },
);
