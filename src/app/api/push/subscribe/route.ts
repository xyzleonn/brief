import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { pushSubscriptions, userPreferences } from "@/db/schema";
import { apiRoute, jsonError } from "@/lib/api/route";
import { isBrowserPushEndpoint } from "@/lib/push/endpoint";
import { isWebPushConfigured } from "@/lib/push/webpush";

const SubSchema = z.object({
  endpoint: z.string().max(2048),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
});

export const POST = apiRoute(
  { rateLimit: { bucket: "push-subscribe", limit: 20 } },
  async ({ request, user }) => {
    const body = await request.json().catch(() => null);
    const parsed = SubSchema.safeParse(body);
    if (!parsed.success) return jsonError("Ungültige Push-Daten.", 400);

    if (!isWebPushConfigured()) return jsonError("Web Push ist nicht konfiguriert.", 503);
    if (!isBrowserPushEndpoint(parsed.data.endpoint)) {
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
