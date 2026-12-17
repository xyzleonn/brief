import { afterEach, describe, expect, it, vi } from "vitest";
import { assertSafeExternalUrl, normalizeUrl } from "../src/lib/security/ssrf";

describe("URL normalization and SSRF protection", () => {
  it("strips tracking query parameters and trailing slashes", () => {
    const cleaned = normalizeUrl(
      "https://example.com/news/post/?utm_source=x&fbclid=123&id=42#top",
    );
    expect(cleaned).toBe("https://example.com/news/post?id=42");
  });

  it("blocks localhost and private IPv4/IPv6 ranges", async () => {
    await expect(assertSafeExternalUrl("http://localhost:3000/api")).rejects.toThrow();
    await expect(assertSafeExternalUrl("http://127.0.0.1/admin")).rejects.toThrow();
    await expect(assertSafeExternalUrl("http://169.254.169.254/latest")).rejects.toThrow();
    await expect(assertSafeExternalUrl("http://192.168.1.1/")).rejects.toThrow();
    await expect(assertSafeExternalUrl("ftp://example.com/file")).rejects.toThrow();
  });

  describe("on Cloudflare Workers (no DNS lookup available)", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("allows public hostnames without resolving them", async () => {
      vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
      const url = await assertSafeExternalUrl("https://feed.does-not-resolve.invalid/rss");
      expect(url.hostname).toBe("feed.does-not-resolve.invalid");
    });

    it("still blocks literal private IPs and internal hostnames", async () => {
      vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
      await expect(assertSafeExternalUrl("http://10.0.0.5/")).rejects.toThrow();
      await expect(assertSafeExternalUrl("http://localhost/")).rejects.toThrow();
      await expect(assertSafeExternalUrl("http://db.internal/")).rejects.toThrow();
    });
  });

  it("fails closed outside Workers when a hostname cannot be resolved", async () => {
    await expect(assertSafeExternalUrl("https://feed.does-not-resolve.invalid/rss")).rejects.toThrow(
      "Host konnte nicht sicher aufgelöst werden.",
    );
  });
});
