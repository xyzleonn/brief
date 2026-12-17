import handler from "vinext/server/fetch-handler";
import { tickScheduler } from "./lib/scheduler/runner";
import { isCrossSiteMutation } from "./lib/security/origin";
import { withSecurityHeaders } from "./lib/security/headers";

const worker = {
  async fetch(...args: Parameters<typeof handler.fetch>) {
    const request = args[0] as Request;
    if (isCrossSiteMutation(request)) {
      return withSecurityHeaders(
        Response.json({ error: "Cross-Site-Anfrage abgelehnt." }, { status: 403 }),
      );
    }
    const response = await handler.fetch(...args);
    return withSecurityHeaders(response, new URL(request.url).pathname);
  },
  async scheduled(
    _controller: unknown,
    _env: unknown,
    ctx: { waitUntil: (p: Promise<unknown>) => void },
  ) {
    ctx.waitUntil(
      tickScheduler("cloudflare-cron").catch((err) => {
        console.error("[tageslage.cron] Scheduler tick failed:", err);
      }),
    );
  },
};

export default worker;
