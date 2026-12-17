import handler from "vinext/server/fetch-handler";
import { tickScheduler } from "./lib/scheduler/runner";

const worker = {
  fetch: handler.fetch,
  async scheduled(
    _controller: unknown,
    _env: unknown,
    ctx: { waitUntil: (p: Promise<unknown>) => void },
  ) {
    ctx.waitUntil(
      tickScheduler("cloudflare-cron").catch((err) => {
        console.error("[brief.cron] Scheduler tick failed:", err);
      }),
    );
  },
};

export default worker;
