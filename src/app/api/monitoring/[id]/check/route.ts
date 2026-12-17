import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { runMonitoringChecks } from "@/lib/pipeline/monitoring";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  const { id } = await context.params;
  const topicId = Number(id);
  if (!Number.isInteger(topicId) || topicId <= 0) {
    return NextResponse.json({ error: "Ungültige Thema-ID." }, { status: 400 });
  }

  const result = await runMonitoringChecks({ userId: user.id, topicId });
  return NextResponse.json(result);
}
