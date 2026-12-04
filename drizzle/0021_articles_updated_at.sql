-- Real updated_at for wire stories (5 Dec 2026): the articles table
-- had no updated column, so NewsArticle JSON-LD was copying
-- dateModified from datePublished. The new column is backfilled
-- from fetched_at (when our copy was last stored — a real value,
-- distinct from the publisher's published date), and the refresh
-- upsert bumps it only when the stored title, description, author,
-- image or topic actually changes. Safe to re-run: the
-- _portal_migrations ledger skips applied files.
ALTER TABLE `articles` ADD COLUMN `updated_at` integer;
--> statement-breakpoint
UPDATE `articles` SET `updated_at` = `fetched_at` WHERE `updated_at` IS NULL;
