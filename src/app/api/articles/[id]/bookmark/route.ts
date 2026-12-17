import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookmarks } from "@/db/schema";
import { getSessionUser } from "@/lib/auth/session";

export async function POST(
  _request: Request,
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
}
