# Verbesserungsplan – brief. / tageslage.

Stand: 2026-12-17. Grundlage: Code-Review mit den Skills `deploy-security-guard` und `web-perf-lean` sowie manuelle Prüfung (Tests, Lint, Typecheck, Secret-Scan).

## Befund-Überblick

| Bereich | Status |
|---|---|
| Tests | 14/14 grün (6 Dateien), aber dünn: keine Tests für Auth, API-Routen, UI, Scheduler |
| Secret-Scan | Keine echten Secrets im Repo. `.env*`, `.data`, `.neon`, `.cloudflare` sind ignoriert. `.env.example` enthält nur Dev-Platzhalter |
| Lint | 8959 Probleme, fast alle aus dem generierten Ordner `.cloudflare/output` (nicht ignoriert). Echt: 1 Fehler in `theme-toggle.tsx:33`, einige Warnungen |
| Typecheck | `tsc` scheitert an `.next/types` (veraltete generierte Typen), kein Fehler im eigenen Code gefunden |
| Doku | README widerspricht der Konfiguration (Cron stündlich vs. `*/15`), Produktname uneinheitlich (brief. vs. tageslage.) |

## Phase 0 – Hygiene (0,5 Tag, geringes Risiko)

1. `eslint.config.mjs`: `.cloudflare/**`, `.vinext/**`, `dist/**`, `.data/**` zu `globalIgnores` hinzufügen. Danach sollte `pnpm lint` nur noch echte Befunde zeigen.
2. `theme-toggle.tsx`: `setState` im Effect ersetzen, z. B. Lazy-Initializer oder `useSyncExternalStore`. Der Inline-Script im Layout setzt den Wert bereits vor dem Rendern.
3. `src/db/seed.ts`: unbenutzten Import `hashPassword` entfernen.
4. `tsc`-Skript ergänzen (`typecheck`), `.next/types` aus `tsconfig include` nehmen oder vorher `next typegen` ausführen.
5. `vitest.config.ts`: `__dirname` durch `import.meta.dirname` ersetzen (Warnung).
6. Ungenutzte Create-Next-App-Assets löschen: `public/file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg`.
7. Namen vereinheitlichen (brief. oder tageslage.) in README, Manifest, Metadata, Token-Präfix und Service Worker.
8. Dokumentation korrigieren: Cron-Intervall (README sagt stündlich, `cloudflare.config.ts` sagt alle 15 Minuten).

**Fertig, wenn:** `pnpm lint`, `pnpm test`, `pnpm typecheck` sind grün.

## Phase 1 – Sicherheit (1–2 Tage, hohe Priorität)

1. **Secret-Fallbacks entfernen** (`encryption.ts`, `auth/crypto.ts`, `auth/token.ts`): Heute fällt der Code auf feste Strings zurück, wenn `ENCRYPTION_KEY` oder `SESSION_SECRET` fehlen. In Produktion muss der Start dann hart scheitern. Außerdem `ENCRYPTION_KEY` und `SESSION_SECRET` trennen und HKDF statt einfachem SHA-256 verwenden.
2. **Client-IP für Rate-Limits**: `x-forwarded-for` ist vom Client frei setzbar. Auf Cloudflare `cf-connecting-ip` nutzen, sonst nur die letzte vertrauenswürdige Adresse. Betrifft `login`, `register`, `token`, `token/login`, `live/refresh`.
3. **Rate-Limit persistent machen**: Die In-Memory-`Map` gilt pro Worker-Isolate und wird beim Neustart geleert, schützt also in Workers kaum. Umsetzung über Cloudflare Rate Limiting Binding, Durable Object oder DB-Tabelle. Zusätzlich Lockout pro Konto.
4. **Cron-Endpunkt fail-closed**: `/api/cron/tick` lässt Anfragen durch, wenn `CRON_SECRET` nicht gesetzt ist. Stattdessen ohne Secret immer 401/503 liefern. Vergleich mit `timingSafeEqual`.
5. **`/api/live/refresh` absichern**: Öffentlicher POST löst RSS-Ingest aus (Kosten, Missbrauch). Drosseln pro Instanz, globales Mindestintervall, ggf. nur eingeloggt oder per Turnstile.
6. **Passwort-Hashing**: `scryptSync` blockiert den Event-Loop und ist in Workers teuer. Auf asynchrones `scrypt` oder Argon2id/PBKDF2 über WebCrypto mit Parametern in der Hash-Zeichenkette (für spätere Migration) umstellen.
7. **Visitor-Modus prüfen**: `getVisitorFallbackUserId()` ordnet nicht eingeloggte Besucher dem Bootstrap-Owner zu. Alle Schreib-Routen (`/api/settings`, `/api/monitoring`, `bookmark`, `read`, `user/export`, `user/account`) einzeln darauf prüfen, dass Besucher nicht Owner-Daten lesen, ändern oder löschen und keine BYOK-Schlüssel setzen können. Dafür Tests schreiben.
8. **Security-Header ergänzen**: Content-Security-Policy (mit Nonce für das Inline-Theme-Script), HSTS, `frame-ancestors 'none'`. Die bestehenden Header in `next.config.ts` greifen nur im Next-Build, nicht im vinext/Workers-Build. Dort per Worker-Response setzen.
9. **CSRF**: Mutierende Routen bei Cookie-Auth auf Origin/`Sec-Fetch-Site`-Prüfung umstellen (SameSite=Lax allein reicht nicht für alle Fälle).
10. **SSRF**: DNS-Rebinding-Lücke (Auflösung vor `fetch`, nicht darin) dokumentieren. IPv6-Blockliste um `::ffff:`-Hex-Formen, `64:ff9b::/96`, `fec0::/10` erweitern. Redirects beim Abruf erneut validieren.
11. Dependency-Audit (`pnpm audit`) in CI aufnehmen.

