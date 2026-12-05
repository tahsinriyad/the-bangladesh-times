-- Per-subscription push delivery records (server/src/admin-actions-ops.ts
-- adminSendPush): a retry skips subscriptions already marked sent, so
-- one notification is never delivered twice to the same browser.
-- Safe to re-run: the _portal_migrations ledger skips applied files.
CREATE TABLE IF NOT EXISTS `push_deliveries` (
  `id` integer PRIMARY KEY AUTOINCREMENT,
  `notification_id` integer NOT NULL REFERENCES `push_notifications`(`id`),
  `subscription_id` integer NOT NULL REFERENCES `push_subscriptions`(`id`),
  `status` text NOT NULL,
  `attempted_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `push_deliveries_notification_subscription_unique`
  ON `push_deliveries` (`notification_id`, `subscription_id`);
