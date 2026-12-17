# Betrieb – tageslage.

## Umgebungsvariablen

| Variable | Pflicht in Produktion | Zweck |
|---|---|---|
| `DATABASE_URL` | ja | PostgreSQL (Neon o. ä.). Ohne Wert nutzt die lokale Entwicklung PGlite unter `.data/pglite`. |
| `SESSION_SECRET` | ja | Signiert Session- und Sync-Token-Hashes. Fehlt es, wirft die App einen Fehler. |
| `ENCRYPTION_KEY` | empfohlen | Verschlüsselt BYOK-Schlüssel. Fällt sonst auf `SESSION_SECRET` zurück. **Nach dem Setzen nie ändern**, sonst sind gespeicherte Schlüssel unlesbar. |
| `CRON_SECRET` | für HTTP-Cron | Ohne Wert antwortet `/api/cron/tick` mit 503. Der Cloudflare-Cron braucht es nicht. |
| `PUBLIC_MODE` | optional | Besuchermodus. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | optional | Bootstrap-Owner. |
| `GOOGLE_GENERATIVE_AI_API_KEY`, `OPENAI_API_KEY`, `NVIDIA_NIM_API_KEY`, `OPENAI_COMPAT_*`, `OLLAMA_*` | optional | KI-Anbieter. Ohne Schlüssel läuft der deterministische Zero-AI-Modus. |
| `FIRECRAWL_API_KEY`, `FIRECRAWL_BASE_URL` | optional | Volltext-Extraktion. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | für Web Push | Push-Benachrichtigungen. |
| `DAILY_TOKEN_LIMIT`, `DAILY_SPEND_LIMIT_USD` | optional | Standard-Tageslimits für KI-Kosten. |
| `BRIEFING_TIMEZONE` | optional | Standard `Europe/Berlin`. |
| `PGLITE_DIR` | nur Tests | `memory://` für eine isolierte In-Memory-Datenbank. |

## Deployment (Cloudflare Workers)

1. Secrets setzen (nie in Dateien oder Commits):
   ```bash
   pnpm dlx cf secret put DATABASE_URL
   pnpm dlx cf secret put SESSION_SECRET
   pnpm dlx cf secret put ENCRYPTION_KEY
   ```
2. Vor jedem Deploy lokal prüfen: `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm build:vinext`.
3. Deploy: `pnpm deploy:vinext`.
4. Danach: `BASE_URL=https://<deine-domain> pnpm smoke`.

**Staging:** Zweiten Worker mit eigenem Namen und eigener Neon-Branch-Datenbank anlegen und dieselben Schritte zuerst dort ausführen.

## Rollback

- **Code:** Vorherigen Commit auschecken, `pnpm build:vinext && pnpm deploy:vinext`. Cloudflare hält außerdem frühere Versionen vor, die im Dashboard unter *Workers → Deployments* mit einem Klick zurückgesetzt werden können.
- **Schema:** Änderungen sind additiv (`ADD COLUMN IF NOT EXISTS`). Ein Code-Rollback braucht keinen Schema-Rollback.
- **Daten:** Vor riskanten Änderungen einen Neon-Branch als Snapshot erzeugen und bei Bedarf als Hauptdatenbank zurückschalten.

## Überwachung

- `GET /api/health`: 200 `ok`, 503 `degraded` (kein erfolgreicher Scheduler-Job seit einer Stunde), 500 `error` (Datenbank nicht erreichbar). Einen externen Uptime-Check auf diese URL richten.
- Logs mit Präfix `[tageslage.*]` (`api`, `cron`, `scheduler`, `rate-limit`, `health`).

## Schema ändern

1. `src/db/schema.ts` anpassen.
2. Spalte/Tabelle idempotent in `BOOTSTRAP_SQL` in `src/db/index.ts` ergänzen.
3. Den Schnelltest (`SELECT ...` im Fast Path in `ensureDatabaseSchema`) um die neue Spalte erweitern, damit bestehende Datenbanken die Änderung beim nächsten Start erhalten.
4. `pnpm db:generate` für die Drizzle-Dateien, dann einen Test ergänzen.

## Abhängigkeiten

Dependabot öffnet wöchentlich gebündelte PRs. Bewusste Pins: `next` und `eslint-config-next` (16.5.2), `tailwindcss` und `@tailwindcss/turbopack` (4.3.3) müssen zusammen angehoben werden.
