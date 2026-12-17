import { describe, expect, it } from "vitest";
import { parseFeedXml } from "../src/lib/pipeline/rss";
import { clusterArticles } from "../src/lib/pipeline/clustering";

describe("RSS parsing and semantic clustering", () => {
  it("parses RSS 2.0 items and strips HTML tags from description", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0">
        <channel>
          <title>Test Feed</title>
          <item>
            <title>Bundestag berät über IP-Adressspeicherung</title>
            <link>https://www.tagesschau.de/inland/ip-speicherung-100.html</link>
            <description><![CDATA[<p>Debatte im <b>Bundestag</b> über Speicherfristen.</p>]]></description>
            <pubDate>Thu, 17 Dec 2026 07:00:00 +0100</pubDate>
          </item>
        </channel>
      </rss>`;
    const items = parseFeedXml(xml);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("Bundestag berät über IP-Adressspeicherung");
    expect(items[0].summary).toBe("Debatte im Bundestag über Speicherfristen.");
  });

  it("clusters articles covering the same event", () => {
    const now = new Date();
    const clusters = clusterArticles([
      {
        id: 1,
        title: "Bundestag debattiert Gesetz zur IP-Adressspeicherung",
        summarySnippet: "Beratung über Mindestspeicherfristen und Quick-Freeze.",
        categorySlug: "politik-weltgeschehen",
        credibilityScore: 95,
        publishedAt: now,
        priorityWeight: 8,
      },
      {
        id: 2,
        title: "IP-Adressspeicherung: Bundestag debattiert neues Gesetz",
        summarySnippet: "Abgeordnete beraten über Speicherfristen und Quick-Freeze.",
        categorySlug: "politik-weltgeschehen",
        credibilityScore: 92,
        publishedAt: now,
        priorityWeight: 8,
      },
      {
        id: 3,
        title: "Neues Open-Source Sprachmodell veröffentlicht",
        summarySnippet: "Entwickler stellen kompaktes Modell für lokale Hardware vor.",
        categorySlug: "ki-chatgpt",
        credibilityScore: 90,
        publishedAt: now,
        priorityWeight: 9,
      },
    ]);

    expect(clusters).toHaveLength(2);
    const bundestagCluster = clusters.find((c) => c.articles.length === 2);
    expect(bundestagCluster).toBeDefined();
  });
});
