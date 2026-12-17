import { isCloudflareWorkers } from "./ssrf";

/**
 * Resolves the client IP without trusting spoofable headers outside the
 * corresponding proxy environment.
 * - On Cloudflare Workers (or TRUST_PROXY=cloudflare), trust `cf-connecting-ip`.
 * - Outside Cloudflare, trust `x-real-ip` / last `x-forwarded-for` only when
 *   not explicitly disabled (`TRUST_PROXY=none` / `false`), and ignore
 *   `cf-connecting-ip` unless TRUST_PROXY=cloudflare.
 */
export function getClientIp(request: Request): string {
  const trustMode = (process.env.TRUST_PROXY || "").toLowerCase();
  if (trustMode === "none" || trustMode === "false") {
    return "local";
  }

  const onCloudflare = isCloudflareWorkers() || trustMode === "cloudflare";
  if (onCloudflare) {
    const cf = request.headers.get("cf-connecting-ip");
    if (cf) return cf.trim();
  }

  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();

  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "local";
}
