/**
 * Reads a secret from the environment. In production a missing value is a
 * configuration error and must never fall back to a guessable default.
 */
export function requireSecret(name: string, devFallback: string): string {
  const value = process.env[name];
  if (value) return value;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      `${name} ist nicht gesetzt. In Produktion ist dieses Secret zwingend erforderlich.`,
    );
  }
  return devFallback;
}
