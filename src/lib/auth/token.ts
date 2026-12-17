import crypto from "node:crypto";
import { requireSecret } from "@/lib/security/secrets";

const TOKEN_REGEX = /^tl_[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/i;

export function generateSyncToken(): string {
  const hex = crypto.randomBytes(8).toString("hex");
  return `tl_${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
}

export function isValidSyncToken(token: string): boolean {
  return TOKEN_REGEX.test(token.trim());
}

export function hashSyncToken(token: string): string {
  const normalized = token.trim().toLowerCase();
  const secret = requireSecret("SESSION_SECRET", "tageslage-token-salt");
  return crypto.createHmac("sha256", secret).update(normalized).digest("hex");
}
