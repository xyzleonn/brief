# Contributing to tageslage.

Contributions are welcome!

## Development Setup

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

No external database or AI API keys are required for local development:
- **Database:** Uses persistent embedded PostgreSQL (`@electric-sql/pglite`) under `.data/pglite` when `DATABASE_URL` is unset.
- **AI Mode:** Runs in deterministic Zero-AI extractive mode by default, or uses per-user BYOK / local Ollama keys configured in **Einstellungen → KI-Modelle**.

## Befehle

| Befehl | Zweck |
|---|---|
| `pnpm lint` / `pnpm typecheck` | Statische Prüfung |
| `pnpm test` / `pnpm test:coverage` | Tests (nutzen eine In-Memory-Datenbank, nie `.data/`) |
| `pnpm build` / `pnpm build:vinext` | Next.js- und Cloudflare-Build, beide müssen laufen |
| `BASE_URL=... pnpm smoke` | Black-Box-Prüfung eines laufenden Servers |

## Architektur in Kürze

- `src/app`: Seiten (Server Components) und `api/`-Routen. Neue Routen mit `apiRoute` aus `src/lib/api/route.ts` bauen (Login, Rate-Limit, Fehlerprotokoll).
- `src/lib/pipeline`: RSS, Clustering, Briefing. `src/lib/scheduler`: Jobs. `src/lib/security`: SSRF, Rate-Limit, Secrets, Header.
- `src/db`: Schema und idempotenter Start-Bootstrap. Betrieb und Umgebungsvariablen: `docs/OPERATIONS.md`.

## Pull Request Checklist

- Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm build:vinext` before submitting (CI runs the same).
- Add a test for every security-relevant or data-changing route.
- Never commit `.env`, `.env.local`, or real API credentials.
- Keep editorial outputs grounded in retrieved sources without inventing URLs or facts.
