import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { runBriefingPipeline } from "@/lib/pipeline/briefing";
import { sendPushToUser } from "@/lib/push/webpush";
import { checkRateLimit } from "@/lib/security/rate-limit";

const GenerateSchema = z.object({
  edition: z.enum(["morning", "evening"]).default("morning"),
  force: z.boolean().default(true),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  const rl = checkRateLimit(`generate:${user.id}`, 6, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate-Limit erreicht. Bitte einen Moment warten." },
      { status: 429 },
    );
  }

  const body = await request.json().catch(() => ({}));
  const parsed = GenerateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Ungültige Parameter." }, { status: 400 });
  }

  const result = await runBriefingPipeline({
    userId: user.id,
    edition: parsed.data.edition,
    force: parsed.data.force,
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
}
