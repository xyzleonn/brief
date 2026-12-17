CREATE TABLE "ai_usage_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"task" text NOT NULL,
	"prompt_tokens" integer DEFAULT 0 NOT NULL,
	"completion_tokens" integer DEFAULT 0 NOT NULL,
	"total_tokens" integer DEFAULT 0 NOT NULL,
	"estimated_cost_usd" real DEFAULT 0 NOT NULL,
	"latency_ms" integer DEFAULT 0 NOT NULL,
	"success" boolean DEFAULT true NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "article_revisions" (
	"id" serial PRIMARY KEY NOT NULL,
	"article_id" integer NOT NULL,
	"version" integer NOT NULL,
	"change_note" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bookmarks" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"article_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "briefings" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"briefing_date" text NOT NULL,
	"edition" text NOT NULL,
	"title" text NOT NULL,
	"intro_summary" text NOT NULL,
	"total_reading_minutes" integer DEFAULT 5 NOT NULL,
	"status" text DEFAULT 'published' NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "generated_articles" (
	"id" serial PRIMARY KEY NOT NULL,
	"briefing_id" integer,
	"cluster_id" integer,
	"user_id" integer NOT NULL,
	"slug" text NOT NULL,
	"headline" text NOT NULL,
	"category_slug" text NOT NULL,
	"category_name" text NOT NULL,
	"summary" text NOT NULL,
	"background" text NOT NULL,
	"why_it_matters" text NOT NULL,
	"confirmed_facts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"remaining_uncertainties" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"related_developments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"image_url" text,
	"reading_time_minutes" integer DEFAULT 2 NOT NULL,
	"is_update" boolean DEFAULT false NOT NULL,
	"previous_article_id" integer,
	"significance_score" real DEFAULT 50 NOT NULL,
	"revision_count" integer DEFAULT 1 NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "generated_articles_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "interests" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"priority" integer DEFAULT 5 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monitoring_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"topic_id" integer NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"impact_balanced" text DEFAULT '' NOT NULL,
	"change_type" text DEFAULT 'update' NOT NULL,
	"source_links" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"significance_score" real DEFAULT 0.75 NOT NULL,
	"notified" boolean DEFAULT false NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monitoring_topics" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"instructions" text NOT NULL,
	"check_frequency_minutes" integer DEFAULT 360 NOT NULL,
	"preferred_sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"relevance_threshold" real DEFAULT 0.65 NOT NULL,
	"notify_on_change" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"previous_summary" text DEFAULT '' NOT NULL,
	"last_checked_at" timestamp with time zone,
	"last_changed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"link_url" text DEFAULT '/' NOT NULL,
	"type" text DEFAULT 'briefing' NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "raw_articles" (
	"id" serial PRIMARY KEY NOT NULL,
	"source_id" integer,
	"canonical_url" text NOT NULL,
	"url_hash" text NOT NULL,
	"title" text NOT NULL,
	"author" text,
	"published_at" timestamp with time zone,
	"summary_snippet" text DEFAULT '' NOT NULL,
	"extracted_content" text DEFAULT '' NOT NULL,
	"image_url" text,
	"language" text DEFAULT 'de' NOT NULL,
	"content_hash" text,
	"extraction_method" text DEFAULT 'rss' NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "raw_articles_canonical_url_unique" UNIQUE("canonical_url")
);
--> statement-breakpoint
CREATE TABLE "reading_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"article_id" integer NOT NULL,
	"read_progress" integer DEFAULT 100 NOT NULL,
	"completed_at" timestamp with time zone,
	"last_read_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "research_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_type" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"articles_discovered" integer DEFAULT 0 NOT NULL,
	"articles_deduplicated" integer DEFAULT 0 NOT NULL,
	"clusters_formed" integer DEFAULT 0 NOT NULL,
	"articles_published" integer DEFAULT 0 NOT NULL,
	"error_message" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "scheduled_jobs" (
	"id" serial PRIMARY KEY NOT NULL,
	"job_type" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 3 NOT NULL,
	"locked_at" timestamp with time zone,
	"locked_by" text,
	"next_run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scheduled_jobs_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "source_citations" (
	"id" serial PRIMARY KEY NOT NULL,
	"article_id" integer NOT NULL,
	"raw_article_id" integer,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"publisher" text NOT NULL,
	"credibility_label" text DEFAULT 'Verifiziert' NOT NULL,
	"evidence_snippet" text DEFAULT '' NOT NULL,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sources" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"feed_url" text NOT NULL,
	"category_slug" text NOT NULL,
	"source_type" text DEFAULT 'journalism' NOT NULL,
	"credibility_score" integer DEFAULT 85 NOT NULL,
	"language" text DEFAULT 'de' NOT NULL,
	"respect_robots" boolean DEFAULT true NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_fetched_at" timestamp with time zone,
	"last_error" text,
	"error_count" integer DEFAULT 0 NOT NULL,
	"etag" text,
	"last_modified" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sources_feed_url_unique" UNIQUE("feed_url")
);
--> statement-breakpoint
CREATE TABLE "story_clusters" (
	"id" serial PRIMARY KEY NOT NULL,
	"cluster_key" text NOT NULL,
	"topic_label" text NOT NULL,
	"category_slug" text NOT NULL,
	"importance_score" real DEFAULT 0 NOT NULL,
	"raw_article_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "story_clusters_cluster_key_unique" UNIQUE("cluster_key")
);
--> statement-breakpoint
CREATE TABLE "user_preferences" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"theme" text DEFAULT 'system' NOT NULL,
	"timezone" text DEFAULT 'Europe/Berlin' NOT NULL,
	"morning_time" text DEFAULT '08:00' NOT NULL,
	"evening_time" text DEFAULT '20:00' NOT NULL,
	"preferred_language" text DEFAULT 'all' NOT NULL,
	"research_depth" text DEFAULT 'balanced' NOT NULL,
	"daily_token_limit" integer DEFAULT 250000 NOT NULL,
	"daily_spend_limit_usd" real DEFAULT 2.5 NOT NULL,
	"push_enabled" boolean DEFAULT false NOT NULL,
	"ai_config" jsonb DEFAULT '{"research":{"provider":"gemini","model":"gemini-2.5-flash","fallbackProvider":"openai","fallbackModel":"gpt-4.1-mini"},"classification":{"provider":"gemini","model":"gemini-2.5-flash-lite","fallbackProvider":"ollama","fallbackModel":"llama3.2"},"summarization":{"provider":"gemini","model":"gemini-2.5-pro","fallbackProvider":"openai","fallbackModel":"gpt-4.1"},"verification":{"provider":"openai","model":"gpt-4.1-mini","fallbackProvider":"gemini","fallbackModel":"gemini-2.5-flash"},"timeoutMs":30000,"maxRetries":2}'::jsonb NOT NULL,
	"encrypted_api_keys" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_preferences_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" text,
	"token_hash" text,
	"name" text DEFAULT 'Leser' NOT NULL,
	"password_hash" text DEFAULT '' NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "ai_usage_logs" ADD CONSTRAINT "ai_usage_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "article_revisions" ADD CONSTRAINT "article_revisions_article_id_generated_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."generated_articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_article_id_generated_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."generated_articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "briefings" ADD CONSTRAINT "briefings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generated_articles" ADD CONSTRAINT "generated_articles_briefing_id_briefings_id_fk" FOREIGN KEY ("briefing_id") REFERENCES "public"."briefings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generated_articles" ADD CONSTRAINT "generated_articles_cluster_id_story_clusters_id_fk" FOREIGN KEY ("cluster_id") REFERENCES "public"."story_clusters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generated_articles" ADD CONSTRAINT "generated_articles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interests" ADD CONSTRAINT "interests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitoring_events" ADD CONSTRAINT "monitoring_events_topic_id_monitoring_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."monitoring_topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monitoring_topics" ADD CONSTRAINT "monitoring_topics_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "raw_articles" ADD CONSTRAINT "raw_articles_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_history" ADD CONSTRAINT "reading_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_history" ADD CONSTRAINT "reading_history_article_id_generated_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."generated_articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_citations" ADD CONSTRAINT "source_citations_article_id_generated_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."generated_articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_citations" ADD CONSTRAINT "source_citations_raw_article_id_raw_articles_id_fk" FOREIGN KEY ("raw_article_id") REFERENCES "public"."raw_articles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_logs_created_idx" ON "ai_usage_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "article_revisions_article_idx" ON "article_revisions" USING btree ("article_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bookmarks_user_article_idx" ON "bookmarks" USING btree ("user_id","article_id");--> statement-breakpoint
CREATE UNIQUE INDEX "briefings_user_date_edition_idx" ON "briefings" USING btree ("user_id","briefing_date","edition");--> statement-breakpoint
CREATE INDEX "generated_articles_briefing_idx" ON "generated_articles" USING btree ("briefing_id");--> statement-breakpoint
CREATE INDEX "generated_articles_category_idx" ON "generated_articles" USING btree ("category_slug");--> statement-breakpoint
CREATE INDEX "generated_articles_published_idx" ON "generated_articles" USING btree ("published_at");--> statement-breakpoint
CREATE UNIQUE INDEX "interests_user_slug_idx" ON "interests" USING btree ("user_id","slug");--> statement-breakpoint
CREATE INDEX "monitoring_events_topic_idx" ON "monitoring_events" USING btree ("topic_id");--> statement-breakpoint
CREATE UNIQUE INDEX "monitoring_topics_user_slug_idx" ON "monitoring_topics" USING btree ("user_id","slug");--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "push_subscriptions_user_idx" ON "push_subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "raw_articles_published_idx" ON "raw_articles" USING btree ("published_at");--> statement-breakpoint
CREATE INDEX "raw_articles_source_idx" ON "raw_articles" USING btree ("source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reading_history_user_article_idx" ON "reading_history" USING btree ("user_id","article_id");--> statement-breakpoint
CREATE INDEX "scheduled_jobs_status_next_idx" ON "scheduled_jobs" USING btree ("status","next_run_at");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "source_citations_article_idx" ON "source_citations" USING btree ("article_id");--> statement-breakpoint
CREATE INDEX "sources_category_idx" ON "sources" USING btree ("category_slug");