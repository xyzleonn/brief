import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  ensureBootstrapOwner,
  seedDemoBriefingIfEmpty,
  seedUserDefaults,
} from "@/db/seed";
import { hashPassword } from "@/lib/auth/crypto";
import { createUserSession } from "@/lib/auth/session";
import { checkRateLimitPersistent } from "@/lib/security/rate-limit";
import { getClientIp } from "@/lib/security/client-ip";

const RegisterSchema = z.object({
  name: z.string().min(2).max(60),
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = await checkRateLimitPersistent(`register:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Zu viele Registrierungen. Bitte kurz warten." },
      { status: 429 },
    );
  }

  await ensureBootstrapOwner();
  const body = await request.json().catch(() => null);
  const parsed = RegisterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          "Bitte Name (mind. 2 Zeichen), gültige E-Mail und Passwort (mind. 8 Zeichen) angeben.",
      },
      { status: 400 },
    );
  }

  const email = parsed.data.email.toLowerCase();
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json(
      { error: "Diese E-Mail-Adresse ist bereits registriert." },
      { status: 409 },
    );
  }

  const [user] = await db
    .insert(users)
    .values({
      email,
      name: parsed.data.name.trim(),
      passwordHash: await hashPassword(parsed.data.password),
      role: "member",
    })
    .returning({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
    });

  await seedUserDefaults(user.id);
  await seedDemoBriefingIfEmpty(user.id);
  await createUserSession(user.id);

  return NextResponse.json({ user }, { status: 201 });
}
