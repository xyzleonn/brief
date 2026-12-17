import { NextResponse } from "next/server";
import { getSessionUser, type AuthUser } from "@/lib/auth/session";
import { getClientIp } from "@/lib/security/client-ip";
import { checkRateLimitPersistent } from "@/lib/security/rate-limit";

export function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

interface RateLimitOptions {
  /** Bucket name; the user id (or client IP when public) is appended automatically. */
  bucket: string;
  limit: number;
  windowMs?: number;
  message?: string;
}

interface ApiRouteOptions {
  /** Require a logged-in user (default true). */
  auth?: boolean;
  rateLimit?: RateLimitOptions;
}

interface ApiContext<P> {
  request: Request;
  user: AuthUser | null;
  params: P;
  ip: string;
}

/**
 * Shared route shell: authentication, rate limiting, params resolution and one
 * place for error logging, so handlers only contain their own logic.
 */
export function apiRoute<P = Record<string, never>>(
  options: ApiRouteOptions,
  handler: (ctx: ApiContext<P> & { user: AuthUser }) => Promise<Response>,
) {
  const requireAuth = options.auth !== false;

  return async (
    request: Request,
    context?: { params: Promise<P> },
  ): Promise<Response> => {
    try {
      const user = await getSessionUser();
      if (requireAuth && !user) return jsonError("Nicht angemeldet.", 401);

      const ip = getClientIp(request);
      if (options.rateLimit) {
        const { bucket, limit, windowMs = 60_000, message } = options.rateLimit;
        const rl = await checkRateLimitPersistent(
          `${bucket}:${user?.id ?? ip}`,
          limit,
          windowMs,
        );
        if (!rl.allowed) {
          return jsonError(
            message ?? "Rate-Limit erreicht. Bitte einen Moment warten.",
            429,
          );
        }
      }

      const params = (context ? await context.params : {}) as P;
      return await handler({ request, user: user as AuthUser, params, ip });
    } catch (err) {
      console.error(`[tageslage.api] ${request.method} ${new URL(request.url).pathname}:`, err);
      return jsonError("Interner Fehler.", 500);
    }
  };
}

/** Parses a positive integer route id, or returns null. */
export function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}
