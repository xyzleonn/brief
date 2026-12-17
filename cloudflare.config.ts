import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "brief",
    entrypoint: "./src/cloudflare-worker.ts",
    compatibilityDate: "2026-12-17",
    compatibilityFlags: ["nodejs_compat", "nodejs_compat_populate_process_env"],
    triggers: [triggers.scheduled({ schedule: "*/15 * * * *" })],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*", "!/icons/*", "!/offline.html"],
    },
    env: {
      ASSETS: bindings.assets(),
    },
  }),
});
