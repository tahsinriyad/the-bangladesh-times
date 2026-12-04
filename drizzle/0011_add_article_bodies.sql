CREATE TABLE `article_bodies` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`article_id` integer NOT NULL,
	`lang` text NOT NULL,
	`paragraphs` text DEFAULT '[]' NOT NULL,
	`status` text NOT NULL,
	`fetched_at` integer NOT NULL,
	FOREIGN KEY (`article_id`) REFERENCES `articles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `article_bodies_article_lang_unique` ON `article_bodies` (`article_id`,`lang`);
