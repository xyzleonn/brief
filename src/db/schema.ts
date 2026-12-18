import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  real,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

// ============================================================================
// 1. Users & Sessions
// ============================================================================

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").unique(),
  tokenHash: text("token_hash").unique(),
  name: text("name").notNull().default("Leser"),
  passwordHash: text("password_hash").notNull().default(""),
  role: text("role").notNull().default("member"), // 'owner' | 'member'
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("sessions_user_idx").on(table.userId),
    index("sessions_expires_idx").on(table.expiresAt),
  ],
);

// ============================================================================
// 2. User Preferences & Interests
// ============================================================================

export interface AiTaskRoute {
  provider: "gemini" | "openai" | "nvidia" | "openai-compatible" | "ollama";
  model: string;
  fallbackProvider?:
    | "gemini"
    | "openai"
    | "nvidia"
    | "openai-compatible"
    | "ollama"
    | "none";
  fallbackModel?: string;
}

export interface AiConfig {
  research: AiTaskRoute;
  classification: AiTaskRoute;
  summarization: AiTaskRoute;
  verification: AiTaskRoute;
  timeoutMs: number;
  maxRetries: number;
}

export const DEFAULT_AI_CONFIG: AiConfig = {
  research: {
    provider: "gemini",
    model: "gemini-2.5-flash",
    fallbackProvider: "openai",
    fallbackModel: "gpt-4.1-mini",
  },
  classification: {
    provider: "gemini",
    model: "gemini-2.5-flash-lite",
    fallbackProvider: "ollama",
    fallbackModel: "llama3.2",
  },
  summarization: {
    provider: "gemini",
    model: "gemini-2.5-pro",
    fallbackProvider: "openai",
    fallbackModel: "gpt-4.1",
  },
  verification: {
    provider: "openai",
    model: "gpt-4.1-mini",
    fallbackProvider: "gemini",
    fallbackModel: "gemini-2.5-flash",
  },
  timeoutMs: 30000,
  maxRetries: 2,
};

export interface EncryptedUserApiKeys {
  gemini?: string;
  openai?: string;
  nvidia?: string;
  openaiCompatibleKey?: string;
  openaiCompatibleBaseUrl?: string;
  ollamaBaseUrl?: string;
}

export const userPreferences = pgTable("user_preferences", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  theme: text("theme").notNull().default("system"), // 'light' | 'dark' | 'system'
  timezone: text("timezone").notNull().default("Europe/Berlin"),
  morningTime: text("morning_time").notNull().default("08:00"),
  eveningTime: text("evening_time").notNull().default("20:00"),
  preferredLanguage: text("preferred_language").notNull().default("all"), // 'de' | 'en' | 'all'
  researchDepth: text("research_depth").notNull().default("balanced"), // 'lean' | 'balanced' | 'deep'
  dailyTokenLimit: integer("daily_token_limit").notNull().default(250000),
  dailySpendLimitUsd: real("daily_spend_limit_usd").notNull().default(2.5),
  pushEnabled: boolean("push_enabled").notNull().default(false),
  aiConfig: jsonb("ai_config").$type<AiConfig>().notNull().default(DEFAULT_AI_CONFIG),
  encryptedApiKeys: jsonb("encrypted_api_keys")
    .$type<EncryptedUserApiKeys>()
    .notNull()
    .default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const interests = pgTable(
  "interests",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    priority: integer("priority").notNull().default(5), // 1..10
    sortOrder: integer("sort_order").notNull().default(0),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("interests_user_slug_idx").on(table.userId, table.slug),
  ],
);

// ============================================================================
// 3. Sources, Raw Articles & Story Clusters
// ============================================================================

export const sources = pgTable(
  "sources",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    url: text("url").notNull(),
    feedUrl: text("feed_url").notNull().unique(),
    categorySlug: text("category_slug").notNull(),
    sourceType: text("source_type").notNull().default("journalism"), // 'official' | 'journalism' | 'tech' | 'community'
    credibilityScore: integer("credibility_score").notNull().default(85), // 1..100
    language: text("language").notNull().default("de"),
    respectRobots: boolean("respect_robots").notNull().default(true),
    active: boolean("active").notNull().default(true),
    lastFetchedAt: timestamp("last_fetched_at", { withTimezone: true }),
    lastError: text("last_error"),
    errorCount: integer("error_count").notNull().default(0),
    etag: text("etag"),
    lastModified: text("last_modified"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("sources_category_idx").on(table.categorySlug)],
);

