import { NextResponse } from "next/server";
import { apiRoute, jsonError, parseId } from "@/lib/api/route";
import { runMonitoringChecks } from "@/lib/pipeline/monitoring";

export const POST = apiRoute<{ id: string }>(
  { rateLimit: { bucket: "monitoring-check", limit: 6 } },
  async ({ user, params }) => {
    const topicId = parseId(params.id);
    if (!topicId) return jsonError("Ungültige Thema-ID.", 400);

    const result = await runMonitoringChecks({ userId: user.id, topicId });
    return NextResponse.json(result);
  },
);
