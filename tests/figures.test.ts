import { describe, expect, it } from "vitest";
import { chartableFigures, extractFigures } from "../src/lib/pipeline/figures";

describe("extractFigures", () => {
  it("finds percentages, money and counts with context", () => {
    const text =
      "Die Inflation lag im November bei 2,4 Prozent. Der Bund plant Ausgaben von 4,5 Milliarden Euro für Straßen. Dabei verloren 1.200 Beschäftigte ihre Stellen.";
    const f = extractFigures(text);
    expect(f.map((x) => x.unit)).toEqual(["percent", "euro", "count"]);
    expect(f[0].value).toBe(2.4);
    expect(f[1].value).toBe(4.5e9);
    expect(f[2].value).toBe(1200);
    expect(f[0].label).toContain("Inflation");
  });
  it("does not split on Mrd. and ignores years as money", () => {
    const f = extractFigures("Der Umsatz stieg auf 3 Mrd. Euro im Vergleich zum Vorjahr deutlich. Im Jahr 2025 Euro-Stabilität sei wichtig.");
    expect(f).toHaveLength(1);
    expect(f[0].value).toBe(3e9);
  });
  it("returns nothing for text without figures", () => {
    expect(extractFigures("Die Regierung berät über neue Regeln.")).toEqual([]);
  });
});

describe("chartableFigures", () => {
  it("needs two figures of the same unit", () => {
    const f = extractFigures(
      "Die Zustimmung zur Partei A liegt bei 31 Prozent. Partei B kommt auf 24 Prozent der Stimmen. Es gab 5 Millionen Euro Spenden.",
    );
    const c = chartableFigures(f);
    expect(c).toHaveLength(2);
    expect(c.every((x) => x.unit === "percent")).toBe(true);
  });
  it("does not chart same-unit figures from distant sentences", () => {
    const text =
      "Die Inflation lag im November bei 2,4 Prozent im Vergleich zum Vorjahr. Es gab viele andere Themen im Bundestag. Auch das Wetter war ein Thema der Woche. Die Arbeitslosenquote beträgt jetzt 5,9 Prozent im ganzen Land.";
    expect(extractFigures(text)).toHaveLength(2);
    expect(chartableFigures(extractFigures(text))).toEqual([]);
  });
  it("skips a single figure", () => {
    expect(chartableFigures(extractFigures("Die Inflation lag im November bei 2,4 Prozent."))).toEqual([]);
  });
});
