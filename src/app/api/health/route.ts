import { NextResponse } from "next/server";
import { ensureDatabaseSchema } from "@/db";

export async function GET() {
  try {
    await ensureDatabaseSchema();
    return NextResponse.json({ status: "ok", service: "brief" });
  } catch (err) {
    return NextResponse.json(
      {
        status: "error",
        message: err instanceof Error ? err.message : "DB error",
      },
      { status: 500 },
    );
  }
}
