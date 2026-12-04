-- Push-subscription storage (server/src/webpush.ts).
-- One row per browser that allowed notifications: the push-service
-- endpoint plus the p256dh/auth keys needed to encrypt a message for
-- it (RFC 8291). Without this table the admin Push send had no
-- endpoints to deliver to, even with the VAPID keys set — that is why
-- sends were honestly reported as not_configured. Safe to re-run: the
-- _portal_migrations ledger skips applied files, and the table starts
-- empty (no existing row is touched).
CREATE TABLE `push_subscriptions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`user_agent` text,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	CONSTRAINT `push_subscriptions_endpoint_unique` UNIQUE(`endpoint`)
);
--> statement-breakpoint
CREATE INDEX `push_subscriptions_endpoint_idx` ON `push_subscriptions` (`endpoint`);
