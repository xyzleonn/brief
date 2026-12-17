# Contributing to brief.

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

## Pull Request Checklist

- Run `pnpm test` and `pnpm build` before submitting.
- Never commit `.env`, `.env.local`, or real API credentials.
- Keep editorial outputs grounded in retrieved sources without inventing URLs or facts.
