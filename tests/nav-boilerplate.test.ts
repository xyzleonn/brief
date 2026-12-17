import { describe, expect, it } from "vitest";
import { extractMainTextFromHtml, looksLikeNavBoilerplate } from "../src/lib/pipeline/firecrawl";

describe("nav boilerplate", () => {
  it("flags navigation text from older extractions", () => {
    expect(looksLikeNavBoilerplate("Kino zu Verkauf zum Inhalt zur Navigation zur Suche Wetter Verkehr Menü öffnen")).toBe(true);
    expect(looksLikeNavBoilerplate("EZB hebt Leitzins an Deutschlandradio Deutschlandfunk Kultur Deutschlandfunk Nova Close menu Themen")).toBe(true);
  });
  it("keeps real article text", () => {
    expect(looksLikeNavBoilerplate("Die Notenbanker erhöhten den Einlagesatz um einen viertel Punkt auf 2,75 Prozent.")).toBe(false);
  });
  it("extracts article paragraphs and drops nav", () => {
    const html = `<html><body><nav>Sendungen Programm Podcasts Audio-Archiv</nav><article><p>Der Bundestag hat heute ein neues Gesetz zum besseren Schutz vor Diskriminierung beschlossen.</p><p>Betroffene bekommen künftig mehr Zeit für rechtliche Schritte gegen Benachteiligung.</p></article></body></html>`;
    const text = extractMainTextFromHtml(html);
    expect(text).toContain("Bundestag");
    expect(looksLikeNavBoilerplate(text)).toBe(false);
  });
});
