import crypto from "node:crypto";
import { requireSecret } from "@/lib/security/secrets";

// Accepts both 128-bit (8 groups, current) and legacy 64-bit (4 groups) tokens.
const TOKEN_REGEX =
  /^tl_(?:[a-f0-9]{4}-){3}[a-f0-9]{4}(?:-(?:[a-f0-9]{4}-){3}[a-f0-9]{4})?$/i;

export function generateSyncToken(): string {
  const hex = crypto.randomBytes(16).toString("hex");
  const groups = hex.match(/.{1,4}/g) ?? [];
  return `tl_${groups.join("-")}`;
}

export function isValidSyncToken(token: string): boolean {
  return TOKEN_REGEX.test(token.trim());
}

export function hashSyncToken(token: string): string {
  const normalized = token.trim().toLowerCase();
  const secret = requireSecret("SESSION_SECRET", "tageslage-token-salt");
  return crypto.createHmac("sha256", secret).update(normalized).digest("hex");
}
