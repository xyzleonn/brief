import { afterEach, describe, expect, it, vi } from "vitest";
import { assertSafeExternalUrl } from "../src/lib/security/ssrf";
import { getClientIp } from "../src/lib/security/client-ip";
import { isCrossSiteMutation } from "../src/lib/security/origin";
import { requireSecret } from "../src/lib/security/secrets";
import { hashPassword, verifyPassword } from "../src/lib/auth/crypto";

const req = (headers: Record<string, string>, method = "POST") =>
  new Request("https://brief.example/api/x", { method, headers });

afterEach(() => vi.unstubAllEnvs());

describe("SSRF IPv6 coverage", () => {
  it("blocks loopback, mapped, site-local and NAT64 addresses including under Workers", async () => {
    const origNav = globalThis.navigator;
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
    try {
      for (const host of [
        "[::1]",
        "[::ffff:7f00:1]",
        "[::ffff:127.0.0.1]",
        "[fec0::1]",
        "[64:ff9b::7f00:1]",
        "[fe80::1]",
      ]) {
        await expect(assertSafeExternalUrl(`http://${host}/`)).rejects.toThrow(/SSRF/i);
      }
    } finally {
      vi.stubGlobal("navigator", origNav);
    }
  });
});

describe("client IP", () => {
  it("trusts cf-connecting-ip only under Cloudflare mode and ignores spoofed headers otherwise", () => {
    vi.stubEnv("TRUST_PROXY", "cloudflare");
    expect(getClientIp(req({ "cf-connecting-ip": "1.2.3.4", "x-forwarded-for": "9.9.9.9" }))).toBe("1.2.3.4");

    vi.stubEnv("TRUST_PROXY", "");
    expect(getClientIp(req({ "cf-connecting-ip": "1.2.3.4", "x-forwarded-for": "6.6.6.6, 5.5.5.5" }))).toBe("5.5.5.5");
    expect(getClientIp(req({}))).toBe("local");

    vi.stubEnv("TRUST_PROXY", "none");
    expect(getClientIp(req({ "x-forwarded-for": "5.5.5.5" }))).toBe("local");
  });
});

describe("CSRF origin check", () => {
  it("rejects cross-site mutations only", () => {
    expect(isCrossSiteMutation(req({ "sec-fetch-site": "cross-site" }))).toBe(true);
    expect(isCrossSiteMutation(req({ "sec-fetch-site": "same-origin" }))).toBe(false);
    expect(isCrossSiteMutation(req({ origin: "https://evil.example", host: "brief.example" }))).toBe(true);
    expect(isCrossSiteMutation(req({ origin: "https://brief.example", host: "brief.example" }))).toBe(false);
    expect(isCrossSiteMutation(req({}))).toBe(false);
    expect(isCrossSiteMutation(req({ "sec-fetch-site": "cross-site" }, "GET"))).toBe(false);
  });
});

describe("secrets", () => {
  it("fails closed in production and falls back in dev", () => {
    vi.stubEnv("SESSION_SECRET", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(() => requireSecret("SESSION_SECRET", "dev")).toThrow();
    vi.stubEnv("NODE_ENV", "development");
    expect(requireSecret("SESSION_SECRET", "dev")).toBe("dev");
  });
});

describe("password hashing", () => {
  it("verifies async scrypt hashes", async () => {
    const hash = await hashPassword("correct horse");
    expect(await verifyPassword("correct horse", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
    expect(await verifyPassword("x", "")).toBe(false);
  });
});

import { sourceBackoffMs } from "../src/lib/pipeline/rss";

describe("feed backoff", () => {
  it("backs off exponentially after repeated failures and caps at 24h", () => {
    expect(sourceBackoffMs(0)).toBe(0);
    expect(sourceBackoffMs(2)).toBe(0);
    expect(sourceBackoffMs(3)).toBe(15 * 60_000);
    expect(sourceBackoffMs(4)).toBe(30 * 60_000);
    expect(sourceBackoffMs(30)).toBe(24 * 3600_000);
  });
});
