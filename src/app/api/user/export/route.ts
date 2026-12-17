import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  bookmarks,
  briefings,
  generatedArticles,
  interests,
  monitoringTopics,
  readingHistory,
  userPreferences,
  users,
} from "@/db/schema";
import { getSessionUser } from "@/lib/auth/session";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  const [profile] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, user.id));

  const [prefs] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, user.id));
  const userInterests = await db
    .select()
    .from(interests)
    .where(eq(interests.userId, user.id));
  const userTopics = await db
    .select()
    .from(monitoringTopics)
    .where(eq(monitoringTopics.userId, user.id));
  const userBookmarks = await db
    .select()
    .from(bookmarks)
    .where(eq(bookmarks.userId, user.id));
  const userHistory = await db
    .select()
    .from(readingHistory)
    .where(eq(readingHistory.userId, user.id));
  const userBriefings = await db
    .select()
    .from(briefings)
    .where(eq(briefings.userId, user.id));
  const userArticles = await db
    .select()
    .from(generatedArticles)
    .where(eq(generatedArticles.userId, user.id));

  const payload = {
    exportedAt: new Date().toISOString(),
    profile,
    preferences: prefs,
    interests: userInterests,
    monitoringTopics: userTopics,
    bookmarks: userBookmarks,
    readingHistory: userHistory,
    briefings: userBriefings,
    articles: userArticles,
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="tageslage-export-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
