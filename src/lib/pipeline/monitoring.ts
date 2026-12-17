import { and, desc, eq, gte } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  DEFAULT_AI_CONFIG,
  monitoringEvents,
  monitoringTopics,
  notifications,
  rawArticles,
  sources,
  userPreferences,
} from "@/db/schema";
import { decryptUserApiKeys, runStructuredAiTask } from "@/lib/ai/providers";
import { wrapUntrustedContext } from "@/lib/security/prompt-guard";
import { ingestRssSources } from "./rss";

const MonitoringAssessmentSchema = z.object({
  meaningfulChange: z.boolean(),
  significanceScore: z.number().min(0).max(1),
  changeType: z.enum(["new", "update", "legislative", "judicial", "statement"]),
  title: z.string().min(8).max(160),
  summary: z.string().min(30).max(800),
  impactBalanced: z.string().min(20).max(600),
  updatedBaselineSummary: z.string().min(20).max(600),
});

export async function runMonitoringChecks(opts: {
  userId: number;
  topicId?: number;
}): Promise<{ checked: number; changesDetected: number }> {
  await ingestRssSources(8);

  const topics = await db
    .select()
    .from(monitoringTopics)
    .where(
      opts.topicId
        ? and(
            eq(monitoringTopics.userId, opts.userId),
            eq(monitoringTopics.id, opts.topicId),
          )
        : and(
            eq(monitoringTopics.userId, opts.userId),
            eq(monitoringTopics.status, "active"),
          ),
    );

  if (topics.length === 0) {
    return { checked: 0, changesDetected: 0 };
  }

  const [prefs] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, opts.userId))
    .limit(1);

  const since = new Date(Date.now() - 48 * 3_600_000);
  const recentRaw = await db
    .select({
      id: rawArticles.id,
      title: rawArticles.title,
      canonicalUrl: rawArticles.canonicalUrl,
      summarySnippet: rawArticles.summarySnippet,
      publishedAt: rawArticles.publishedAt,
      sourceName: sources.name,
    })
    .from(rawArticles)
    .leftJoin(sources, eq(rawArticles.sourceId, sources.id))
    .where(gte(rawArticles.fetchedAt, since))
    .orderBy(desc(rawArticles.publishedAt))
    .limit(120);

  let checked = 0;
  let changesDetected = 0;

  for (const topic of topics) {
    checked += 1;
    const keywords = (topic.keywords || []).map((k) => k.toLowerCase());
    const titleWords = topic.title
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4);
    const matchTerms = keywords.length > 0 ? keywords : titleWords;

    const matching = recentRaw.filter((art) => {
      const hay = `${art.title} ${art.summarySnippet}`.toLowerCase();
      return matchTerms.some((term) => hay.includes(term));
    });

    await db
      .update(monitoringTopics)
      .set({ lastCheckedAt: new Date(), updatedAt: new Date() })
      .where(eq(monitoringTopics.id, topic.id));

    if (matching.length === 0) continue;

    // Avoid repeating identical events
    const existingEvents = await db
      .select({ title: monitoringEvents.title })
      .from(monitoringEvents)
      .where(eq(monitoringEvents.topicId, topic.id))
      .orderBy(desc(monitoringEvents.detectedAt))
      .limit(10);

    const lead = matching[0];
    if (
      existingEvents.some((e) =>
        e.title.toLowerCase().includes(lead.title.toLowerCase().slice(0, 28)),
      )
    ) {
      continue;
    }

    const context = matching
      .slice(0, 3)
      .map((m) =>
        wrapUntrustedContext(
          m.sourceName || "Quelle",
          m.canonicalUrl,
          `Titel: ${m.title}\nText: ${m.summarySnippet}`,
        ),
      )
      .join("\n\n");

    const aiResult = await runStructuredAiTask({
      userId: opts.userId,
      task: "verification",
      aiConfig: prefs?.aiConfig ?? DEFAULT_AI_CONFIG,
      userKeys: decryptUserApiKeys(prefs?.encryptedApiKeys),
      schema: MonitoringAssessmentSchema,
      system: `Du prüfst Nachrichten auf wesentliche, verifizierte Änderungen für ein Monitoring-Thema in Deutsch.
Melde meaningfulChange=true NUR dann, wenn eine echte neue Entwicklung vorliegt (z.B. Gesetzesentwurf, Abstimmung, Urteil, offizielle Stellungnahme).`,
      prompt: `Monitoring-Thema: ${topic.title}
Anweisungen: ${topic.instructions}
Bisheriger Stand: ${topic.previousSummary}
Schwellenwert: ${topic.relevanceThreshold}

Gefundene Meldungen:
${context}`,
      dailyTokenLimit: prefs?.dailyTokenLimit,
      dailySpendLimitUsd: prefs?.dailySpendLimitUsd,
    });

    if (aiResult) {
      if (
        !aiResult.data.meaningfulChange ||
        aiResult.data.significanceScore < topic.relevanceThreshold
      ) {
        continue;
      }

      await db.insert(monitoringEvents).values({
        topicId: topic.id,
        title: aiResult.data.title,
        summary: aiResult.data.summary,
        impactBalanced: aiResult.data.impactBalanced,
        changeType: aiResult.data.changeType,
        sourceLinks: matching.slice(0, 3).map((m) => ({
          title: m.title,
          url: m.canonicalUrl,
          publisher: m.sourceName || "Quelle",
        })),
        significanceScore: aiResult.data.significanceScore,
        notified: topic.notifyOnChange,
        isDemo: false,
      });

      await db
        .update(monitoringTopics)
        .set({
          previousSummary: aiResult.data.updatedBaselineSummary,
          lastChangedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(monitoringTopics.id, topic.id));

      if (topic.notifyOnChange) {
        await db.insert(notifications).values({
          userId: opts.userId,
          title: `Monitoring-Update: ${topic.title}`,
          body: aiResult.data.title,
          linkUrl: `/monitoring/${topic.id}`,
          type: "monitoring",
        });
      }

      changesDetected += 1;
    } else {
      // Deterministic keyword match fallback when no AI key is configured
      await db.insert(monitoringEvents).values({
        topicId: topic.id,
        title: lead.title,
        summary:
          lead.summarySnippet ||
          "Neue passende Meldung über konfigurierte RSS-Quellen entdeckt.",
        impactBalanced:
          "Automatischer Treffer über Stichwort-Abgleich (für eine ausgewogene KI-Bewertung API-Schlüssel oder Ollama konfigurieren).",
        changeType: "update",
        sourceLinks: matching.slice(0, 3).map((m) => ({
          title: m.title,
          url: m.canonicalUrl,
          publisher: m.sourceName || "Quelle",
        })),
        significanceScore: 0.7,
        notified: topic.notifyOnChange,
        isDemo: false,
      });

      await db
        .update(monitoringTopics)
        .set({
          lastChangedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(monitoringTopics.id, topic.id));

      changesDetected += 1;
    }
  }

  return { checked, changesDetected };
}
