import { NextResponse } from "next/server";
import { ensureBootstrapOwner } from "@/db/seed";
import { ingestRssSources } from "@/lib/pipeline/rss";
import { checkRateLimit } from "@/lib/security/rate-limit";

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for") || "local";
  const rl = checkRateLimit(`live-refresh:${ip}`, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Bitte einen Moment warten vor der nächsten Aktualisierung." },
      { status: 429 },
    );
  }

  await ensureBootstrapOwner();
  const stats = await ingestRssSources(8);
  return NextResponse.json({ ok: true, ...stats });
}