### Status Phase 1 (umgesetzt 2026-12-17)

Erledigt: 1 (ohne HKDF, um bestehende BYOK-Schlüssel nicht unlesbar zu machen), 2, 4, 5 (In-Memory-Limit), 6, 7, 8 (nur sichere CSP-Direktiven, kein `script-src`), 9, 10 (IPv6 erweitert, Redirect-Prüfung offen).
Zusätzlich: Quellen ändern/umschalten nur noch für Rolle `owner` (Tabelle ist global), Push-Endpunkte werden per SSRF-Check validiert, `/api/monitoring/[id]/check` hat ein Rate-Limit.
Offen: 3 (persistentes Rate-Limit), 11 (`pnpm audit`: 1 moderate Meldung zu transitivem `fflate` über vinext), `script-src` mit Nonce.
Neu nötig in Produktion: `SESSION_SECRET` und `CRON_SECRET` müssen gesetzt sein, sonst Fehler beziehungsweise 503.

## Phase 2 – Zuverlässigkeit und Datenpfad (2–3 Tage)

1. **Doppelter Stack vereinfachen**: Next.js (`next dev/build`) und vinext/Vite laufen parallel, dazu Docker-Standalone und Worker. Entscheiden, welcher Pfad produktiv ist, und die anderen als „optional“ markieren oder entfernen. Weniger Pfade bedeuten weniger Abweichungen (z. B. Header, `node:dns`, PGlite).
2. **Scheduler idempotent**: `tickScheduler` alle 15 Minuten braucht eine Sperre (DB-Advisory-Lock oder Zeile mit Lease), damit Cron-Überlappung keine doppelten Briefings erzeugt. Tests für Zeitzonenwechsel (Sommer-/Winterzeit) ausbauen.
3. **RSS-Ingest**: Timeouts, Größenlimits, parallele Abrufe mit Obergrenze, bedingte Requests (`ETag`/`If-Modified-Since`), Quellen-Gesundheitsstatus (Fehlerzähler, Auto-Pause).
4. **Fehlerbehandlung vereinheitlichen**: Gemeinsamer Wrapper für API-Routen (Auth, Zod-Parse, Rate-Limit, JSON-Fehlerformat, Logging ohne Geheimnisse).
5. **Observability**: Strukturierte Logs, `/api/health` um DB- und Scheduler-Status erweitern, Fehlermeldungen für KI-Provider-Ausfälle sichtbar machen.
6. **Datenbank**: Indizes für häufige Abfragen prüfen (Artikel nach Datum/Thema, `sessions.tokenHash`, `sessions.expiresAt`), Aufräumjob für abgelaufene Sessions, Migrationen statt `db:push` für Produktion.

### Status Phase 2 und 3 (umgesetzt 2026-12-17)

