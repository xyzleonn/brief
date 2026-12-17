import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { monitoringTopics } from "@/db/schema";
import { getSessionUser } from "@/lib/auth/session";
import { slugify } from "@/lib/utils";

const CreateTopicSchema = z.object({
  title: z.string().min(3).max(140),
  instructions: z.string().min(10).max(2000),
  checkFrequencyMinutes: z.number().int().min(30).max(10080).default(360),
  keywords: z.array(z.string().min(1)).max(20).default([]),
  preferredSources: z.array(z.string().min(1)).max(20).default([]),
  relevanceThreshold: z.number().min(0.1).max(1).default(0.65),
  notifyOnChange: z.boolean().default(true),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  const topics = await db
    .select()
    .from(monitoringTopics)
    .where(eq(monitoringTopics.userId, user.id))
    .orderBy(desc(monitoringTopics.isDefault), desc(monitoringTopics.updatedAt));

  return NextResponse.json({ topics });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = CreateTopicSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Ungültige Eingaben für Monitoring-Thema." },
      { status: 400 },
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
}
