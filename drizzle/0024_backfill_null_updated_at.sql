-- Backfill NULL updated_at rows (Batch C, bug C1): the Bangla tab
-- 500'd because toArticle() called updatedAt.toISOString() on a
-- NULL updated_at row (the 22nd-newest Bangla story), and any list
-- window containing it failed entirely. Migration 0021 added the
-- column and backfilled it, but the refresh upsert's CASE kept a
-- NULL there forever on unchanged rows, so NULLs survived in the
-- live table. The code now null-guards (actions.ts toArticle /
-- toOriginalPublic) and the upsert heals NULLs; this migration
-- heals the rows already stored. Safe to re-run: the
-- _portal_migrations ledger skips applied files.
UPDATE `articles` SET `updated_at` = COALESCE(`fetched_at`, `published_at`) WHERE `updated_at` IS NULL;
--> statement-breakpoint
UPDATE `original_articles` SET `updated_at` = COALESCE(`published_at`, `created_at`) WHERE `updated_at` IS NULL;
