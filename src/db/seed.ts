import { count, eq } from "drizzle-orm";
import { db, ensureDatabaseSchema } from "./index";
import {
  DEFAULT_AI_CONFIG,
  articleRevisions,
  briefings,
  generatedArticles,
  interests,
  monitoringEvents,
  monitoringTopics,
  sourceCitations,
  sources,
  userPreferences,
  users,
} from "./schema";
import { getBerlinDateKey } from "@/lib/timezone";

export const DEFAULT_CATEGORIES = [
  {
    slug: "ki-chatgpt",
    name: "KI & ChatGPT",
    description: "Modelle, Forschung, KI-Regulierung und Entwicklerwerkzeuge.",
    priority: 9,
    sortOrder: 0,
  },
  {
    slug: "technologie-programmierung",
    name: "Technologie & Programmierung",
    description: "Softwareentwicklung, Open Source, Hardware und Sicherheit.",
    priority: 8,
    sortOrder: 1,
  },
  {
    slug: "politik-weltgeschehen",
    name: "Politik & Weltgeschehen",
    description: "Bundespolitik, Europa, Geopolitik und Gesetzgebung.",
    priority: 8,
    sortOrder: 2,
  },
  {
    slug: "deutschland-nrw",
    name: "Deutschland & Nordrhein-Westfalen",
    description: "Landespolitik, Infrastruktur, Bildung und Regionales aus NRW.",
    priority: 8,
    sortOrder: 3,
  },
  {
    slug: "wirtschaft-finanzen",
    name: "Wirtschaft & Finanzen",
    description: "Märkte, Geldpolitik, Konjunktur und Unternehmensmeldungen.",
    priority: 7,
    sortOrder: 4,
  },
  {
    slug: "gaming",
    name: "Gaming",
    description: "Spiele-Releases, Engines, Studios und Plattform-Updates.",
    priority: 6,
    sortOrder: 5,
  },
  {
    slug: "gesellschaft-psychologie",
    name: "Gesellschaft & Psychologie",
    description: "Forschung, Arbeitswelt, Medienkultur und Soziales.",
    priority: 6,
    sortOrder: 6,
  },
] as const;

