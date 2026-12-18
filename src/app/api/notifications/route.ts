import { NextResponse } from "next/server";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { apiRoute, jsonError } from "@/lib/api/route";
import { formatGermanShortDateTime } from "@/lib/timezone";

const patchSchema = z
  .object({
    id: z.number().int().positive().optional(),
    all: z.boolean().optional(),
  })
  .refine((v) => v.all === true || typeof v.id === "number", {
    message: "Entweder id oder all=true muss angegeben werden.",
  });

export const GET = apiRoute(
  { rateLimit: { bucket: "notifications", limit: 60 } },
  async ({ user }) => {
    const [rows, [unreadRow]] = await Promise.all([
      db
        .select({
          id: notifications.id,
          type: notifications.type,
          title: notifications.title,
          body: notifications.body,
          linkUrl: notifications.linkUrl,
          readAt: notifications.readAt,
          createdAt: notifications.createdAt,
        })
        .from(notifications)
        .where(eq(notifications.userId, user.id))
        .orderBy(desc(notifications.createdAt))
        .limit(20),
      db
        .select({ value: count() })
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, user.id),
            isNull(notifications.readAt),
          ),
        ),
    ]);

    return NextResponse.json({
      unreadCount: Number(unreadRow?.value ?? 0),
      items: rows.map((r) => ({
        id: r.id,
        type: r.type,
        title: r.title,
        body: r.body,
        linkUrl: r.linkUrl,
        isRead: Boolean(r.readAt),
        createdAtLabel: formatGermanShortDateTime(r.createdAt),
      })),
    });
  },
);

export const PATCH = apiRoute(
  { rateLimit: { bucket: "notifications-patch", limit: 60 } },
  async ({ request, user }) => {
    const body = await request.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(
        parsed.error.issues[0]?.message || "Ungültige Eingabe.",
        400,
      );
    }

    const now = new Date();
    if (parsed.data.all) {
      await db
        .update(notifications)
        .set({ readAt: now })
        .where(
          and(
            eq(notifications.userId, user.id),
            isNull(notifications.readAt),
          ),
        );
    } else if (parsed.data.id) {
      await db
        .update(notifications)
        .set({ readAt: now })
        .where(
          and(
            eq(notifications.id, parsed.data.id),
            eq(notifications.userId, user.id),
          ),
        );
    }

    const [unreadRow] = await db
      .select({ value: count() })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, user.id),
          isNull(notifications.readAt),
        ),
      );

    return NextResponse.json({
      ok: true,
      unreadCount: Number(unreadRow?.value ?? 0),
    });
  },
);
