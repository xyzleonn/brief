import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ensureBootstrapOwner } from "@/db/seed";
import { verifyPassword } from "@/lib/auth/crypto";
import { createUserSession } from "@/lib/auth/session";
import { checkRateLimitPersistent } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/client-ip";

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = await checkRateLimitPersistent(`login:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Zu viele Anmeldeversuche. Bitte kurz warten." },
      { status: 429 },
    );
  }

  await ensureBootstrapOwner();
  const body = await request.json().catch(() => null);
  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Bitte gültige E-Mail und Passwort eingeben." },
      { status: 400 },
    );
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, parsed.data.email.toLowerCase()))
    .limit(1);

  const valid = user
    ? await verifyPassword(parsed.data.password, user.passwordHash)
    : false;
  if (!user || !valid) {
    return NextResponse.json(
      { error: "Anmeldedaten ungültig." },
      { status: 401 },
    );
  }

  await createUserSession(user.id);
  return NextResponse.json({
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
  });
}