export const rawArticles = pgTable(
  "raw_articles",
  {
    id: serial("id").primaryKey(),
    sourceId: integer("source_id").references(() => sources.id, {
      onDelete: "set null",
    }),
    canonicalUrl: text("canonical_url").notNull().unique(),
    urlHash: text("url_hash").notNull(),
    title: text("title").notNull(),
    author: text("author"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    summarySnippet: text("summary_snippet").notNull().default(""),
    extractedContent: text("extracted_content").notNull().default(""),
    imageUrl: text("image_url"),
    language: text("language").notNull().default("de"),
    contentHash: text("content_hash"),
    extractionMethod: text("extraction_method").notNull().default("rss"), // 'rss' | 'firecrawl' | 'fetch'
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("raw_articles_published_idx").on(table.publishedAt),
    index("raw_articles_source_idx").on(table.sourceId),
  ],
);

export const storyClusters = pgTable("story_clusters", {
  id: serial("id").primaryKey(),
  clusterKey: text("cluster_key").notNull().unique(),
  topicLabel: text("topic_label").notNull(),
  categorySlug: text("category_slug").notNull(),
  importanceScore: real("importance_score").notNull().default(0),
  rawArticleIds: jsonb("raw_article_ids").$type<number[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ============================================================================
// 4. Briefings, Generated Articles, Revisions & Citations
// ============================================================================

export const briefings = pgTable(
  "briefings",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    briefingDate: text("briefing_date").notNull(), // YYYY-MM-DD in Europe/Berlin
    edition: text("edition").notNull(), // 'morning' | 'evening'
    title: text("title").notNull(),
    introSummary: text("intro_summary").notNull(),
    totalReadingMinutes: integer("total_reading_minutes").notNull().default(5),
    status: text("status").notNull().default("published"), // 'draft' | 'published' | 'failed'
    isDemo: boolean("is_demo").notNull().default(false),
    publishedAt: timestamp("published_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("briefings_user_date_edition_idx").on(
      table.userId,
      table.briefingDate,
      table.edition,
    ),
  ],
);

export interface RelatedDevelopment {
  title: string;
  date: string;
  articleSlug?: string;
  note: string;
}

export const generatedArticles = pgTable(
  "generated_articles",
  {
    id: serial("id").primaryKey(),
    briefingId: integer("briefing_id").references(() => briefings.id, {
      onDelete: "cascade",
    }),
    clusterId: integer("cluster_id").references(() => storyClusters.id, {
      onDelete: "set null",
    }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    slug: text("slug").notNull().unique(),
    headline: text("headline").notNull(),
    categorySlug: text("category_slug").notNull(),
    categoryName: text("category_name").notNull(),
    summary: text("summary").notNull(),
    background: text("background").notNull(),
    whyItMatters: text("why_it_matters").notNull(),
    confirmedFacts: jsonb("confirmed_facts").$type<string[]>().notNull().default([]),
    remainingUncertainties: jsonb("remaining_uncertainties")
      .$type<string[]>()
      .notNull()
      .default([]),
    relatedDevelopments: jsonb("related_developments")
      .$type<RelatedDevelopment[]>()
      .notNull()
      .default([]),
    imageUrl: text("image_url"),
    readingTimeMinutes: integer("reading_time_minutes").notNull().default(2),
    isUpdate: boolean("is_update").notNull().default(false),
    previousArticleId: integer("previous_article_id"),
    significanceScore: real("significance_score").notNull().default(50),
    revisionCount: integer("revision_count").notNull().default(1),
    isDemo: boolean("is_demo").notNull().default(false),
    publishedAt: timestamp("published_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("generated_articles_briefing_idx").on(table.briefingId),
    index("generated_articles_category_idx").on(table.categorySlug),
    index("generated_articles_published_idx").on(table.publishedAt),
  ],
);

export const articleRevisions = pgTable(
  "article_revisions",
  {
    id: serial("id").primaryKey(),
    articleId: integer("article_id")
      .notNull()
      .references(() => generatedArticles.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    changeNote: text("change_note").notNull(),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("article_revisions_article_idx").on(table.articleId)],
);

export const sourceCitations = pgTable(
  "source_citations",
  {
    id: serial("id").primaryKey(),
    articleId: integer("article_id")
      .notNull()
      .references(() => generatedArticles.id, { onDelete: "cascade" }),
    rawArticleId: integer("raw_article_id").references(() => rawArticles.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    url: text("url").notNull(),
    publisher: text("publisher").notNull(),
    credibilityLabel: text("credibility_label").notNull().default("Verifiziert"),
    evidenceSnippet: text("evidence_snippet").notNull().default(""),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (table) => [index("source_citations_article_idx").on(table.articleId)],
);

// ============================================================================
// 5. Topic Monitoring
// ============================================================================

export const monitoringTopics = pgTable(
  "monitoring_topics",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    instructions: text("instructions").notNull(),
    checkFrequencyMinutes: integer("check_frequency_minutes")
      .notNull()
      .default(360),
    preferredSources: jsonb("preferred_sources")
      .$type<string[]>()
      .notNull()
      .default([]),
    keywords: jsonb("keywords").$type<string[]>().notNull().default([]),
    relevanceThreshold: real("relevance_threshold").notNull().default(0.65),
    notifyOnChange: boolean("notify_on_change").notNull().default(true),
    status: text("status").notNull().default("active"), // 'active' | 'paused' | 'archived'
    isDefault: boolean("is_default").notNull().default(false),
    previousSummary: text("previous_summary").notNull().default(""),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    lastChangedAt: timestamp("last_changed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("monitoring_topics_user_slug_idx").on(table.userId, table.slug),
  ],
);

export interface MonitoringSourceLink {
  title: string;
  url: string;
  publisher: string;
}

export const monitoringEvents = pgTable(
  "monitoring_events",
  {
    id: serial("id").primaryKey(),
    topicId: integer("topic_id")
      .notNull()
      .references(() => monitoringTopics.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    impactBalanced: text("impact_balanced").notNull().default(""),
    changeType: text("change_type").notNull().default("update"), // 'new' | 'update' | 'legislative' | 'judicial' | 'statement'
    sourceLinks: jsonb("source_links")
      .$type<MonitoringSourceLink[]>()
      .notNull()
      .default([]),
    significanceScore: real("significance_score").notNull().default(0.75),
    notified: boolean("notified").notNull().default(false),
    isDemo: boolean("is_demo").notNull().default(false),
    detectedAt: timestamp("detected_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("monitoring_events_topic_idx").on(table.topicId),
    index("monitoring_events_topic_detected_idx").on(
      table.topicId,
      table.detectedAt,
    ),
  ],
);

// ============================================================================
// 6. Bookmarks, Reading History, Notifications & Web Push
// ============================================================================

export const bookmarks = pgTable(
  "bookmarks",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    articleId: integer("article_id").references(() => generatedArticles.id, {
      onDelete: "cascade",
    }),
    rawArticleId: integer("raw_article_id").references(() => rawArticles.id, {
      onDelete: "cascade",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("bookmarks_user_article_idx").on(table.userId, table.articleId),
    uniqueIndex("bookmarks_user_raw_article_idx").on(
      table.userId,
      table.rawArticleId,
    ),
  ],
);

export const readingHistory = pgTable(
  "reading_history",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    articleId: integer("article_id")
      .notNull()
      .references(() => generatedArticles.id, { onDelete: "cascade" }),
    readProgress: integer("read_progress").notNull().default(100), // 0..100
    completedAt: timestamp("completed_at", { withTimezone: true }),
    lastReadAt: timestamp("last_read_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("reading_history_user_article_idx").on(
      table.userId,
      table.articleId,
    ),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    linkUrl: text("link_url").notNull().default("/"),
    type: text("type").notNull().default("briefing"), // 'briefing' | 'monitoring' | 'system'
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("notifications_user_idx").on(table.userId)],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("push_subscriptions_user_idx").on(table.userId)],
);

// ============================================================================
// 7. Scheduler, Research Runs & AI Usage Logs
// ============================================================================

export const scheduledJobs = pgTable(
  "scheduled_jobs",
  {
    id: serial("id").primaryKey(),
    jobType: text("job_type").notNull(), // 'rss_ingest' | 'morning_briefing' | 'evening_briefing' | 'monitoring_check'
    idempotencyKey: text("idempotency_key").notNull().unique(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("pending"), // 'pending' | 'running' | 'completed' | 'failed'
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    lockedBy: text("locked_by"),
    nextRunAt: timestamp("next_run_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastError: text("last_error"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("scheduled_jobs_status_next_idx").on(table.status, table.nextRunAt),
    index("scheduled_jobs_status_completed_idx").on(
      table.status,
      table.completedAt,
    ),
  ],
);

export const researchRuns = pgTable(
  "research_runs",
  {
    id: serial("id").primaryKey(),
    runType: text("run_type").notNull(), // 'morning_briefing' | 'evening_briefing' | 'rss_ingest' | 'monitoring_check' | 'manual'
    status: text("status").notNull().default("running"), // 'running' | 'completed' | 'failed'
    articlesDiscovered: integer("articles_discovered").notNull().default(0),
    articlesDeduplicated: integer("articles_deduplicated").notNull().default(0),
    clustersFormed: integer("clusters_formed").notNull().default(0),
    articlesPublished: integer("articles_published").notNull().default(0),
    errorMessage: text("error_message"),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [index("research_runs_started_idx").on(table.startedAt)],
);

export const aiUsageLogs = pgTable(
  "ai_usage_logs",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    task: text("task").notNull(), // 'research' | 'classification' | 'summarization' | 'verification'
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    totalTokens: integer("total_tokens").notNull().default(0),
    estimatedCostUsd: real("estimated_cost_usd").notNull().default(0),
    latencyMs: integer("latency_ms").notNull().default(0),
    success: boolean("success").notNull().default(true),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("ai_usage_logs_created_idx").on(table.createdAt),
    index("ai_usage_logs_user_created_idx").on(table.userId, table.createdAt),
  ],
);

// ============================================================================
// Rate limits (shared across Worker isolates and restarts)
// ============================================================================
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(0),
    resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("rate_limits_reset_idx").on(table.resetAt)],
);