export const DEFAULT_SOURCES = [
  {
    name: "Tagesschau",
    url: "https://www.tagesschau.de",
    feedUrl: "https://www.tagesschau.de/infoservices/alle-meldungen-100~rss2.xml",
    categorySlug: "politik-weltgeschehen",
    sourceType: "journalism",
    credibilityScore: 95,
    language: "de",
  },
  {
    name: "Deutschlandfunk",
    url: "https://www.deutschlandfunk.de",
    feedUrl: "https://www.deutschlandfunk.de/nachrichten-100.rss",
    categorySlug: "politik-weltgeschehen",
    sourceType: "journalism",
    credibilityScore: 95,
    language: "de",
  },
  {
    name: "WDR Aktuell",
    url: "https://www1.wdr.de",
    feedUrl: "https://www1.wdr.de/uebersicht-100.feed",
    categorySlug: "deutschland-nrw",
    sourceType: "journalism",
    credibilityScore: 92,
    language: "de",
  },
  {
    name: "Deutscher Bundestag",
    url: "https://www.bundestag.de",
    feedUrl:
      "https://www.bundestag.de/static/appdata/includes/rss/aktuelle_meldungen.rss",
    categorySlug: "politik-weltgeschehen",
    sourceType: "official",
    credibilityScore: 99,
    language: "de",
  },
  {
    name: "Bundesregierung",
    url: "https://www.bundesregierung.de",
    feedUrl:
      "https://www.bundesregierung.de/service/rss/breg-de/1151246/feed.xml",
    categorySlug: "politik-weltgeschehen",
    sourceType: "official",
    credibilityScore: 98,
    language: "de",
  },
  {
    name: "Heise Online",
    url: "https://www.heise.de",
    feedUrl: "https://www.heise.de/rss/heise-atom.xml",
    categorySlug: "technologie-programmierung",
    sourceType: "tech",
    credibilityScore: 90,
    language: "de",
  },
  {
    name: "Golem.de",
    url: "https://www.golem.de",
    feedUrl: "https://rss.golem.de/rss.php?feed=ATOM1.0",
    categorySlug: "technologie-programmierung",
    sourceType: "tech",
    credibilityScore: 88,
    language: "de",
  },
  {
    name: "ComputerBase",
    url: "https://www.computerbase.de",
    feedUrl: "https://www.computerbase.de/rss/news.xml",
    categorySlug: "technologie-programmierung",
    sourceType: "tech",
    credibilityScore: 88,
    language: "de",
  },
  {
    name: "OpenAI News",
    url: "https://openai.com/news",
    feedUrl: "https://openai.com/news/rss.xml",
    categorySlug: "ki-chatgpt",
    sourceType: "official",
    credibilityScore: 92,
    language: "en",
  },
  {
    name: "Google DeepMind",
    url: "https://deepmind.google",
    feedUrl: "https://blog.google/technology/google-deepmind/rss/",
    categorySlug: "ki-chatgpt",
    sourceType: "official",
    credibilityScore: 94,
    language: "en",
  },
  {
    name: "GitHub Blog",
    url: "https://github.blog",
    feedUrl: "https://github.blog/feed/",
    categorySlug: "technologie-programmierung",
    sourceType: "official",
    credibilityScore: 91,
    language: "en",
  },
  {
    name: "NVIDIA Blog",
    url: "https://blogs.nvidia.com",
    feedUrl: "https://blogs.nvidia.com/feed/",
    categorySlug: "ki-chatgpt",
    sourceType: "official",
    credibilityScore: 90,
    language: "en",
  },
  {
    name: "Steam News",
    url: "https://store.steampowered.com",
    feedUrl: "https://store.steampowered.com/feeds/news.xml",
    categorySlug: "gaming",
    sourceType: "official",
    credibilityScore: 86,
    language: "en",
  },
  {
    name: "Tagesschau Wirtschaft",
    url: "https://www.tagesschau.de/wirtschaft",
    feedUrl: "https://www.tagesschau.de/wirtschaft/index~rss2.xml",
    categorySlug: "wirtschaft-finanzen",
    sourceType: "journalism",
    credibilityScore: 94,
    language: "de",
  },
  {
    name: "Tagesschau Gesellschaft",
    url: "https://www.tagesschau.de/inland/gesellschaft",
    feedUrl: "https://www.tagesschau.de/inland/gesellschaft/index~rss2.xml",
    categorySlug: "gesellschaft-psychologie",
    sourceType: "journalism",
    credibilityScore: 95,
    language: "de",
  },
] as const;

export async function seedSourcesIfEmpty(): Promise<void> {
  await ensureDatabaseSchema();
  const [{ value }] = await db.select({ value: count() }).from(sources);
  if (value === 0) {
    await db
      .insert(sources)
      .values([...DEFAULT_SOURCES])
      .onConflictDoNothing({ target: sources.feedUrl });
    return;
  }

  // Self-heal known broken/moved default RSS endpoints and source categories on existing databases.
  await Promise.all([
    db
      .update(sources)
      .set({
        name: "Bundesregierung",
        url: "https://www.bundesregierung.de",
        feedUrl:
          "https://www.bundesregierung.de/service/rss/breg-de/1151246/feed.xml",
        lastError: null,
        errorCount: 0,
      })
      .where(
        eq(
          sources.feedUrl,
          "https://www.bundesverfassungsgericht.de/SiteGlobals/Functions/RSSFeed/DE/RSSNewsfeed/RSSNewsfeed.xml",
        ),
      ),
    db
      .update(sources)
      .set({
        name: "Tagesschau Gesellschaft",
        url: "https://www.tagesschau.de/inland/gesellschaft",
        feedUrl: "https://www.tagesschau.de/inland/gesellschaft/index~rss2.xml",
        lastError: null,
        errorCount: 0,
      })
      .where(
        eq(
          sources.feedUrl,
          "https://www.deutschlandfunkkultur.de/aktuell-100.rss",
        ),
      ),
    db
      .update(sources)
      .set({ categorySlug: "technologie-programmierung" })
      .where(eq(sources.feedUrl, "https://www.computerbase.de/rss/news.xml")),
  ]);
}

