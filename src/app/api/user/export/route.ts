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
import { apiRoute } from "@/lib/api/route";

export const GET = apiRoute(
  { rateLimit: { bucket: "user-export", limit: 10 } },
  async ({ user }) => {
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
      .select({
        theme: userPreferences.theme,
        timezone: userPreferences.timezone,
        morningTime: userPreferences.morningTime,
        eveningTime: userPreferences.eveningTime,
        preferredLanguage: userPreferences.preferredLanguage,
        researchDepth: userPreferences.researchDepth,
        dailyTokenLimit: userPreferences.dailyTokenLimit,
        dailySpendLimitUsd: userPreferences.dailySpendLimitUsd,
        pushEnabled: userPreferences.pushEnabled,
        aiConfig: userPreferences.aiConfig,
        updatedAt: userPreferences.updatedAt,
      })
      .from(userPreferences)
      .where(eq(userPreferences.userId, user.id));

    const [
      userInterests,
      userTopics,
      userBookmarks,
      userHistory,
      userBriefings,
      userArticles,
    ] = await Promise.all([
      db.select().from(interests).where(eq(interests.userId, user.id)),
      db.select().from(monitoringTopics).where(eq(monitoringTopics.userId, user.id)),
      db.select().from(bookmarks).where(eq(bookmarks.userId, user.id)),
      db.select().from(readingHistory).where(eq(readingHistory.userId, user.id)),
      db.select().from(briefings).where(eq(briefings.userId, user.id)),
      db.select().from(generatedArticles).where(eq(generatedArticles.userId, user.id)),
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      profile,
      preferences: prefs ?? null,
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
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="tageslage-export-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    });
  },
);