Phase 2: Scheduler-Claim atomar, RSS global und gehärtet, Health-Check, Session-Cleanup. Offen: ETag-Abrufe, API-Wrapper, echte Migrationen.
Phase 3: Newsreader ohne Kursiv, Mono ohne Preload, Service Worker cached nur noch statische Assets (Seiten nie), Offline-Seite, Startseite lädt parallel, Cache-Control `private, no-cache` für dynamische Antworten.
Nicht nötig: Bundle-Splitting (Routen laden ihre Client-Komponente schon einzeln), Bildoptimierung (die App nutzt keine Bilder).
Offen: Lighthouse-/Web-Vitals-Messung im Browser, weitere Seiten parallelisieren (`archiv`, `monitoring`, `meldung`).

### Status Nachtrag (2026-12-17)

Erledigt: Migrations-Baseline (`drizzle/`), automatische Schema-Erweiterung beim Start (Spalten `users.last_seen_at`, `sources.etag`, `sources.last_modified`, Tabelle `rate_limits`), ETag/If-Modified-Since beim RSS-Abruf, Briefings und Monitoring nur noch für Owner und in den letzten 14 Tagen aktive Konten, persistentes Rate-Limit in der Datenbank, gemeinsamer API-Wrapper `src/lib/api/route.ts` (6 Routen umgestellt), CSP mit `script-src 'self' 'unsafe-inline'` in Worker und Next, `fflate` per Override gepatcht (`pnpm audit` sauber).
Offen: `script-src` mit Nonces, restliche Routen auf den API-Wrapper umstellen, Service Worker im echten Browser testen (der eingebaute Browser lehnt jeden Service Worker ab).

## Phase 3 – Performance und Frontend (2 Tage)

1. **Schriften**: Drei Google-Fonts (Newsreader inkl. Kursiv, Inter, JetBrains Mono) laden. Mono nur dort laden, wo sie gebraucht wird, Kursiv nur bei Bedarf, `adjustFontFallback` und `preload: false` für Sekundärschriften prüfen.
2. **Große Client-Komponenten aufteilen**: `einstellungen-client.tsx` (892 Zeilen), `heute-feed.tsx` (610), `monitoring-client.tsx` (332). Per `dynamic()`/Route-Splitting laden, Server Components für statische Teile nutzen. Bundle mit Analyzer messen und Budget festlegen.
3. **Service Worker** (`public/sw.js`): Der Cache speichert alle Same-Origin-GET-Antworten, auch personalisierte HTML-Seiten, und liefert sie bei Netzfehlern unabhängig vom Nutzer aus. Nur statische Assets und eine Offline-Seite cachen, `Vary`/Auth beachten, Cache-Größe begrenzen, Version pro Build hochzählen.
4. **Bilder**: `images.unoptimized: true`. Auf Workers Cloudflare Images oder vorab skalierte Formate (AVIF/WebP) nutzen, immer `width`/`height` setzen, unterhalb des Falzes `loading="lazy"`.
5. **Caching**: Öffentliche Seiten (`/entdecken`, Artikel) mit `revalidate`/Cache-Control versehen, API-Antworten mit passenden Headern. `runWorkerFirst: ["/*"]` prüfen, damit statische Pfade nicht unnötig den Worker wecken.
6. Core Web Vitals messen (Lighthouse CI, Web-Vitals-Reporter), Ziele: LCP < 2,5 s, CLS < 0,1, INP < 200 ms auf mobilem Netz.

## Phase 4 – UX, Barrierefreiheit, Design (2 Tage)

