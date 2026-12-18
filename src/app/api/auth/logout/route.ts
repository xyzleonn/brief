import { NextResponse } from "next/server";
import { ensureDatabaseSchema } from "@/db";
import { destroyUserSession } from "@/lib/auth/session";

export async function POST() {
  await ensureDatabaseSchema();
  await destroyUserSession();
  return NextResponse.json({ ok: true });
}
