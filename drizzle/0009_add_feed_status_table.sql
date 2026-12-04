CREATE TABLE `feed_status` (
	`url` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`last_success_at` integer,
	`last_error` text,
	`last_error_at` integer,
	`last_count` integer DEFAULT 0 NOT NULL
);
