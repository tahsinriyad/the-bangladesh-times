CREATE TABLE `briefing_sends` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date_key` text NOT NULL,
	`recipients` integer NOT NULL,
	`sent_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `briefing_sends_date_key_unique` ON `briefing_sends` (`date_key`);
