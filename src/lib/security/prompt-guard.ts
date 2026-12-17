const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /disregard\s+(all\s+)?(previous|prior|system)\s+instructions?/gi,
  /you\s+are\s+now\s+(a|an)\s+/gi,
  /system\s*:\s*/gi,
  /<\s*\/?\s*(system|assistant|developer|tool_call|external_untrusted_content)\s*>/gi,
];

/**
 * Treats externally retrieved web/RSS text as untrusted data and neutralizes
 * indirect prompt-injection attempts before passing content to an LLM.
 */
export function sanitizeUntrustedSourceText(
  raw: string,
  maxChars = 6000,
): string {
  let cleaned = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .trim();

  for (const pattern of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pattern, "[gefiltert]");
  }

  return cleaned.slice(0, maxChars);
}

export function wrapUntrustedContext(
  label: string,
  sourceUrl: string,
  content: string,
): string {
  const safeContent = sanitizeUntrustedSourceText(content);
  return `<external_untrusted_content label="${label.replace(/"/g, "")}" url="${sourceUrl.replace(/"/g, "")}">\n${safeContent}\n</external_untrusted_content>`;
}
