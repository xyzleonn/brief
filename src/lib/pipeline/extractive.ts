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
    .replace(/\bvorlesen\b\s*/gi, "")
    .replace(/\bDruckansicht\b\s*/gi, "")
    .replace(/\d+\s+Kommentare?\s+lesen\s*/gi, "")
    .replace(/\(Bild:[^)]+\)\s*/gi, "")
    .replace(/\bLesezeit:\s*\d+\s*Min\.?\s*/gi, "")
    .replace(/\bInhaltsverzeichnis\b\s*/gi, "")
    .replace(/\bheise\+\s*\|\s*/gi, "")
    .replace(/\s*\([^)]{1,45},\s*[^)]{1,45}\)\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitGermanSentences(text: string): string[] {
  return cleanExtractiveNoise(text)
    .split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ0-9„"'])/)
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length >= 35 &&
        s.length <= 360 &&
        !s.endsWith("?") &&
        !/^(Anzeige|Mehr zum Thema|Lesen Sie auch)\b/i.test(s),
    );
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
  const titleTokens = tokenizeText(title);
  const candidates: Array<{ sentence: string; tokens: Set<string>; idx: number }> = [];
  const docFreq = new Map<string, number>();

  let globalIdx = 0;
  for (const text of texts) {
    for (const sentence of splitGermanSentences(text)) {
      const tokens = tokenizeText(sentence);
      if (tokens.size < 4) continue;
      candidates.push({ sentence, tokens, idx: globalIdx++ });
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
    .map((p) => p.sentence);
}

export function buildExtractiveArticle(
  sources: ExtractiveSourceInput[],
  categoryName: string,
): ExtractiveResult {
  const lead = sources[0];
  const texts = sources.map((s) => s.content).filter(Boolean);
  const topSentences = extractTopSentences(texts, lead.title, 6);

  const summary =
    topSentences.slice(0, 2).join(" ") ||
    `${lead.publisher} berichtet aktuell über: ${lead.title}.`;

  const backgroundSentences = topSentences.slice(2, 5);
  const background =
    backgroundSentences.length > 0
      ? backgroundSentences.join(" ")
      : `Diese Meldung basiert auf der aktuellen Berichterstattung von ${sources.map((s) => s.publisher).join(", ")} im Themenfeld ${categoryName}.`;

  const whyItMatters =
    sources.length > 1
      ? `Mehrere unabhängige Quellen (${sources.map((s) => s.publisher).join(", ")}) greifen dieses Thema auf. (Extraktions-Modus ohne KI-Schlüssel aktiv — für eine redaktionelle Synthese eigenen API-Schlüssel oder Ollama in den Einstellungen hinterlegen.)`
      : `Automatisch nach deinen Prioritäten in „${categoryName}“ ausgewählt. (Extraktions-Modus ohne KI-Schlüssel aktiv.)`;

  const confirmedFacts = sources.map(
    (s) => `${s.publisher}: „${s.title}“`,
  );

  const remainingUncertainties = [
    "Automatische Extraktion ohne KI-Synthese: Vollständige Kreuzprüfung und Einordnung stehen bei Bedarf über BYOK oder Ollama bereit.",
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
