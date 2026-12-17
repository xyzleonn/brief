import { describe, expect, it } from "vitest";
import { buildExtractiveArticle } from "../src/lib/pipeline/extractive";
import {
  decryptSecret,
  encryptSecret,
  maskSecret,
} from "../src/lib/security/encryption";

describe("Zero-AI extractive summarizer and BYOK encryption", () => {
  it("builds a multi-sentence German summary without an LLM", () => {
    const res = buildExtractiveArticle(
      [
        {
          title: "Bundestag berät über neue Regeln zur IP-Adressspeicherung",
          publisher: "Tagesschau",
          url: "https://www.tagesschau.de/example",
          content:
            "Der Deutsche Bundestag hat heute über neue gesetzliche Vorgaben zur Speicherung von IP-Adressen beraten. Befürworter verweisen auf die Aufklärung schwerer Cyberkriminalität. Datenschutzorganisationen kritisieren hingegen eine mögliche Ausweitung anlassloser Datenspeicherung. Eine finale Abstimmung steht noch aus.",
        },
      ],
      "Politik & Weltgeschehen",
    );

    expect(res.headline).toContain("IP-Adressspeicherung");
    expect(res.summary.length).toBeGreaterThan(40);
    expect(res.confirmedFacts[0]).toContain("Tagesschau");
  });

  it("encrypts, decrypts, and masks per-user BYOK keys", () => {
    const secret = "AIzaSyExampleKey1234567890";
    const encrypted = encryptSecret(secret);
    expect(encrypted).not.toContain(secret);
    expect(decryptSecret(encrypted)).toBe(secret);
    expect(maskSecret(secret)).toBe("AIza••••7890");
  });
});
