import type { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { drizzle as drizzleNeonHttp } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "./schema";

type DbInstance = ReturnType<typeof drizzlePostgres<typeof schema>>;

const globalForDb = globalThis as unknown as {
  __briefDb?: DbInstance;
  __briefPglite?: { exec: (sql: string) => Promise<unknown> };
  __briefInitPromise?: Promise<void>;
  __briefSchemaReady?: boolean;
};

function isCloudflareWorkers(): boolean {
  return (
    typeof navigator !== "undefined" &&
    navigator.userAgent === "Cloudflare-Workers"
  );
}

function normalizeDatabaseUrl(databaseUrl: string): string {
  const url = new URL(databaseUrl);
  url.searchParams.delete("channel_binding");
  if (!url.searchParams.has("sslmode")) {
    url.searchParams.set("sslmode", "require");
  }
  return url.toString();
}

function createNeonDb(databaseUrl: string): DbInstance {
  const cleanUrl = normalizeDatabaseUrl(databaseUrl);
  const sqlClient = neon(cleanUrl);
  return drizzleNeonHttp(sqlClient, { schema }) as unknown as DbInstance;
}

async function createRemoteDb(databaseUrl: string): Promise<DbInstance> {
  const cleanUrl = normalizeDatabaseUrl(databaseUrl);

  // In Cloudflare Workers or with Neon URLs, use stateless HTTP driver
  // to avoid cross-request TCP socket I/O errors in workerd isolates.
  if (isCloudflareWorkers() || cleanUrl.includes("neon.tech")) {
    const sqlClient = neon(cleanUrl);
    return drizzleNeonHttp(sqlClient, { schema }) as unknown as DbInstance;
  }

  // Dynamic runtime module names keep Node-only postgres.js out of the Worker bundle.
  const pgMod = "postgres";
  const drizzlePgMod = "drizzle-orm/postgres-js";
  const [{ default: postgres }, { drizzle }] = (await Promise.all([
    import(/* @vite-ignore */ pgMod),
    import(/* @vite-ignore */ drizzlePgMod),
  ])) as [
    { default: (url: string, opts: Record<string, unknown>) => unknown },
    { drizzle: (client: unknown, opts: { schema: typeof schema }) => DbInstance },
  ];

  const client = postgres(cleanUrl, {
    max: 10,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
    ssl: "require",
  });
  return drizzle(client, { schema });
}

async function createLocalPgliteDb(): Promise<DbInstance> {
  // Dynamic runtime module names prevent Vite/Rolldown from bundling ~400 KB of
  // PGlite into the Cloudflare Worker build where DATABASE_URL is always used.
  const pathMod = "node:path";
  const fsMod = "node:fs";
  const pgliteMod = "@electric-sql/pglite";
  const drizzlePgliteMod = "drizzle-orm/pglite";
  const [{ default: path }, { default: fs }, { PGlite }, { drizzle }] =
    (await Promise.all([
      import(/* @vite-ignore */ pathMod),
      import(/* @vite-ignore */ fsMod),
      import(/* @vite-ignore */ pgliteMod),
      import(/* @vite-ignore */ drizzlePgliteMod),
    ])) as [
      { default: typeof import("node:path") },
      { default: typeof import("node:fs") },
      { PGlite: new (dir?: string) => { exec: (sql: string) => Promise<unknown> } },
      { drizzle: (client: unknown, opts: { schema: typeof schema }) => DbInstance },
    ];
  // PGLITE_DIR=memory:// gives an isolated in-memory database (used by the test suite).
  const configured = process.env.PGLITE_DIR;
  const inMemory = configured === "memory://";
  const dataDir = configured && !inMemory ? configured : path.join(process.cwd(), ".data", "pglite");
  if (!inMemory) fs.mkdirSync(dataDir, { recursive: true });
  const pglite =
    globalForDb.__briefPglite ?? (inMemory ? new PGlite() : new PGlite(dataDir));
  globalForDb.__briefPglite = pglite as unknown as {
    exec: (sql: string) => Promise<unknown>;
  };
  return drizzle(pglite as never, { schema }) as unknown as DbInstance;
}

function getDatabaseUrlSync(): string | undefined {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  return undefined;
}

async function resolveDatabaseUrl(): Promise<string | undefined> {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  try {
    const modName = "cloudflare:workers";
    const cfWorkers = (await import(/* @vite-ignore */ modName)) as {
      env?: { DATABASE_URL?: string };
    };
    if (cfWorkers?.env?.DATABASE_URL) {
      process.env.DATABASE_URL = cfWorkers.env.DATABASE_URL;
      return cfWorkers.env.DATABASE_URL;
    }
  } catch {
    // Not running inside Cloudflare Workers
  }
  return undefined;
}

function getDbSync(): DbInstance {
  if (globalForDb.__briefDb) return globalForDb.__briefDb;
  const databaseUrl = getDatabaseUrlSync();
  if (
    databaseUrl &&
    !databaseUrl.startsWith("pglite://") &&
    (isCloudflareWorkers() || databaseUrl.includes("neon.tech"))
  ) {
    const instance = createNeonDb(databaseUrl);
    globalForDb.__briefDb = instance;
    return instance;
  }
  throw new Error(
    "Database not initialized. Call ensureDatabaseSchema() first or set DATABASE_URL.",
  );
}

// Lazy proxy so importing `@/db` in Workers never touches PGlite when DATABASE_URL is set,
// while local Node dev initializes PGlite on first ensureDatabaseSchema() call.
export const db: DbInstance = new Proxy({} as DbInstance, {
  get(_target, prop, receiver) {
    const instance = getDbSync();
    return Reflect.get(instance, prop, receiver);
  },
});

const BOOTSTRAP_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE,
  token_hash TEXT UNIQUE,
  name TEXT NOT NULL DEFAULT 'Leser',
  password_hash TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'member',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_hash TEXT UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS sessions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS user_preferences (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  theme TEXT NOT NULL DEFAULT 'system',
  timezone TEXT NOT NULL DEFAULT 'Europe/Berlin',
  morning_time TEXT NOT NULL DEFAULT '08:00',
  evening_time TEXT NOT NULL DEFAULT '20:00',
  preferred_language TEXT NOT NULL DEFAULT 'all',
  research_depth TEXT NOT NULL DEFAULT 'balanced',
  daily_token_limit INTEGER NOT NULL DEFAULT 250000,
  daily_spend_limit_usd REAL NOT NULL DEFAULT 2.5,
  push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ai_config JSONB NOT NULL,
  encrypted_api_keys JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS encrypted_api_keys JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS preferred_language TEXT NOT NULL DEFAULT 'all';

CREATE TABLE IF NOT EXISTS interests (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  priority INTEGER NOT NULL DEFAULT 5,
  sort_order INTEGER NOT NULL DEFAULT 0,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS interests_user_slug_idx ON interests(user_id, slug);

CREATE TABLE IF NOT EXISTS sources (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  feed_url TEXT NOT NULL UNIQUE,
  category_slug TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'journalism',
  credibility_score INTEGER NOT NULL DEFAULT 85,
  language TEXT NOT NULL DEFAULT 'de',
  respect_robots BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_fetched_at TIMESTAMPTZ,
  last_error TEXT,
  error_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS sources_category_idx ON sources(category_slug);
ALTER TABLE sources ADD COLUMN IF NOT EXISTS etag TEXT;
ALTER TABLE sources ADD COLUMN IF NOT EXISTS last_modified TEXT;

CREATE TABLE IF NOT EXISTS raw_articles (
  id SERIAL PRIMARY KEY,
  source_id INTEGER REFERENCES sources(id) ON DELETE SET NULL,
  canonical_url TEXT NOT NULL UNIQUE,
  url_hash TEXT NOT NULL,
  title TEXT NOT NULL,
  author TEXT,
  published_at TIMESTAMPTZ,
  summary_snippet TEXT NOT NULL DEFAULT '',
  extracted_content TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  language TEXT NOT NULL DEFAULT 'de',
  content_hash TEXT,
  extraction_method TEXT NOT NULL DEFAULT 'rss',
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS raw_articles_published_idx ON raw_articles(published_at);
CREATE INDEX IF NOT EXISTS raw_articles_source_idx ON raw_articles(source_id);

CREATE TABLE IF NOT EXISTS story_clusters (
  id SERIAL PRIMARY KEY,
  cluster_key TEXT NOT NULL UNIQUE,
  topic_label TEXT NOT NULL,
  category_slug TEXT NOT NULL,
  importance_score REAL NOT NULL DEFAULT 0,
  raw_article_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS briefings (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  briefing_date TEXT NOT NULL,
  edition TEXT NOT NULL,
  title TEXT NOT NULL,
  intro_summary TEXT NOT NULL,
  total_reading_minutes INTEGER NOT NULL DEFAULT 5,
  status TEXT NOT NULL DEFAULT 'published',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS briefings_user_date_edition_idx ON briefings(user_id, briefing_date, edition);

CREATE TABLE IF NOT EXISTS generated_articles (
  id SERIAL PRIMARY KEY,
  briefing_id INTEGER REFERENCES briefings(id) ON DELETE CASCADE,
  cluster_id INTEGER REFERENCES story_clusters(id) ON DELETE SET NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  headline TEXT NOT NULL,
  category_slug TEXT NOT NULL,
  category_name TEXT NOT NULL,
  summary TEXT NOT NULL,
  background TEXT NOT NULL,
  why_it_matters TEXT NOT NULL,
  confirmed_facts JSONB NOT NULL DEFAULT '[]'::jsonb,
  remaining_uncertainties JSONB NOT NULL DEFAULT '[]'::jsonb,
  related_developments JSONB NOT NULL DEFAULT '[]'::jsonb,
  image_url TEXT,
  reading_time_minutes INTEGER NOT NULL DEFAULT 2,
  is_update BOOLEAN NOT NULL DEFAULT FALSE,
  previous_article_id INTEGER,
  significance_score REAL NOT NULL DEFAULT 50,
  revision_count INTEGER NOT NULL DEFAULT 1,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS generated_articles_briefing_idx ON generated_articles(briefing_id);
CREATE INDEX IF NOT EXISTS generated_articles_category_idx ON generated_articles(category_slug);
CREATE INDEX IF NOT EXISTS generated_articles_published_idx ON generated_articles(published_at);

CREATE TABLE IF NOT EXISTS article_revisions (
  id SERIAL PRIMARY KEY,
  article_id INTEGER NOT NULL REFERENCES generated_articles(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  change_note TEXT NOT NULL,
  snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS article_revisions_article_idx ON article_revisions(article_id);

CREATE TABLE IF NOT EXISTS source_citations (
  id SERIAL PRIMARY KEY,
  article_id INTEGER NOT NULL REFERENCES generated_articles(id) ON DELETE CASCADE,
  raw_article_id INTEGER REFERENCES raw_articles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  publisher TEXT NOT NULL,
  credibility_label TEXT NOT NULL DEFAULT 'Verifiziert',
  evidence_snippet TEXT NOT NULL DEFAULT '',
  published_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS source_citations_article_idx ON source_citations(article_id);

CREATE TABLE IF NOT EXISTS monitoring_topics (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  instructions TEXT NOT NULL,
  check_frequency_minutes INTEGER NOT NULL DEFAULT 360,
  preferred_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  keywords JSONB NOT NULL DEFAULT '[]'::jsonb,
  relevance_threshold REAL NOT NULL DEFAULT 0.65,
  notify_on_change BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'active',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  previous_summary TEXT NOT NULL DEFAULT '',
  last_checked_at TIMESTAMPTZ,
  last_changed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS monitoring_topics_user_slug_idx ON monitoring_topics(user_id, slug);

CREATE TABLE IF NOT EXISTS monitoring_events (
  id SERIAL PRIMARY KEY,
  topic_id INTEGER NOT NULL REFERENCES monitoring_topics(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  impact_balanced TEXT NOT NULL DEFAULT '',
  change_type TEXT NOT NULL DEFAULT 'update',
  source_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  significance_score REAL NOT NULL DEFAULT 0.75,
  notified BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS monitoring_events_topic_idx ON monitoring_events(topic_id);

CREATE TABLE IF NOT EXISTS bookmarks (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id INTEGER NOT NULL REFERENCES generated_articles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS bookmarks_user_article_idx ON bookmarks(user_id, article_id);

CREATE TABLE IF NOT EXISTS reading_history (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id INTEGER NOT NULL REFERENCES generated_articles(id) ON DELETE CASCADE,
  read_progress INTEGER NOT NULL DEFAULT 100,
  completed_at TIMESTAMPTZ,
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS reading_history_user_article_idx ON reading_history(user_id, article_id);

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link_url TEXT NOT NULL DEFAULT '/',
  type TEXT NOT NULL DEFAULT 'briefing',
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications(user_id);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions(user_id);

CREATE TABLE IF NOT EXISTS scheduled_jobs (
  id SERIAL PRIMARY KEY,
  job_type TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  locked_at TIMESTAMPTZ,
  locked_by TEXT,
  next_run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS scheduled_jobs_status_next_idx ON scheduled_jobs(status, next_run_at);

CREATE TABLE IF NOT EXISTS research_runs (
  id SERIAL PRIMARY KEY,
  run_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running',
  articles_discovered INTEGER NOT NULL DEFAULT 0,
  articles_deduplicated INTEGER NOT NULL DEFAULT 0,
  clusters_formed INTEGER NOT NULL DEFAULT 0,
  articles_published INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS ai_usage_logs (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  task TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd REAL NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  success BOOLEAN NOT NULL DEFAULT TRUE,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ai_usage_logs_created_idx ON ai_usage_logs(created_at);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  reset_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE bookmarks ALTER COLUMN article_id DROP NOT NULL;
ALTER TABLE bookmarks ADD COLUMN IF NOT EXISTS raw_article_id INTEGER REFERENCES raw_articles(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS bookmarks_user_raw_article_idx ON bookmarks(user_id, raw_article_id);
CREATE INDEX IF NOT EXISTS raw_articles_content_hash_idx ON raw_articles(content_hash);
CREATE INDEX IF NOT EXISTS rate_limits_reset_idx ON rate_limits(reset_at);
CREATE INDEX IF NOT EXISTS raw_articles_fetched_idx ON raw_articles(fetched_at);
CREATE INDEX IF NOT EXISTS generated_articles_user_published_idx ON generated_articles(user_id, published_at);
CREATE INDEX IF NOT EXISTS ai_usage_logs_user_created_idx ON ai_usage_logs(user_id, created_at);
CREATE INDEX IF NOT EXISTS monitoring_events_topic_detected_idx ON monitoring_events(topic_id, detected_at);
CREATE INDEX IF NOT EXISTS scheduled_jobs_status_completed_idx ON scheduled_jobs(status, completed_at);
CREATE INDEX IF NOT EXISTS users_last_seen_idx ON users(last_seen_at);
CREATE INDEX IF NOT EXISTS research_runs_started_idx ON research_runs(started_at);
CREATE UNIQUE INDEX IF NOT EXISTS users_single_owner_idx ON users((role)) WHERE role = 'owner';
`;

export async function ensureDatabaseSchema(): Promise<void> {
  if (globalForDb.__briefSchemaReady && globalForDb.__briefDb) {
    return;
  }
  if (globalForDb.__briefInitPromise) {
    return globalForDb.__briefInitPromise;
  }
  const init = (async () => {
    const databaseUrl = await resolveDatabaseUrl();
    if (!databaseUrl || databaseUrl.startsWith("pglite://")) {
      if (isCloudflareWorkers()) {
        throw new Error(
          "DATABASE_URL Secret fehlt im Cloudflare Worker.",
        );
      }
      if (!globalForDb.__briefDb) {
        globalForDb.__briefDb = await createLocalPgliteDb();
      }
      if (globalForDb.__briefPglite) {
        await globalForDb.__briefPglite.exec(BOOTSTRAP_SQL);
      }
      globalForDb.__briefSchemaReady = true;
      return;
    }

    const instance = await createRemoteDb(databaseUrl);
    globalForDb.__briefDb = instance;

    // Fast path: skip the DDL bootstrap only when the newest schema additions exist.
    // A missing column or table makes this probe fail and triggers the idempotent bootstrap.
    try {
      await instance.execute(
        "SELECT (SELECT last_seen_at FROM users LIMIT 1) AS a, (SELECT etag FROM sources LIMIT 1) AS b, (SELECT 1 FROM rate_limits LIMIT 1) AS c, (SELECT raw_article_id FROM bookmarks LIMIT 1) AS d",
      );
      globalForDb.__briefSchemaReady = true;
      return;
    } catch {
      // Schema needs initialization or migration
    }

    if (isCloudflareWorkers() || databaseUrl.includes("neon.tech")) {
      const url = new URL(databaseUrl);
      url.searchParams.delete("channel_binding");
      if (!url.searchParams.has("sslmode")) {
        url.searchParams.set("sslmode", "require");
      }
      const sqlClient = neon(url.toString());
      const statements = BOOTSTRAP_SQL.split(";")
        .map((s) => s.trim())
        .filter(Boolean);
      // Batch DDL statements in chunks of 10 via Neon HTTP transaction so a fresh
      // bootstrap uses ~5 subrequests instead of ~55 (staying under Workers' 50 cap).
      for (let i = 0; i < statements.length; i += 10) {
        const chunk = statements.slice(i, i + 10);
        await sqlClient.transaction(chunk.map((stmt) => sqlClient.query(stmt)));
      }
    } else {
      const client = (
        instance as unknown as {
          $client?: { unsafe: (sql: string) => Promise<unknown> };
        }
      ).$client;
      if (client) {
        await client.unsafe(BOOTSTRAP_SQL);
      }
    }
    globalForDb.__briefSchemaReady = true;
  })();
  globalForDb.__briefInitPromise = init.catch((err) => {
    globalForDb.__briefInitPromise = undefined;
    throw err;
  });
  return init;
}
