-- Supporters (SupportKori tips) for the supporter-name popup.
-- SupportKori sends a `support.created` webhook (Dashboard →
-- Integrations → Webhooks) the moment someone sends a tip; the
-- endpoint at /api/webhooks/supportkori verifies its HMAC-SHA256
-- signature and stores ONLY the supporter's name here — never the
-- amount, never the email. The front page reads the newest rows
-- through the public listRecentSupporters action and shows the name
-- in a small top toast ("<name> just supported The Bangladesh
-- Times"). Names are shown only for real, verified webhook
-- deliveries: test events (livemode false) are never stored, and
-- the unique delivery id means a retried delivery can never insert
-- the same supporter twice. No rows are seeded — with no real
-- supporters yet the toast stays hidden; fake names are never shown.
CREATE TABLE `supporters` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`delivery_id` text NOT NULL,
	`event` text NOT NULL DEFAULT 'support.created',
	`created_at` integer NOT NULL,
	CONSTRAINT `supporters_delivery_id_unique` UNIQUE(`delivery_id`)
);
--> statement-breakpoint
CREATE INDEX `supporters_created_at_idx` ON `supporters` (`created_at`);
