import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { interests, sources, userPreferences, type EncryptedUserApiKeys } from "@/db/schema";
import { getSessionUser } from "@/lib/auth/session";
import { encryptSecret } from "@/lib/security/encryption";
import { assertSafeExternalUrl } from "@/lib/security/ssrf";
import { slugify } from "@/lib/utils";

const TaskRouteSchema = z.object({
  provider: z.enum(["gemini", "openai", "nvidia", "openai-compatible", "ollama"]),
  model: z.string().min(1).max(120),
  fallbackProvider: z
    .enum(["gemini", "openai", "nvidia", "openai-compatible", "ollama", "none"])
    .optional(),
  fallbackModel: z.string().max(120).optional(),
});

const UpdateSettingsSchema = z.object({
  theme: z.enum(["light", "dark", "system"]).optional(),
  morningTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  eveningTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  preferredLanguage: z.enum(["all", "de", "en"]).optional(),
  researchDepth: z.enum(["lean", "balanced", "deep"]).optional(),
  dailyTokenLimit: z.number().int().min(1000).max(10_000_000).optional(),
  dailySpendLimitUsd: z.number().min(0.1).max(500).optional(),
  aiConfig: z
    .object({
      research: TaskRouteSchema,
      classification: TaskRouteSchema,
      summarization: TaskRouteSchema,
      verification: TaskRouteSchema,
      timeoutMs: z.number().int().min(5000).max(120000),
      maxRetries: z.number().int().min(0).max(5),
    })
    .optional(),
  byokKeys: z
    .object({
      gemini: z.string().max(300).optional(),
      openai: z.string().max(300).optional(),
      nvidia: z.string().max(300).optional(),
      openaiCompatibleKey: z.string().max(300).optional(),
      openaiCompatibleBaseUrl: z.string().max(300).optional(),
      ollamaBaseUrl: z.string().max(300).optional(),
    })
    .optional(),
  interests: z
    .array(
      z.object({
        id: z.number().int().optional(),
        name: z.string().min(2).max(80),
        slug: z.string().min(2).max(80).optional(),
        priority: z.number().int().min(1).max(10),
        sortOrder: z.number().int().min(0),
        enabled: z.boolean(),
      }),
    )
    .optional(),
  newSource: z
    .object({
      name: z.string().min(2).max(80),
      feedUrl: z.string().url(),
      categorySlug: z.string().min(2).max(80),
      sourceType: z.enum(["official", "journalism", "tech", "community"]).default("journalism"),
    })
    .optional(),
  toggleSourceId: z.number().int().optional(),
});

async function isSafeUrl(raw: string): Promise<boolean> {
  try {
    await assertSafeExternalUrl(raw);
    return true;
  } catch {
    return false;
  }
}

function badUrl(label: string) {
  return NextResponse.json(
    { error: `${label} ist ungültig oder nicht erlaubt.` },
    { status: 400 },
  );
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = UpdateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Ungültige Einstellungsdaten." },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const prefUpdates: Record<string, unknown> = { updatedAt: new Date() };
  if (data.theme) prefUpdates.theme = data.theme;
  if (data.morningTime) prefUpdates.morningTime = data.morningTime;
  if (data.eveningTime) prefUpdates.eveningTime = data.eveningTime;
  if (data.preferredLanguage)
    prefUpdates.preferredLanguage = data.preferredLanguage;
  if (data.researchDepth) prefUpdates.researchDepth = data.researchDepth;
  if (data.dailyTokenLimit !== undefined)
    prefUpdates.dailyTokenLimit = data.dailyTokenLimit;
  if (data.dailySpendLimitUsd !== undefined)
    prefUpdates.dailySpendLimitUsd = data.dailySpendLimitUsd;
  if (data.aiConfig) prefUpdates.aiConfig = data.aiConfig;

  if (data.byokKeys) {
    const [existingPrefs] = await db
      .select({ encryptedApiKeys: userPreferences.encryptedApiKeys })
      .from(userPreferences)
      .where(eq(userPreferences.userId, user.id))
      .limit(1);
    const current: EncryptedUserApiKeys = {
      ...(existingPrefs?.encryptedApiKeys ?? {}),
    };
    const updateSecret = (
      field: keyof EncryptedUserApiKeys,
      val: string | undefined,
    ) => {
      if (val === undefined) return;
      const trimmed = val.trim();
      if (trimmed === "") {
        delete current[field];
      } else {
        current[field] = encryptSecret(trimmed);
      }
    };
    updateSecret("gemini", data.byokKeys.gemini);
    updateSecret("openai", data.byokKeys.openai);
    updateSecret("nvidia", data.byokKeys.nvidia);
    updateSecret("openaiCompatibleKey", data.byokKeys.openaiCompatibleKey);
    if (data.byokKeys.openaiCompatibleBaseUrl !== undefined) {
      const u = data.byokKeys.openaiCompatibleBaseUrl.trim();
      if (u) {
        if (!(await isSafeUrl(u))) return badUrl("Basis-URL");
        current.openaiCompatibleBaseUrl = u;
      } else {
        delete current.openaiCompatibleBaseUrl;
      }
    }
    if (data.byokKeys.ollamaBaseUrl !== undefined) {
      const u = data.byokKeys.ollamaBaseUrl.trim();
      if (u) {
        // Only the owner may point Ollama at a private/local address.
        if (user.role !== "owner" && !(await isSafeUrl(u))) return badUrl("Ollama-URL");
        current.ollamaBaseUrl = u;
      } else {
        delete current.ollamaBaseUrl;
      }
    }
    prefUpdates.encryptedApiKeys = current;
  }

  if (Object.keys(prefUpdates).length > 1) {
    await db
      .update(userPreferences)
      .set(prefUpdates)
      .where(eq(userPreferences.userId, user.id));
  }

  if (data.interests) {
    await db.delete(interests).where(eq(interests.userId, user.id));
    for (const item of data.interests) {
      await db.insert(interests).values({
        userId: user.id,
        slug: item.slug || slugify(item.name),
        name: item.name,
        priority: item.priority,
        sortOrder: item.sortOrder,
        enabled: item.enabled,
      });
    }
  }

  if ((data.newSource || data.toggleSourceId) && user.role !== "owner") {
    // The sources table is shared by all users, so only the owner may change it.
    return NextResponse.json({ error: "Keine Berechtigung." }, { status: 403 });
  }

  if (data.newSource) {
    if (!(await isSafeUrl(data.newSource.feedUrl))) return badUrl("Feed-URL");
    const safeUrl = await assertSafeExternalUrl(data.newSource.feedUrl);
    await db
      .insert(sources)
      .values({
        name: data.newSource.name,
        url: safeUrl.origin,
        feedUrl: safeUrl.toString(),
        categorySlug: data.newSource.categorySlug,
        sourceType: data.newSource.sourceType,
      })
      .onConflictDoNothing({ target: sources.feedUrl });
  }

  if (data.toggleSourceId) {
    const [src] = await db
      .select()
      .from(sources)
      .where(eq(sources.id, data.toggleSourceId))
      .limit(1);
    if (src) {
      await db
        .update(sources)
        .set({ active: !src.active })
        .where(eq(sources.id, src.id));
    }
  }

  const updatedInterests = await db
    .select()
    .from(interests)
    .where(and(eq(interests.userId, user.id)))
    .orderBy(asc(interests.sortOrder));

  return NextResponse.json({ ok: true, interests: updatedInterests });
}
