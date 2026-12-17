export const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  // Inline scripts are still allowed because the framework injects them without nonces.
  // This already blocks third-party script origins and plugins; nonces are a later step.
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
};

export function withSecurityHeaders(response: Response, pathname = ""): Response {
  const headers = new Headers(response.headers);
  if (!headers.has("Cache-Control") && !pathname.startsWith("/_next/static/")) {
    // Dynamic, possibly personalized output must never sit in shared caches.
    headers.set("Cache-Control", "private, no-cache");
  }
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
