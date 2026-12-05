-- Per-reader Saved + Recently Read (Batch C, bug C4): bookmarks
-- and read_history were global — every reader saw everyone
-- else's saved stories and reading history, the saved flag in
-- lists was true when ANY reader had saved the story, and "Clear
-- history" wiped every reader's history. Both tables gain a
-- client_id (the reader's browser id, localStorage
-- `tbt-client-id`, the same id reactions and comments already
-- use), and the uniqueness moves from article_id alone to
-- (client_id, article_id) so the same story can sit in many
-- readers' lists. Pre-existing rows are stamped with the
-- `legacy-global` sentinel and are never served to any reader —
-- they belonged to no one in particular. Safe to re-run: the
-- _portal_migrations ledger skips applied files.
ALTER TABLE `bookmarks` ADD COLUMN `client_id` text NOT NULL DEFAULT 'legacy-global';
--> statement-breakpoint
CREATE UNIQUE INDEX `bookmarks_client_article_unique` ON `bookmarks` (`client_id`, `article_id`);
--> statement-breakpoint
DROP INDEX `bookmarks_article`;
--> statement-breakpoint
ALTER TABLE `read_history` ADD COLUMN `client_id` text NOT NULL DEFAULT 'legacy-global';
--> statement-breakpoint
CREATE UNIQUE INDEX `read_history_client_article_unique` ON `read_history` (`client_id`, `article_id`);
--> statement-breakpoint
DROP INDEX `read_history_article_id_unique`;
