import { tokenizeText } from "./clustering";

export interface ExtractiveSourceInput {
  title: string;
  publisher: string;
  content: string;
  url: string;
}

export interface ExtractiveResult {
  headline: string;
  summary: string;
  background: string;
  whyItMatters: string;
  confirmedFacts: string[];
  remainingUncertainties: string[];
}

function cleanExtractiveNoise(text: string): string {
  return text
    .replace(/\(Dokument,\s*öffnet ein neues Fenster\)/gi, "")
    .replace(/\[\s*mehr\s*\]/gi, "")
    .replace(/\s+mehr\s+(?=[A-ZÄÖÜ])/g, " ")
    .replace(/\bvorlesen\b\s*/gi, "")
    .replace(/\bDruckansicht\b\s*/gi, "")
    .replace(/\d+\s+Kommentare?\s+lesen\s*/gi, "")
    .replace(/\(Bild:[^)]+\)\s*/gi, "")
    .replace(/\bLesezeit:\s*\d+\s*Min\.?\s*/gi, "")
    .replace(/\bInhaltsverzeichnis\b\s*/gi, "")
    .replace(/\bheise\+\s*\|\s*/gi, "")
    .replace(/^\(g\+\)\s*/gi, "")
    .replace(/\s*\([^)]{1,45},\s*[^)]{1,45}\)\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const GERMAN_ABBREV_RE =
  /\b(?:z\.\s?B|u\.\s?a|d\.\s?h|bzw|Dr|Prof|Mio|Mrd|Nr|Art|Abs|St|ca|vgl|ggf|inkl|usw|etc|Jan|Feb|Apr|Aug|Sept|Okt|Nov|Dez|Mrz|Str|Tel|Abb|Bd|Hrsg|u\.a|z\.B)\.$/i;

const CAPTION_NOISE_RE =
  /\b(?:steht neben|blickt in die Kamera|im Gespräch mit|Archivbild|Symbolbild|Foto:|Bildrechte:|Quelle:\s*dpa)\b/i;

function splitGermanSentences(text: string): string[] {
  const cleaned = cleanExtractiveNoise(text);
  const rawParts = cleaned.split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ0-9„"'])/);

  // Merge accidental splits after German abbreviations or ordinal dates (e.g. "17. Dezember")
  const merged: string[] = [];
  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const prev = merged[merged.length - 1];
    if (
      prev &&
      (GERMAN_ABBREV_RE.test(prev) || /\b\d{1,2}\.$/.test(prev))
    ) {
      merged[merged.length - 1] = `${prev} ${trimmed}`;
    } else {
      merged.push(trimmed);
    }
  }

  return merged.filter(
    (s) =>
      s.length >= 35 &&
      s.length <= 360 &&
      !s.endsWith("?") &&
      !CAPTION_NOISE_RE.test(s) &&
      !/^(Anzeige|Werbung|Mehr zum Thema|Lesen Sie auch)\b/i.test(s),
  );
}

interface AttributedSentence {
  sentence: string;
  publisher: string;
}

