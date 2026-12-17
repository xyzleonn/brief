# brief. — Personal AI News Platform

**brief.** ist eine persönliche digitale Zeitung mit automatisierter Quellenrecherche, Faktenabgleich, Themen-Monitoring und KI-gestützten Morgen- und Abend-Briefings (Zeitzone `Europe/Berlin`).

## Kernfunktionen

- **Zwei tägliche Briefings (`Europe/Berlin`, inkl. Sommer-/Winterzeit):**
  - **Morgen-Briefing (08:00):** Kompakter Überblick mit bis zu 5 relevanten Entwicklungen.
  - **Abend-Briefing (20:00):** Fokus auf Updates zu laufenden Themen, neue Entscheidungen, Abstimmungen und Releases — ohne unveränderte Meldungen zu wiederholen.
- **12-stufige Recherche-Pipeline:** RSS-Discovery (`Tagesschau`, `Deutschlandfunk`, `WDR`, `Bundestag`, `BVerfG`, `Heise`, `Golem`, `ComputerBase`, `OpenAI`, `DeepMind`, `GitHub`, `NVIDIA`, `Steam`), Firecrawl-Extraktion, URL-Normalisierung, semantisches Clustering, Fakten-/Unsicherheits-Trennung und verifizierte Quellenlinks.
- **Provider-agnostische KI-Architektur:** Unterstützt Google Gemini, OpenAI, NVIDIA NIM, OpenAI-kompatible Endpunkte und lokales Ollama — getrennt konfigurierbar für Recherche, Klassifikation, Synthese und Verifikation inkl. Fallback-Routing und Tageslimits.
- **Themen-Monitoring:** Natursprachliche Beobachtungsaufträge mit Änderungs-Timeline, inkl. vorkonfiguriertem Standardthema *IP-Adressspeicherung in Deutschland*.
- **PWA & iPhone-optimiert:** Safe-Area-Support, Bottom-Navigation, Offline-Cache und Web Push (VAPID).

## Lokale Entwicklung

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

Ohne gesetzte `DATABASE_URL` startet **brief.** lokal automatisch mit persistentem eingebettetem PostgreSQL (`@electric-sql/pglite` unter `.data/pglite`). Für eine externe PostgreSQL-Instanz einfach `DATABASE_URL` in `.env.local` setzen und `pnpm db:push` ausführen.

### Tests & Build

```bash
pnpm test
pnpm build
```

## Cloudflare Workers Deployment (`vinext`)

**brief.** unterstützt Cloudflare Workers über `vinext` inkl. stündlichem Cron Trigger (`0 * * * *`) für `08:00` / `20:00` (`Europe/Berlin`) Briefings und Monitoring-Checks.

1. Kostenlose PostgreSQL-Datenbank (z. B. [Neon](https://neon.tech) oder Supabase + Cloudflare Hyperdrive) anlegen und `DATABASE_URL` bereithalten.
2. Worker bauen & deployen:

```bash
pnpm run build:vinext
pnpm dlx cf login
pnpm run deploy:vinext
```

3. Secrets im Cloudflare Dashboard oder per CLI setzen (`DATABASE_URL`, `SESSION_SECRET`, `ENCRYPTION_KEY`, `PUBLIC_MODE=true`).

## Hintergrund-Scheduler & Docker-Deployment

Der Scheduler läuft unabhängig vom Browser entweder über den eigenständigen Worker (`pnpm worker`) oder über einen externen Cron-Aufruf auf `POST /api/cron/tick` (mit `Authorization: Bearer $CRON_SECRET`).

```bash
cp .env.example .env
# Secrets und gewünschte API-Schlüssel in .env eintragen
docker compose up -d --build
```

Dabei starten:
1. `postgres` (PostgreSQL 17)
2. `web` (Next.js Standalone-Server auf Port `3000`)
3. `worker` (`pnpm worker` für automatische 08:00/20:00 Briefings & Monitoring-Checks)
