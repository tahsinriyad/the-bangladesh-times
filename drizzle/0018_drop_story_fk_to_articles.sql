-- C6 follow-up: let guest comments and reactions be left on original
-- articles too. story_comments.article_id and
-- story_reactions.article_id carried FOREIGN KEYs to articles(id),
-- but an original article's public id is offset by 1,000,000,000 and
-- never exists in the RSS articles table, so every insert for an
-- original failed. The FKs are dropped by rebuilding both tables
-- without them (same columns, same data, same indexes). The
-- application-level existence checks (storyExists in actions.ts) still
-- reject comments/reactions on stories that do not exist at all.
CREATE TABLE `story_comments_new` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`article_id` integer NOT NULL,
	`parent_id` integer,
	`author_name` text NOT NULL,
	`author_email` text,
	`body` text NOT NULL,
	`client_id` text NOT NULL,
	`status` text NOT NULL DEFAULT 'visible',
	`created_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `story_comments_new` (`id`, `article_id`, `parent_id`, `author_name`, `author_email`, `body`, `client_id`, `status`, `created_at`)
SELECT `id`, `article_id`, `parent_id`, `author_name`, `author_email`, `body`, `client_id`, `status`, `created_at` FROM `story_comments`;
--> statement-breakpoint
DROP TABLE `story_comments`;
--> statement-breakpoint
ALTER TABLE `story_comments_new` RENAME TO `story_comments`;
--> statement-breakpoint
CREATE INDEX `story_comments_article_created_idx` ON `story_comments` (`article_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE `story_reactions_new` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`article_id` integer NOT NULL,
	`client_id` text NOT NULL,
	`reaction` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `story_reactions_new` (`id`, `article_id`, `client_id`, `reaction`, `created_at`, `updated_at`)
SELECT `id`, `article_id`, `client_id`, `reaction`, `created_at`, `updated_at` FROM `story_reactions`;
--> statement-breakpoint
DROP TABLE `story_reactions`;
--> statement-breakpoint
ALTER TABLE `story_reactions_new` RENAME TO `story_reactions`;
--> statement-breakpoint
CREATE UNIQUE INDEX `story_reactions_article_client_unique` ON `story_reactions` (`article_id`,`client_id`);