1. Audit mit `design-skills:accessibility-audit` und `ui-design-review:review` auf den Hauptseiten (Heute, Entdecken, Monitoring, Archiv, Einstellungen, Meldung/Artikel, Login/Token).
2. Kontrast prüfen: `--text-muted` (#71717a) auf `#fafafa` und `#09090b` liegt knapp an der Grenze; Statusfarben (Amber/Grün) im Light-Modus für Text prüfen.
3. Tastatur und Screenreader: Fokusreihenfolge, sichtbarer Fokus, `aria-live` für Lade- und Fehlerzustände, Beschriftungen der Icon-Buttons, `prefers-reduced-motion`.
4. Zustände: Leere Zustände, Ladeskelette, Fehlermeldungen mit Handlungsanweisung, Offline-Hinweis.
5. Deutsche Texte vereinheitlichen (Du/Sie, Datumsformate, Zeitzone sichtbar).
6. Barrierefreie Theme-Umschaltung (`aria-pressed`, System-Option), kein Flackern beim Laden.

## Phase 5 – Qualitätssicherung und Betrieb (2 Tage)

1. **Testabdeckung**: Auth-Flows, Visitor-Isolation, Settings/BYOK (Verschlüsselung Rundlauf), Scheduler (Lock, Zeitfenster), RSS-Parser mit Fixtures, SSRF-Randfälle, API-Routen per Handler-Aufruf. Ziel: 60 % Zeilenabdeckung im `lib/` und `app/api/`.
2. **E2E-Smoke** mit Playwright: Startseite, Token-Login, Thema wählen, Meldung öffnen, Offline-Fallback.
3. **CI** (GitHub Actions): `pnpm install --frozen-lockfile`, lint, typecheck, test, build, `pnpm audit`, Secret-Scan (gitleaks). Vor Deploy `deploy-security-guard` als Pflicht-Check.
4. **Deployment**: Staging-Worker, Secrets nur über `wrangler secret`, Rollback-Prozess, Datenbank-Backups (Neon-Branches).
5. **Dependency-Pflege**: Renovate/Dependabot, Pins prüfen (`@tailwindcss/turbopack` ist fest auf 4.3.3, `next` auf 16.5.2), `@types/node` auf Laufzeitversion anheben.
6. Entwickler-Doku: `CONTRIBUTING.md` mit Befehlen, Architekturübersicht, Umgebungsvariablen-Tabelle.

### Status Phase 4 (2026-12-17, teilweise)

Erledigt: Kontrast (`--text-muted`) in Hell und Dunkel auf mindestens 4,5:1, sichtbarer Tastaturfokus, Skip-Link, `aria-current` in beiden Navigationen, Mehr-Menü als Dialog mit Escape, Live-Regionen für Fehler und Hinweise, `prefers-reduced-motion`.
Offen: Screenreader-Test, leere Zustände und Ladeskelette, Fokusfalle im Mehr-Menü, Textgrößen unter 12 px in der mobilen Navigation.

### Status Phase 5 (2026-12-17)

Erledigt: 29 Tests inklusive Integrationstests (Token-Login, Besucher-Isolation, Owner-Rechte, Konto löschen, Cron, Rate-Limit, Scheduler-Claim und Aktivfilter) auf einer In-Memory-Datenbank, Smoke-Skript (`pnpm smoke`), CI-Workflow (lint, typecheck, Coverage, beide Builds, Smoke, Audit, gitleaks), Dependabot, `docs/OPERATIONS.md` mit Umgebungsvariablen, Deploy, Rollback, Staging und Schema-Prozess, `@types/node` 26, `engines`.
Der neue Test fand einen echten Fehler: Demo-Meldungen hatten einen global eindeutigen Slug, daher scheiterte die Kontoerstellung für jeden weiteren Nutzer am selben Tag mit 500. Behoben (Slug enthält jetzt die Nutzer-ID).
Offen: Zeilenabdeckung in `lib/` und `api/` liegt bei 38 % (Ziel 60 %; es fehlen vor allem Briefing-, Monitoring- und Provider-Code, die Netz oder KI brauchen), Playwright-E2E (Browser-Download nötig), Staging-Worker und Neon-Branch tatsächlich anlegen, Workflow in GitHub einmal laufen lassen.

## Reihenfolge und Aufwand

| Phase | Aufwand | Abhängigkeit |
|---|---|---|
| 0 Hygiene | 0,5 Tag | – |
| 1 Sicherheit | 1–2 Tage | Phase 0 (grüne Pipeline) |
| 2 Zuverlässigkeit | 2–3 Tage | Phase 1 (Rate-Limit-Store, Auth-Wrapper) |
| 3 Performance | 2 Tage | unabhängig, nach Phase 0 |
| 4 UX/A11y | 2 Tage | unabhängig |
| 5 QA/Betrieb | 2 Tage | läuft ab Phase 1 mit |

## Offene Punkte (nicht verifiziert)

- Es gibt im GitHub-Repo `xyzleonn/brief` keine Skills, daher war nichts Neues zu installieren. Die vorhandenen Skills liegen in `~/.claude/skills`.
- Die Website wurde nicht im Browser gerendert oder per Lighthouse gemessen. Die Befunde zu Performance und A11y stammen aus dem Code. Phase 3/4 beginnt deshalb mit einer Messung.
- Ob einzelne API-Routen im Visitor-Modus zu offen sind, ist nur vermutet und in Phase 1.7 zu prüfen.
