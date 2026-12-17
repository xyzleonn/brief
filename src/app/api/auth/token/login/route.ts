import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ensureBootstrapOwner } from "@/db/seed";
import { createUserSession } from "@/lib/auth/session";
import { hashSyncToken, isValidSyncToken } from "@/lib/auth/token";
import { checkRateLimitPersistent } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/client-ip";

const TokenLoginSchema = z.object({
  token: z.string().min(10).max(80),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = await checkRateLimitPersistent(`token-login:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Zu viele Anmeldeversuche. Bitte kurz warten." },
      { status: 429 },
    );
  }

  await ensureBootstrapOwner();
  const body = await request.json().catch(() => null);
  const parsed = TokenLoginSchema.safeParse(body);
  if (!parsed.success || !isValidSyncToken(parsed.data.token)) {
    return NextResponse.json(
      { error: "Ungültiges Token-Format (erwartet: tl_xxxx-xxxx-xxxx-xxxx)." },
      { status: 400 },
    );
  }

  const tokenHash = hashSyncToken(parsed.data.token);
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      role: users.role,
    })
    .from(users)
    .where(eq(users.tokenHash, tokenHash))
    .limit(1);

  if (!user) {
    return NextResponse.json(
      { error: "Kein Konto mit diesem Sync-Token gefunden." },
      { status: 404 },
    );
  }

  await createUserSession(user.id);
  return NextResponse.json({ user });
}
