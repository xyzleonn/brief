import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    // Tests never touch the developer database in .data/pglite.
    env: { PGLITE_DIR: "memory://", DATABASE_URL: "" },
    coverage: {
      provider: "v8",
      include: ["src/lib/**", "src/app/api/**"],
      reporter: ["text-summary", "lcov"],
    },
  },
});
