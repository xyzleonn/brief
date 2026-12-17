import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./src/lib/security/headers";

const nextConfig: NextConfig = {
  ...(process.env.DOCKER_BUILD === "1" ? { output: "standalone" } : {}),
  serverExternalPackages: ["@electric-sql/pglite", "postgres", "web-push"],
  images: {
    unoptimized: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: Object.entries(SECURITY_HEADERS)
          .filter(([key]) => process.env.NODE_ENV === "production" || key !== "Content-Security-Policy")
          .map(([key, value]) => ({ key, value })),
      },
    ];
  },
};

export default nextConfig;
