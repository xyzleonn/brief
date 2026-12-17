import { NextResponse } from "next/server";
import { z } from "zod";
import { apiRoute, jsonError } from "@/lib/api/route";
import { runBriefingPipeline } from "@/lib/pipeline/briefing";
import { isCloudflareWorkers } from "@/lib/security/ssrf";
import { sendPushToUser } from "@/lib/push/webpush";

const GenerateSchema = z.object({
  edition: z.enum(["morning", "evening"]).default("morning"),
  force: z.boolean().default(true),
});

export const POST = apiRoute(
  { rateLimit: { bucket: "generate", limit: 6 } },
  async ({ request, user }) => {
    const body = await request.json().catch(() => ({}));
    const parsed = GenerateSchema.safeParse(body);
    if (!parsed.success) return jsonError("Ungültige Parameter.", 400);

    const result = await runBriefingPipeline({
      userId: user.id,
      edition: parsed.data.edition,
      force: parsed.data.force,
      // The cron keeps feeds fresh; ingesting here as well would use up the
      // Workers subrequest budget before the briefing can be saved.
      skipIngest: isCloudflareWorkers(),
    });

    if (result.articlesPublished > 0) {
      await sendPushToUser(user.id, {
        title:
          parsed.data.edition === "morning"
            ? "tageslage. Morgen-Briefing"
            : "tageslage. Abend-Briefing",
        body: `${result.articlesPublished} neue Entwicklungen wurden veröffentlicht.`,
        url: "/",
      }).catch(() => null);
    }

    return NextResponse.json(result);
  },
);
