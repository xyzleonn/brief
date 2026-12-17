import { describe, expect, it } from "vitest";
import { extractOgImage, normalizeImageUrl } from "../src/lib/pipeline/images";
import { parseFeedXml } from "../src/lib/pipeline/rss";

const rss = (item: string) =>
  `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>t</title>${item}</channel></rss>`;

describe("normalizeImageUrl", () => {
  it("upgrades http, resolves relative urls, rejects unsafe or svg", () => {
    expect(normalizeImageUrl("http://a.de/x.jpg")).toBe("https://a.de/x.jpg");
    expect(normalizeImageUrl("/img/x.jpg", "https://a.de/news/1")).toBe("https://a.de/img/x.jpg");
    expect(normalizeImageUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeImageUrl("data:image/png;base64,AAAA")).toBeNull();
    expect(normalizeImageUrl("https://a.de/logo.svg")).toBeNull();
  });
});

describe("feed images", () => {
  it("reads media:thumbnail and ignores audio enclosures", () => {
    const [a] = parseFeedXml(
      rss(`<item><title>Eins</title><link>https://a.de/1</link><enclosure url="https://a.de/p.mp3" type="audio/mpeg"/><media:thumbnail url="https://a.de/t.jpg"/></item>`),
    );
    expect(a.imageUrl).toBe("https://a.de/t.jpg");
  });
  it("takes the image media:content out of several entries", () => {
    const [a] = parseFeedXml(
      rss(`<item><title>Zwei</title><link>https://a.de/2</link><media:content url="https://a.de/v.mp4" medium="video"/><media:content url="https://a.de/i.jpg" medium="image"/></item>`),
    );
    expect(a.imageUrl).toBe("https://a.de/i.jpg");
  });
  it("falls back to the first <img> in the item html", () => {
    const [a] = parseFeedXml(
      rss(`<item><title>Drei</title><link>https://a.de/3</link><content:encoded><![CDATA[<p><img src="https://a.de/c.png" alt=""></p>Text]]></content:encoded></item>`),
    );
    expect(a.imageUrl).toBe("https://a.de/c.png");
  });
  it("returns null without any image", () => {
    const [a] = parseFeedXml(rss(`<item><title>Vier</title><link>https://a.de/4</link></item>`));
    expect(a.imageUrl).toBeNull();
  });
});

describe("extractOgImage", () => {
  it("prefers og:image and resolves relative urls", () => {
    const html = `<html><head><meta name="twitter:image" content="https://a.de/tw.jpg"><meta property="og:image" content="/media/og.jpg"></head></html>`;
    expect(extractOgImage(html, "https://a.de/news/1")).toBe("https://a.de/media/og.jpg");
  });
  it("returns null when absent", () => {
    expect(extractOgImage("<html><head></head></html>", "https://a.de/")).toBeNull();
  });
});
