import { NextResponse } from "next/server";
import { count, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { monitoringTopics } from "@/db/schema";
import { apiRoute, jsonError } from "@/lib/api/route";
import { slugify } from "@/lib/utils";

const MAX_TOPICS_PER_USER = 20;

const CreateTopicSchema = z.object({
  title: z.string().min(3).max(140),
  instructions: z.string().min(10).max(2000),
  checkFrequencyMinutes: z.number().int().min(30).max(10080).default(360),
  keywords: z.array(z.string().min(1)).max(20).default([]),
  preferredSources: z.array(z.string().min(1)).max(20).default([]),
  relevanceThreshold: z.number().min(0.1).max(1).default(0.65),
  notifyOnChange: z.boolean().default(true),
});

export const GET = apiRoute(
  { rateLimit: { bucket: "monitoring-list", limit: 60 } },
  async ({ user }) => {
    const topics = await db
      .select()
      .from(monitoringTopics)
      .where(eq(monitoringTopics.userId, user.id))
      .orderBy(desc(monitoringTopics.isDefault), desc(monitoringTopics.updatedAt));

    return NextResponse.json({ topics });
  },
);

export const POST = apiRoute(
  { rateLimit: { bucket: "monitoring-create", limit: 15 } },
  async ({ request, user }) => {
    const body = await request.json().catch(() => null);
    const parsed = CreateTopicSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Ungültige Eingaben für Monitoring-Thema.", 400);
    }

    const [{ value: existingCount }] = await db
      .select({ value: count() })
      .from(monitoringTopics)
      .where(eq(monitoringTopics.userId, user.id));

    if (existingCount >= MAX_TOPICS_PER_USER) {
      return jsonError(
        `Maximal ${MAX_TOPICS_PER_USER} Monitoring-Themen pro Konto erlaubt.`,
        400,
      );
    }

    const slug = `${slugify(parsed.data.title)}-${Date.now().toString(36)}`;
    const [topic] = await db
      .insert(monitoringTopics)
      .values({
        userId: user.id,
        slug,
        title: parsed.data.title,
        instructions: parsed.data.instructions,
        checkFrequencyMinutes: parsed.data.checkFrequencyMinutes,
        keywords: parsed.data.keywords,
        preferredSources: parsed.data.preferredSources,
        relevanceThreshold: parsed.data.relevanceThreshold,
        notifyOnChange: parsed.data.notifyOnChange,
        status: "active",
        previousSummary: "Thema neu angelegt. Erste Prüfung ausstehend.",
      })
      .returning();

    return NextResponse.json({ topic }, { status: 201 });
  },
);