function extractTopAttributedSentences(
  inputs: Array<{ text: string; publisher: string }>,
  title: string,
  maxSentences = 5,
): AttributedSentence[] {
  const titleTokens = tokenizeText(title);
  const candidates: Array<{
    sentence: string;
    publisher: string;
    tokens: Set<string>;
    idx: number;
  }> = [];
  const docFreq = new Map<string, number>();

  let globalIdx = 0;
  for (const input of inputs) {
    for (const sentence of splitGermanSentences(input.text)) {
      const tokens = tokenizeText(sentence);
      if (tokens.size < 4) continue;
      candidates.push({
        sentence,
        publisher: input.publisher,
        tokens,
        idx: globalIdx++,
      });
      for (const t of tokens) {
        docFreq.set(t, (docFreq.get(t) ?? 0) + 1);
      }
    }
  }

  if (candidates.length === 0) return [];

  const totalDocs = candidates.length;
  const scored = candidates.map((c) => {
    let tfidf = 0;
    for (const t of c.tokens) {
      const df = docFreq.get(t) ?? 1;
      tfidf += Math.log(1 + totalDocs / df);
    }
    let titleOverlap = 0;
    for (const t of c.tokens) {
      if (titleTokens.has(t)) titleOverlap += 1.5;
    }
    const leadBonus = c.idx < 3 ? 2.0 : 0;
    const score = tfidf / Math.sqrt(c.tokens.size) + titleOverlap + leadBonus;
    return { ...c, score };
  });

  scored.sort((a, b) => b.score - a.score);

  // Deduplicate near-identical sentences
  const picked: typeof scored = [];
  for (const item of scored) {
    if (picked.length >= maxSentences) break;
    const isDup = picked.some((p) => {
      let overlap = 0;
      for (const t of item.tokens) if (p.tokens.has(t)) overlap += 1;
      return overlap / Math.max(1, Math.min(item.tokens.size, p.tokens.size)) > 0.6;
    });
    if (!isDup) picked.push(item);
  }

  return picked
    .sort((a, b) => a.idx - b.idx)
    .map((p) => ({ sentence: p.sentence, publisher: p.publisher }));
}

/**
 * Deterministic TF-IDF / centrality sentence ranker for Zero-AI mode.
 * Extracts the most informative sentences without any LLM call or hallucination.
 */
export function extractTopSentences(
  texts: string[],
  title: string,
  maxSentences = 5,
): string[] {
  return extractTopAttributedSentences(
    texts.map((text) => ({ text, publisher: "" })),
    title,
    maxSentences,
  ).map((p) => p.sentence);
}

export function buildExtractiveArticle(
  sources: ExtractiveSourceInput[],
  categoryName: string,
): ExtractiveResult {
  const lead = sources[0];
  const uniquePublishers = Array.from(
    new Set(sources.map((s) => s.publisher).filter(Boolean)),
  );
  const attributed = extractTopAttributedSentences(
    sources
      .filter((s) => Boolean(s.content))
      .map((s) => ({ text: s.content, publisher: s.publisher })),
    lead.title,
    6,
  );

  const fallbackLeadText = cleanExtractiveNoise(lead.content || "");
  const summary =
    attributed
      .slice(0, 2)
      .map((a) => a.sentence)
      .join(" ") ||
    (fallbackLeadText.length >= 25
      ? fallbackLeadText.slice(0, 320)
      : `${lead.publisher} berichtet aktuell über: ${lead.title}.`);

  const backgroundSentences = attributed.slice(2, 5).map((a) => a.sentence);
  const background = backgroundSentences.join(" ");

  const whyItMatters =
    uniquePublishers.length > 1
      ? `Mehrere unabhängige Quellen (${uniquePublishers.join(", ")}) berichten zeitgleich über dieses Thema im Bereich „${categoryName}“.`
      : `Relevante aktuelle Meldung im Themenfeld „${categoryName}“, ausgewählt nach Quellenrelevanz und Aktualität.`;

  // Prefer distinct factual sentences (avoid verbatim repetition of the first summary sentence when extra sentences exist)
  const factCandidates =
    attributed.length > 2 ? attributed.slice(1, 4) : attributed.slice(0, 3);
  const confirmedFacts =
    factCandidates.length > 0
      ? factCandidates.map((a) => `${a.publisher}: ${a.sentence}`)
      : sources.map((s) => `${s.publisher} meldet: „${s.title}“`);

  const remainingUncertainties =
    uniquePublishers.length > 1
      ? [
          "Weiterführende Details und offizielle Stellungnahmen finden sich in den verlinkten Originalquellen.",
        ]
      : [
          "Bisher liegt diese Meldung aus einer einzelnen Quelle vor; unabhängige Bestätigungen stehen ggf. noch aus.",
        ];

  return {
    headline: lead.title,
    summary,
    background,
    whyItMatters,
    confirmedFacts,
    remainingUncertainties,
  };
}
