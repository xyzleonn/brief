/**
 * Deterministic, fast article category classifier shared across Live (24/7),
 * Entdecken, Meldung detail, and Briefing generation so every view shows the
 * exact same category assignment.
 */

const AI_RE =
  /(?:\b(?:ki|künstliche intelligenz|chatgpt|openai|gemini|claude|anthropic|llm|llms|sprachmodell(?:e|en)?|deepmind|perplexity|copilot|midjourney|mistral|llama|hugging\s?face|stable diffusion|sora|ai-agent|ki-agent(?:en)?|ki-chip(?:s)?|ki-modell(?:e)?|ki-gesetz|ai act)\b|(?<![a-zäöüß])ki-[a-zäöüß]+)/i;

const GAMING_RE =
  /\b(?:steam|playstation|ps5|xbox|nintendo|switch\s?2|gaming|videospiel(?:e|en)?|spiele-?release|dlc|esports|e-sport|unreal engine|valve|ubisoft|rockstar games|ea sports|game pass|handheld-konsole)\b/i;

const WIRTSCHAFT_RE =
  /\b(?:ezb|leitzins|inflation|dax|börse|aktie(?:n)?|konjunktur|rezession|bip|bundesbank|fed|zoll|zölle|handelskrieg|insolvenz|quartalszahlen|milliarden(?:euro|dollar)|wirtschaftswachstum|arbeitsmarkt|tarifvertrag)\b/i;

const NRW_RE =
  /\b(?:nrw|nordrhein-westfalen|düsseldorf|köln|dortmund|essen|duisburg|bochum|wuppertal|bielefeld|bonn|münster|aachen|ruhrgebiet|wdr|landtag nrw|wüst)\b/i;

const TECH_RE =
  /\b(?:linux|windows|macos|android|ios|github|open\s?source|programmier|typescript|javascript|python|rust|docker|kubernetes|cloud|cyber(?:sicherheit|angriff)|sicherheitslücke|zero-day|patchday|prozessor|cpu|gpu|grafikkarte|ssd|router|smartphone|halbleiter|chipfabrik)\b/i;

const GESELLSCHAFT_RE =
  /\b(?:psychologie|mentale gesundheit|depression|bildung|schule|universität|arbeitswelt|demografie|sozialstaat|kultur|medienkompetenz|einsamkeit|suchtgefahr|familie|gesundheitssystem|pflege)\b/i;

export function classifyArticleCategory(
  title: string,
  summary: string,
  fallbackSlug: string | null | undefined,
): string {
  const base = fallbackSlug || "politik-weltgeschehen";
  const text = `${title} ${summary.slice(0, 260)}`;

  // High-signal cross-cutting topics override generic tech/news source defaults
  if (AI_RE.test(title) || (AI_RE.test(text) && (base === "technologie-programmierung" || base === "ki-chatgpt"))) {
    return "ki-chatgpt";
  }

  if (base === "ki-chatgpt" && !AI_RE.test(text) && GAMING_RE.test(text)) {
    return "gaming";
  }

  if (base === "technologie-programmierung" && GAMING_RE.test(title) && !AI_RE.test(title)) {
    return "gaming";
  }

  if (base === "politik-weltgeschehen") {
    if (NRW_RE.test(title)) return "deutschland-nrw";
    if (WIRTSCHAFT_RE.test(title)) return "wirtschaft-finanzen";
    if (AI_RE.test(title)) return "ki-chatgpt";
    if (GESELLSCHAFT_RE.test(title)) return "gesellschaft-psychologie";
    if (TECH_RE.test(title)) return "technologie-programmierung";
  }

  return base;
}

const TREND_STOP_WORDS = new Set([
  "über",
  "nach",
  "mehr",
  "neue",
  "neuer",
  "neues",
  "neuen",
  "wird",
  "sind",
  "sein",
  "haben",
  "hatte",
  "gegen",
  "unter",
  "durch",
  "ohne",
  "oder",
  "aber",
  "auch",
  "noch",
  "schon",
  "immer",
  "heute",
  "jahr",
  "jahre",
  "jahren",
  "erst",
  "erste",
  "ersten",
  "soll",
  "sollen",
  "kann",
  "können",
  "will",
  "wollen",
  "muss",
  "müssen",
  "geht",
  "gibt",
  "macht",
  "bleibt",
  "zeigt",
  "kommt",
  "warum",
  "wieso",
  "wie",
  "was",
  "wer",
  "mit",
  "von",
  "für",
  "auf",
  "bei",
  "aus",
  "den",
  "der",
  "die",
  "das",
  "dem",
  "des",
  "ein",
  "eine",
  "einer",
  "einem",
  "einen",
  "sich",
  "nicht",
  "auch",
  "nur",
  "als",
  "bis",
  "vor",
  "zum",
  "zur",
  "the",
  "and",
  "for",
  "with",
  "from",
  "that",
  "this",
  "into",
  "your",
  "about",
  "update",
  "news",
]);

/**
 * Computes live trending topic keywords directly from recent headlines.
 */
export function extractTrendingTopics(
  items: Array<{ title: string }>,
  limit = 6,
): string[] {
  const counts = new Map<string, { label: string; count: number }>();

  for (const item of items) {
    const words = item.title
      .replace(/[^\p{L}\p{N}-]+/gu, " ")
      .split(/\s+/)
      .filter(Boolean);

    const seenInTitle = new Set<string>();
    for (const raw of words) {
      const cleaned = raw.replace(/^-+|-+$/g, "");
      const lower = cleaned.toLowerCase();
      // In German headlines, nouns/proper names and acronyms start with an uppercase letter;
      // requiring an initial capital drops generic lowercase verbs like "bringt" or "lässt".
      const isAcronym = /^[A-ZÄÖÜ]{2,5}$/.test(cleaned);
      const isCapitalizedNoun = /^[A-ZÄÖÜ][\p{L}\p{N}-]{3,}$/u.test(cleaned);
      if (!isAcronym && !isCapitalizedNoun) {
        continue;
      }
      if (TREND_STOP_WORDS.has(lower) || seenInTitle.has(lower)) continue;
      seenInTitle.add(lower);

      const entry = counts.get(lower);
      if (entry) {
        entry.count += 1;
      } else {
        counts.set(lower, { label: cleaned, count: 1 });
      }
    }
  }

  const ranked = Array.from(counts.values())
    .filter((e) => e.count >= 2)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "de"))
    .slice(0, limit)
    .map((e) => e.label);

  return ranked.length >= 3
    ? ranked
    : ["KI", "Bundestag", "NRW", "Wirtschaft", "Datenschutz"];
}
