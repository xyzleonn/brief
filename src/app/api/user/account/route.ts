import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { destroyUserSession, getSessionUser } from "@/lib/auth/session";

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  await destroyUserSession();
  await db.delete(users).where(eq(users.id, user.id));

  return NextResponse.json({ ok: true, deleted: true });
}
