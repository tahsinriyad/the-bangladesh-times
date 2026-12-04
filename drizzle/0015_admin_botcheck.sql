-- Bot/robot check for the admin login + first setup
-- (server/src/admin-botcheck.ts). Only SHA-256 hashes are stored:
-- the challenge token and the answer are never stored or returned.
-- A row is deleted the first time it is verified (single-use) and
-- expires after 10 minutes. Safe to re-run: the _portal_migrations
-- ledger skips applied files, and the server also creates this table
-- on first use if a migration was ever missed.
CREATE TABLE `admin_bot_challenges` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`token_hash` text NOT NULL,
	`answer_hash` text NOT NULL,
	`ip` text,
	`used` integer NOT NULL DEFAULT 0,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	CONSTRAINT `admin_bot_challenges_token_hash_unique` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE INDEX `admin_bot_challenges_token_hash_idx` ON `admin_bot_challenges` (`token_hash`);
