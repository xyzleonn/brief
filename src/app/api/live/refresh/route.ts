import { NextResponse } from "next/server";
import { ensureBootstrapOwner } from "@/db/seed";
import { ingestRssSources } from "@/lib/pipeline/rss";
import { checkRateLimitPersistent } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/client-ip";

export async function POST(request: Request) {
  await ensureBootstrapOwner();
  const ip = getClientIp(request);
  const rl = await checkRateLimitPersistent(`live-refresh:${ip}`, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Bitte einen Moment warten vor der nächsten Aktualisierung." },
      { status: 429 },
    );
  }

  const global = await checkRateLimitPersistent("live-refresh:global", 6, 60_000);
  if (!global.allowed) {
    return NextResponse.json(
      { error: "Bitte einen Moment warten vor der nächsten Aktualisierung." },
      { status: 429 },
    );
  }

  const stats = await ingestRssSources(8);
  return NextResponse.json({ ok: true, ...stats });
}
