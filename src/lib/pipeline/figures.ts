/**
 * Pulls simple key figures (percentages, money amounts, counts) out of article text
 * without any AI, so charts work without an API key. Purely extractive: every figure
 * keeps the phrase it came from, nothing is computed or invented.
 */

export type FigureUnit = "percent" | "euro" | "dollar" | "count";

export interface Figure {
  unit: FigureUnit;
  /** Numeric value in base units (euro, dollar, count) or percent points. */
  value: number;
  /** Display text as written in the source, e.g. "3,2 Prozent" or "4,5 Milliarden Euro". */
  display: string;
  /** The sentence (shortened) the figure appears in. */
  label: string;
  /** Index of that sentence in the text. */
  sentence: number;
}

const NUM = String.raw`\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?`;
const SCALE = String.raw`(?:\s*(Millionen|Milliarden|Billionen|Mio\.?|Mrd\.?))?`;
const COUNT_NOUNS =
  "Menschen|Personen|Tote|Todesopfer|Verletzte|Stellen|Arbeitsplätze|Beschäftigte|Mitarbeiter|Wohnungen|Haushalte|Fälle|Schüler|Studierende|Nutzer|Teilnehmer|Soldaten|Flüchtlinge|Unternehmen";

const PERCENT_RE = new RegExp(String.raw`(${NUM})\s*(?:Prozent|%|Prozentpunkte)`, "gi");
const MONEY_RE = new RegExp(String.raw`(${NUM})${SCALE}\s*(Euro|€|US-Dollar|Dollar|\$)`, "gi");
const COUNT_RE = new RegExp(String.raw`(${NUM})${SCALE}\s+(${COUNT_NOUNS})\b`, "gi");

function parseGerman(num: string): number {
  return Number(num.replace(/\./g, "").replace(",", "."));
}

function scaleFactor(scale: string | undefined): number {
  if (!scale) return 1;
  const s = scale.toLowerCase();
  if (s.startsWith("mrd") || s.startsWith("milliarden")) return 1e9;
  if (s.startsWith("mio") || s.startsWith("millionen")) return 1e6;
  if (s.startsWith("billionen")) return 1e12;
  return 1;
}

/** Splits into sentences without breaking on abbreviations like "Mrd." or "Mio.". */
function sentences(text: string): string[] {
  return text
    .replace(/\b(Mrd|Mio|ca|bzw|z\. ?B|u\. ?a|Dr|Nr)\./g, "$1\u0000")
    .split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ„"])/)
    .map((s) => s.replace(/\u0000/g, ".").trim())
    .filter(Boolean);
}

/** The sentence around the figure, shortened to ~120 chars on word boundaries. */
function contextLabel(sentence: string, matched: string): string {
  const flat = sentence.replace(/\s+/g, " ").trim();
  if (flat.length <= 120) return flat;
  const idx = Math.max(0, flat.indexOf(matched));
  let start = Math.max(0, idx - 60);
  let end = Math.min(flat.length, idx + matched.length + 55);
  if (start > 0) start = flat.indexOf(" ", start) + 1 || start;
  if (end < flat.length) end = flat.lastIndexOf(" ", end) > idx ? flat.lastIndexOf(" ", end) : end;
  return `${start > 0 ? "… " : ""}${flat.slice(start, end).trim()}${end < flat.length ? " …" : ""}`;
}

export function extractFigures(text: string, max = 5): Figure[] {
  const found: Figure[] = [];
  const seen = new Set<string>();

  for (const [sentenceIdx, sentence] of sentences(text).entries()) {
    const add = (unit: FigureUnit, value: number, matched: string) => {
      if (!Number.isFinite(value) || value <= 0) return;
      const key = `${unit}:${value}`;
      if (seen.has(key)) return;
      // Years like "2025 Euro" are not amounts.
      if (unit !== "percent" && value >= 1900 && value <= 2100 && matched.length < 12) return;
      seen.add(key);
      found.push({ unit, value, display: matched.trim(), label: contextLabel(sentence, matched), sentence: sentenceIdx });
    };

    for (const m of sentence.matchAll(PERCENT_RE)) {
      const v = parseGerman(m[1]);
      if (v <= 1000) add("percent", v, m[0]);
    }
    for (const m of sentence.matchAll(MONEY_RE)) {
      const unit: FigureUnit = /dollar|\$/i.test(m[3]) ? "dollar" : "euro";
      add(unit, parseGerman(m[1]) * scaleFactor(m[2]), m[0]);
    }
    for (const m of sentence.matchAll(COUNT_RE)) {
      add("count", parseGerman(m[1]) * scaleFactor(m[2]), m[0]);
    }
    if (found.length >= max * 3) break;
  }

  return found.filter((f) => f.label.length >= 15).slice(0, max);
}

/**
 * A bar chart only makes sense for 2+ figures of the same unit that were stated
 * close together (same or neighbouring sentence): those are usually a comparison.
 * Unrelated figures from different parts of a text are shown as plain tiles.
 */
export function chartableFigures(figures: Figure[]): Figure[] {
  let best: Figure[] = [];
  for (const anchor of figures) {
    const group = figures.filter(
      (f) => f.unit === anchor.unit && Math.abs(f.sentence - anchor.sentence) <= 1,
    );
    if (group.length > best.length) best = group;
  }
  // Figures that share one sentence have identical labels and cannot be told apart in a chart.
  best = best.filter((f, i) => best.findIndex((g) => g.label === f.label) === i);
  if (best.length < 2) return [];
  // Values more than 1000x apart would draw invisible bars.
  const max = Math.max(...best.map((f) => f.value));
  const min = Math.min(...best.map((f) => f.value));
  return max / min > 1000 ? [] : best.slice(0, 5);
}
