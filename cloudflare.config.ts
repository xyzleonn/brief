import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

// `--env staging` (pnpm deploy:staging) deploys a separate worker with its own
// secrets and database. Production keeps the historical name "brief".
export default defineConfig(({ mode }) => ({
  worker: defineWorker({
    name: mode === "staging" ? "brief-staging" : "brief",
    entrypoint: "./src/cloudflare-worker.ts",
    compatibilityDate: "2026-12-17",
    compatibilityFlags: ["nodejs_compat", "nodejs_compat_populate_process_env"],
    triggers: [triggers.scheduled({ schedule: "*/15 * * * *" })],
    // Cron runs are invisible without logs; this makes failures show up in Workers Logs.
    observability: { enabled: true },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: [
        "/*",
        "!/_next/static/*",
        "!/*/_next/static/*",
        "!/assets/*",
        "!/icons/*",
        "!/favicon.ico",
        "!/offline.html",
        "!/sw.js",
      ],
    },
    env: {
      ASSETS: bindings.assets(),
    },
  }),
}));
