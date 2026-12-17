import { describe, expect, it } from "vitest";
import {
  generateSyncToken,
  hashSyncToken,
  isValidSyncToken,
} from "../src/lib/auth/token";

describe("KinoVault-style Sync-Token system", () => {
  it("generates valid tl_xxxx-xxxx-xxxx-xxxx tokens", () => {
    const token = generateSyncToken();
    expect(isValidSyncToken(token)).toBe(true);
    expect(token.startsWith("tl_")).toBe(true);
  });

  it("rejects malformed tokens and hashes deterministically", () => {
    expect(isValidSyncToken("invalid-token")).toBe(false);
    expect(isValidSyncToken("tl_1234-5678-90ab-cdef")).toBe(true);
    const h1 = hashSyncToken("TL_1234-5678-90AB-CDEF");
    const h2 = hashSyncToken("tl_1234-5678-90ab-cdef");
    expect(h1).toBe(h2);
  });
});
