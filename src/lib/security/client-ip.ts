/**
 * Resolves the client IP without trusting a client-supplied X-Forwarded-For prefix.
 * Cloudflare sets `cf-connecting-ip`; other proxies append to X-Forwarded-For, so the
 * last entry is the address the closest trusted proxy actually saw.
 */
export function getClientIp(request: Request): string {
  const cf = request.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "local";
}
