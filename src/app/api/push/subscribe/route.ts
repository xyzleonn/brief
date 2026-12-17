import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { pushSubscriptions, userPreferences } from "@/db/schema";
import { apiRoute, jsonError } from "@/lib/api/route";
import { assertSafeExternalUrl } from "@/lib/security/ssrf";

const SubSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export const POST = apiRoute(
  { rateLimit: { bucket: "push-subscribe", limit: 20 } },
  async ({ request, user }) => {
    const body = await request.json().catch(() => null);
    const parsed = SubSchema.safeParse(body);
    if (!parsed.success) return jsonError("Ungültige Push-Daten.", 400);

    try {
      const endpoint = await assertSafeExternalUrl(parsed.data.endpoint);
      if (endpoint.protocol !== "https:") throw new Error("https required");
    } catch {
      return jsonError("Ungültiger Push-Endpunkt.", 400);
    }

    const userAgent = request.headers.get("user-agent")?.slice(0, 200) || null;
    await db
      .insert(pushSubscriptions)
      .values({
        userId: user.id,
        endpoint: parsed.data.endpoint,
        p256dh: parsed.data.keys.p256dh,
        auth: parsed.data.keys.auth,
        userAgent,
      })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: {
          userId: user.id,
          p256dh: parsed.data.keys.p256dh,
          auth: parsed.data.keys.auth,
          userAgent,
        },
      });

    await db
      .update(userPreferences)
      .set({ pushEnabled: true, updatedAt: new Date() })
      .where(eq(userPreferences.userId, user.id));

    return NextResponse.json({ ok: true });
  },
);