export async function seedUserDefaults(userId: number): Promise<void> {
  await ensureDatabaseSchema();

  // Preferences
  await db
    .insert(userPreferences)
    .values({
      userId,
      theme: "system",
      timezone: "Europe/Berlin",
      morningTime: "08:00",
      eveningTime: "20:00",
      researchDepth: "balanced",
      dailyTokenLimit: Number(process.env.DAILY_TOKEN_LIMIT ?? 250000),
      dailySpendLimitUsd: Number(process.env.DAILY_SPEND_LIMIT_USD ?? 2.5),
      aiConfig: DEFAULT_AI_CONFIG,
    })
    .onConflictDoNothing({ target: userPreferences.userId });

  // Interests
  for (const cat of DEFAULT_CATEGORIES) {
    await db
      .insert(interests)
      .values({
        userId,
        slug: cat.slug,
        name: cat.name,
        description: cat.description,
        priority: cat.priority,
        sortOrder: cat.sortOrder,
        enabled: true,
      })
      .onConflictDoNothing();
  }

  // Default Monitoring Topic: IP-Adressspeicherung in Deutschland
  const existingTopics = await db
    .select({ id: monitoringTopics.id })
    .from(monitoringTopics)
    .where(eq(monitoringTopics.userId, userId));

  if (existingTopics.length === 0) {
    const [topic] = await db
      .insert(monitoringTopics)
      .values({
        userId,
        slug: "ip-adressspeicherung-in-deutschland",
        title: "IP-Adressspeicherung in Deutschland",
        instructions:
          "Überwache den deutschen Gesetzgebungsprozess zur verpflichtenden Speicherung von IP-Adressen. Priorisiere offizielle Parlaments- und Regierungsdokumente sowie Urteile. Verfolge Gesetzesentwürfe, Änderungsanträge, Abstimmungen im Bundestag, Änderungen bei Speicherfristen, öffentliche Kritik, Stellungnahmen von Cybersicherheits-Experten und Bürgerrechtsorganisationen (z. B. GFF, CCC, Netzpolitik), Petitionen sowie gerichtliche Entwicklungen (BVerfG, EuGH). Bewerte Auswirkungen auf Privatsphäre und Strafverfolgung ausgewogen.",
        checkFrequencyMinutes: 360,
        preferredSources: [
          "bundestag.de",
          "bundesregierung.de",
          "bundesverfassungsgericht.de",
          "heise.de",
          "tagesschau.de",
          "deutschlandfunk.de",
        ],
        keywords: [
          "IP-Adressspeicherung",
          "Vorratsdatenspeicherung",
          "Quick-Freeze",
          "Telekommunikationsgesetz",
          "StPO",
          "EuGH",
          "BVerfG",
        ],
        relevanceThreshold: 0.65,
        notifyOnChange: true,
        status: "active",
        isDefault: true,
        previousSummary:
          "Ausgangsbasis eingerichtet: Beobachtung der laufenden Debatte zwischen verpflichtender IP-Adressspeicherung (Mindestspeicherfristen) und dem Quick-Freeze-Verfahren auf Bundes- und EU-Ebene.",
        lastChangedAt: new Date(),
      })
      .returning();

    if (topic) {
      await db.insert(monitoringEvents).values({
        topicId: topic.id,
        title: "Monitoring-Basis: Rechtsrahmen & parlamentarische Ausgangslage",
        summary:
          "Initiale Beobachtungsbasis für die geplante gesetzliche Regelung zur Speicherung von IP-Adressen in Deutschland. Im Fokus stehen Abgrenzungen zum EuGH-Urteil zu anlassloser Vorratsdatenspeicherung sowie das Verhältnis zu Quick-Freeze-Entwürfen.",
        impactBalanced:
          "Strafverfolgungsbehörden betonen die Bedeutung von IP-Zuordnungen bei der Bekämpfung schwerer Online-Kriminalität; Datenschutz- und Bürgerrechtsorganisationen verweisen auf verfassungsrechtliche Schranken und das Risiko einer flächendeckenden Verkehrsdatenerfassung.",
        changeType: "legislative",
        sourceLinks: [
          {
            title: "Deutscher Bundestag — Aktuelle Gesetzgebung",
            url: "https://www.bundestag.de",
            publisher: "Deutscher Bundestag",
          },
          {
            title: "Bundesverfassungsgericht — Pressemitteilungen",
            url: "https://www.bundesverfassungsgericht.de",
            publisher: "Bundesverfassungsgericht",
          },
        ],
        significanceScore: 0.8,
        notified: false,
        isDemo: true,
      });
    }
  }
}

