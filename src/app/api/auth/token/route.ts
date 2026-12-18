import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bookmarks, interests, sessions, userPreferences, users } from "@/db/schema";
import {
  ensureBootstrapOwner,
  seedDemoBriefingIfEmpty,
  seedUserDefaults,
} from "@/db/seed";
import { apiRoute } from "@/lib/api/route";
import { createUserSession } from "@/lib/auth/session";
import { generateSyncToken, hashSyncToken } from "@/lib/auth/token";
import { checkRateLimitPersistent } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/client-ip";
import { slugify } from "@/lib/utils";

const CreateTokenSchema = z.object({
  name: z.string().min(1).max(60).optional(),
  preferredLanguage: z.enum(["all", "de", "en"]).optional(),
  selectedTopics: z
    .array(
      z.object({
        slug: z.string().min(1).max(80),
        name: z.string().min(1).max(80),
        priority: z.number().int().min(1).max(10).default(8),
      }),
    )
    .max(30)
    .optional(),
  localBookmarkRawIds: z.array(z.number().int().positive()).max(50).optional(),
});

export async function POST(request: Request) {
  await ensureBootstrapOwner();
  const ip = getClientIp(request);
  const rl = await checkRateLimitPersistent(`token-create:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Zu viele Anfragen. Bitte kurz warten." },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => ({}));
  const parsed = CreateTokenSchema.safeParse(body);
  const name = parsed.success && parsed.data.name ? parsed.data.name.trim() : "Leser";

  const token = generateSyncToken();
  const tokenHash = hashSyncToken(token);

  const [user] = await db
    .insert(users)
    .values({
      email: null,
      tokenHash,
      name,
      passwordHash: "",
      role: "member",
    })
    .returning({
      id: users.id,
      name: users.name,
      role: users.role,
    });

  await seedUserDefaults(user.id);

  // Persist visitor language preference if already chosen locally
  if (parsed.success && parsed.data.preferredLanguage) {
    await db
      .update(userPreferences)
      .set({
        preferredLanguage: parsed.data.preferredLanguage,
        updatedAt: new Date(),
      })
      .where(eq(userPreferences.userId, user.id));
  }

  // Migrate locally bookmarked live articles into the new Sync-Token account
  if (
    parsed.success &&
    parsed.data.localBookmarkRawIds &&
    parsed.data.localBookmarkRawIds.length > 0
  ) {
    await db
      .insert(bookmarks)
      .values(
        parsed.data.localBookmarkRawIds.map((rawArticleId) => ({
          userId: user.id,
          rawArticleId,
        })),
      )
      .onConflictDoNothing();
  }

  // If visitor already picked topics locally, apply them immediately
  if (parsed.success && parsed.data.selectedTopics && parsed.data.selectedTopics.length > 0) {
    const selectedSlugs = new Set(parsed.data.selectedTopics.map((t) => t.slug));
    const existing = await db
      .select()
      .from(interests)
      .where(eq(interests.userId, user.id));

    for (const item of existing) {
      const shouldEnable = selectedSlugs.has(item.slug);
      if (item.enabled !== shouldEnable) {
        await db
          .update(interests)
          .set({ enabled: shouldEnable })
          .where(eq(interests.id, item.id));
      }
    }

    const existingSlugs = new Set(existing.map((e) => e.slug));
    let sortIdx = existing.length;
    const toInsert: Array<{
      userId: number;
      slug: string;
      name: string;
      priority: number;
      sortOrder: number;
      enabled: boolean;
    }> = [];
    for (const custom of parsed.data.selectedTopics) {
      const slug = (custom.slug || slugify(custom.name)).trim();
      if (slug && !existingSlugs.has(slug)) {
        existingSlugs.add(slug);
        toInsert.push({
          userId: user.id,
          slug,
          name: custom.name,
          priority: custom.priority,
          sortOrder: sortIdx++,
          enabled: true,
        });
      }
    }
    if (toInsert.length > 0) {
      await db.insert(interests).values(toInsert).onConflictDoNothing();
    }
  }

  await seedDemoBriefingIfEmpty(user.id);
  await createUserSession(user.id);

  return NextResponse.json({ token, user }, { status: 201 });
}

export const PATCH = apiRoute(
  { rateLimit: { bucket: "token-rotate", limit: 5 } },
  async ({ user }) => {
    const token = generateSyncToken();
    const tokenHash = hashSyncToken(token);

    await db
      .update(users)
      .set({ tokenHash, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    // Revoke all existing sessions and issue a fresh session for the current device
    await db.delete(sessions).where(eq(sessions.userId, user.id));
    await createUserSession(user.id);

    return NextResponse.json({ token });
  },
);
