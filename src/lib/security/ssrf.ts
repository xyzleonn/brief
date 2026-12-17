import crypto from "node:crypto";
import net from "node:net";
import dns from "node:dns/promises";

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
  "ref",
  "ref_src",
]);

export function normalizeUrl(rawUrl: string): string {
  const url = new URL(rawUrl.trim());
  url.hash = "";
  for (const key of Array.from(url.searchParams.keys())) {
    if (TRACKING_PARAMS.has(key.toLowerCase())) {
      url.searchParams.delete(key);
    }
  }
  url.searchParams.sort();
  if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    url.pathname = url.pathname.slice(0, -1);
  }
  return url.toString();
}

export function hashUrl(canonicalUrl: string): string {
  return crypto.createHash("sha256").update(canonicalUrl).digest("hex");
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

function isPrivateIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (net.isIPv4(normalized)) return isPrivateIpv4(normalized);
  if (net.isIPv6(normalized)) {
    if (
      normalized === "::1" ||
      normalized === "::" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      /^fe[89ab]/.test(normalized) || // fe80::/10 link-local and fec0::/10 site-local
      /^fe[cdef]/.test(normalized) ||
      normalized.startsWith("64:ff9b:") || // NAT64
      normalized.startsWith("2001:db8:") // documentation
    ) {
      return true;
    }
    if (normalized.startsWith("::ffff:")) {
      const rest = normalized.slice(7);
      if (net.isIPv4(rest)) return isPrivateIpv4(rest);
      // Hex form, e.g. ::ffff:7f00:1
      const m = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
      if (!m) return true;
      const hi = parseInt(m[1], 16);
      const lo = parseInt(m[2], 16);
      return isPrivateIpv4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return false;
  }
  return true;
}

const DNS_TIMEOUT_MS = 3000;

/** True inside a Cloudflare Worker, where DNS lookups are unavailable. */
export function isCloudflareWorkers(): boolean {
  return (
    typeof navigator !== "undefined" &&
    navigator.userAgent === "Cloudflare-Workers"
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("DNS-Zeitüberschreitung.")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("Ungültige URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Nur HTTP/HTTPS-URLs sind erlaubt.");
  }

  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new Error("Interne Hostnamen sind aus Sicherheitsgründen blockiert.");
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error("Private IP-Adressen sind blockiert (SSRF-Schutz).");
    }
    return url;
  }

  // Cloudflare Workers has no usable DNS lookup (node:dns fails there), but the
  // platform itself refuses fetches to private and loopback addresses. The literal-IP
  // and hostname checks above still apply; only the resolve-and-compare step is skipped.
  if (isCloudflareWorkers()) return url;

  try {
    if (typeof dns?.lookup === "function") {
      const records = await withTimeout(
        dns.lookup(host, { all: true }),
        DNS_TIMEOUT_MS,
      );
      if (records.length === 0) {
        throw new Error("DNS-Auflösung fehlgeschlagen.");
      }
      for (const rec of records) {
        if (isPrivateIp(rec.address)) {
          throw new Error("Ziel-IP liegt in einem privaten Netzwerk (SSRF-Schutz).");
        }
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("SSRF")) {
      throw err;
    }
    // Runtimes without node:dns report ERR_NOT_IMPLEMENTED; everything else fails closed.
    const code = (err as { code?: string })?.code;
    if (code !== "ERR_NOT_IMPLEMENTED") {
      throw new Error("Host konnte nicht sicher aufgelöst werden.");
    }
  }

  return url;
}