export async function seedDemoBriefingIfEmpty(userId: number): Promise<void> {
  await ensureDatabaseSchema();
  const [{ value }] = await db
    .select({ value: count() })
    .from(briefings)
    .where(eq(briefings.userId, userId));

  if (value > 0) return;

  const dateKey = getBerlinDateKey();
  const [briefing] = await db
    .insert(briefings)
    .values({
      userId,
      briefingDate: dateKey,
      edition: "morning",
      title: "Morgen-Briefing — Vorschau-Ausgabe",
      introSummary:
        "Diese Vorschau zeigt das redaktionelle Format von tageslage. Starte in den Einstellungen oder über „Jetzt generieren“ eine Live-Recherche, um echte, tagesaktuelle Quellen auszuwerten.",
      totalReadingMinutes: 4,
      status: "published",
      isDemo: true,
      publishedAt: new Date(),
    })
    .returning();

  if (!briefing) return;

  const demoArticles = [
    {
      slug: `demo-ki-modellarchitekturen-${dateKey}-u${userId}`,
      headline:
        "Vorschau: Offene KI-Schnittstellen und lokale Modelle gewinnen im Produktiveinsatz an Bedeutung",
      categorySlug: "ki-chatgpt",
      categoryName: "KI & ChatGPT",
      summary:
        "Unternehmen und Entwickler setzen zunehmend auf hybride Architekturen, die günstige Klassifikationsmodelle mit spezialisierten Synthese-Modellen und lokalen Endpunkten kombinieren.",
      background:
        "Während frühe KI-Integrationen häufig an einen einzigen Cloud-Anbieter gebunden waren, ermöglichen standardisierte OpenAI-kompatible Schnittstellen und lokale Laufzeitumgebungen wie Ollama eine gezielte Aufgabenverteilung nach Kosten, Latenz und Datenschutz.",
      whyItMatters:
        "Für persönliche Werkzeuge und Redaktionssysteme sinken dadurch die laufenden API-Kosten deutlich, ohne bei komplexen Verifikationsaufgaben auf leistungsfähige Modelle verzichten zu müssen.",
      confirmedFacts: [
        "Diese Meldung ist eine klar gekennzeichnete Vorschau zur Demonstration der Artikelstruktur.",
        "Über die Einstellungen lassen sich Gemini, OpenAI, NVIDIA NIM, Ollama und kompatible Endpunkte getrennt je Aufgabe konfigurieren.",
      ],
      remainingUncertainties: [
        "Live-Nachrichten werden erst nach dem ersten Abruf konfigurierter RSS-Feeds und optionaler Firecrawl-Extraktion generiert.",
      ],
      readingTimeMinutes: 2,
      isUpdate: false,
      significanceScore: 88,
      citations: [
        {
          title: "OpenAI News",
          url: "https://openai.com/news",
          publisher: "OpenAI",
          credibilityLabel: "Primärquelle",
          evidenceSnippet: "Beispielhafte Primärquelle für KI-Ankündigungen.",
        },
        {
          title: "Google DeepMind Blog",
          url: "https://deepmind.google",
          publisher: "Google DeepMind",
          credibilityLabel: "Primärquelle",
          evidenceSnippet: "Forschungs- und Modellveröffentlichungen.",
        },
      ],
    },
    {
      slug: `demo-nrw-digitalisierung-${dateKey}-u${userId}`,
      headline:
        "Vorschau: Quellenprüfung und Föderalismus-Monitoring in Deutschland & NRW",
      categorySlug: "deutschland-nrw",
      categoryName: "Deutschland & Nordrhein-Westfalen",
      summary:
        "tageslage. bündelt überregionale Meldungen von Tagesschau und Deutschlandfunk mit regionalen Entwicklungen aus Nordrhein-Westfalen und amtlichen Parlamentsdokumenten.",
      background:
        "Gerade bei landespolitischen Themen und Infrastrukturprojekten in NRW liegen relevante Details oft verteilt zwischen WDR-Berichterstattung, Ministeriumsmitteilungen und Landtagsdrucksachen.",
      whyItMatters:
        "Durch automatische Themen-Cluster und Faktenabgleich werden Doppelmeldungen reduziert und Aktualisierungen sauber von neuen Ereignissen getrennt.",
      confirmedFacts: [
        "WDR, Tagesschau, Deutschlandfunk und Deutscher Bundestag sind als Standardquellen vorkonfiguriert.",
        "Alle externen Inhalte werden vor der Weiterverarbeitung bereinigt und gegen Prompt-Injection abgeschirmt.",
      ],
      remainingUncertainties: [
        "Konkrete Tagesmeldungen erscheinen nach Ausführung der Live-Pipeline.",
      ],
      readingTimeMinutes: 2,
      isUpdate: false,
      significanceScore: 80,
      citations: [
        {
          title: "WDR Aktuell",
          url: "https://www1.wdr.de",
          publisher: "WDR",
          credibilityLabel: "Öffentlich-rechtlich",
          evidenceSnippet: "Regionale Berichterstattung für Nordrhein-Westfalen.",
        },
        {
          title: "Tagesschau",
          url: "https://www.tagesschau.de",
          publisher: "ARD Tagesschau",
          credibilityLabel: "Öffentlich-rechtlich",
          evidenceSnippet: "Überregionale Nachrichtenlage.",
        },
      ],
    },
  ];

  for (const item of demoArticles) {
    const [article] = await db
      .insert(generatedArticles)
      .values({
        briefingId: briefing.id,
        userId,
        slug: item.slug,
        headline: item.headline,
        categorySlug: item.categorySlug,
        categoryName: item.categoryName,
        summary: item.summary,
        background: item.background,
        whyItMatters: item.whyItMatters,
        confirmedFacts: item.confirmedFacts,
        remainingUncertainties: item.remainingUncertainties,
        relatedDevelopments: [],
        readingTimeMinutes: item.readingTimeMinutes,
        isUpdate: item.isUpdate,
        significanceScore: item.significanceScore,
        isDemo: true,
        publishedAt: new Date(),
      })
      .returning();

    if (article) {
      for (const cit of item.citations) {
        await db.insert(sourceCitations).values({
          articleId: article.id,
          title: cit.title,
          url: cit.url,
          publisher: cit.publisher,
          credibilityLabel: cit.credibilityLabel,
          evidenceSnippet: cit.evidenceSnippet,
        });
      }
      await db.insert(articleRevisions).values({
        articleId: article.id,
        version: 1,
        changeNote: "Initiale Vorschau-Ausgabe erstellt",
        snapshot: {
          headline: item.headline,
          summary: item.summary,
        },
      });
    }
  }
}

const globalForSeed = globalThis as unknown as {
  __briefOwnerId?: number;
};

export async function ensureBootstrapOwner(): Promise<number> {
  await ensureDatabaseSchema();
  if (globalForSeed.__briefOwnerId) {
    return globalForSeed.__briefOwnerId;
  }
  await seedSourcesIfEmpty();

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, "owner"))
    .limit(1);
  if (existing.length > 0) {
    globalForSeed.__briefOwnerId = existing[0].id;
    return existing[0].id;
  }

  const [owner] = await db
    .insert(users)
    .values({
      email: null,
      name: "Redaktion",
      passwordHash: "",
      role: "owner",
    })
    .returning({ id: users.id });

  await seedUserDefaults(owner.id);
  await seedDemoBriefingIfEmpty(owner.id);
  globalForSeed.__briefOwnerId = owner.id;
  return owner.id;
}
