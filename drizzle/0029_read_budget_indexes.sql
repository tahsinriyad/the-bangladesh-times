-- Phase 2 read-budget indexes (2026-12-08): the Dec 7 outage was
-- D1 rows-read quota exhaustion from full scans. These indexes let
-- the hot public reads (translation counts by lang, section/source/
-- topic lists, most-read windows, originals by status+date, comment
-- lists) resolve from an index instead of scanning the table.
-- IF NOT EXISTS + the migrate BLOCKED-deferral make this safe to
-- retry against a write-blocked backup database.
CREATE INDEX IF NOT EXISTS `article_translations_lang_article_idx` ON `article_translations` (`lang`, `article_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `article_bodies_lang_article_idx` ON `article_bodies` (`lang`, `article_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `articles_source_published_idx` ON `articles` (`source`, `published_at` DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `articles_topic_published_idx` ON `articles` (`topic`, `published_at` DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `articles_views_published_idx` ON `articles` (`views` DESC, `published_at` DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `original_articles_status_published_idx` ON `original_articles` (`status`, `published_at` DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `original_articles_status_section_published_idx` ON `original_articles` (`status`, `section`, `published_at` DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `story_comments_article_status_created_idx` ON `story_comments` (`article_id`, `status`, `created_at`);
