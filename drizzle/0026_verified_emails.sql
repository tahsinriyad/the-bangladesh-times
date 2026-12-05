-- Verified commenter emails (Batch B2): the admin-approved list
-- behind the comment verified badge. Before this, getStoryEngagement
-- flagged a comment verified by comparing its stored email to one
-- hardcoded address (t.riyad.2k9@gmail.com) in server/src/actions.ts
-- — any address could never be approved or revoked without a code
-- change. Now the badge is a database check against this table, and
-- a Super Admin approves/removes addresses from the admin panel
-- (Verified emails page). The founder's address is seeded here so
-- his comments keep their badge from the first deploy; removing it
-- later revokes the badge at once. Safe to re-run: the
-- _portal_migrations ledger skips applied files, and the seed uses
-- INSERT OR IGNORE.
CREATE TABLE `verified_emails` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`label` text NOT NULL DEFAULT '',
	`approved_by` integer,
	`created_at` integer NOT NULL,
	CONSTRAINT `verified_emails_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
INSERT OR IGNORE INTO `verified_emails` (`email`, `label`, `created_at`) VALUES ('t.riyad.2k9@gmail.com', 'Tahsinullah Riyad — Founder & Editor', unixepoch() * 1000);
-- Also drops the stale feed_status row for Dawn's old direct feed
-- (dawn.com/feeds/home, 403 from Vercel): the Dawn feed now runs
-- through the Google News site-search URL, and the dead row would
-- otherwise sit in admin Health forever reading as a broken feed.
--> statement-breakpoint
DELETE FROM `feed_status` WHERE `url` = 'https://www.dawn.com/feeds/home';
