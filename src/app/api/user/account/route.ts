import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { apiRoute, jsonError } from "@/lib/api/route";
import { destroyUserSession } from "@/lib/auth/session";

export const DELETE = apiRoute(
  { rateLimit: { bucket: "account-delete", limit: 5 } },
  async ({ user }) => {
    if (user.role === "owner") {
      return jsonError(
        "Das System-Owner-Konto kann nicht über die Oberfläche gelöscht werden.",
        403,
      );
    }
    await destroyUserSession();
    await db.delete(users).where(eq(users.id, user.id));
    return NextResponse.json({ ok: true, deleted: true });
  },
);
