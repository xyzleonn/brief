import { NextResponse } from "next/server";
import { tickScheduler } from "@/lib/scheduler/runner";

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const result = await tickScheduler("http-cron");
  return NextResponse.json({ ok: true, ...result });
}
