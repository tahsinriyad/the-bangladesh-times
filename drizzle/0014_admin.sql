-- Admin panel tables (ADMIN-PLAN.md). New tables only, plus two
-- additive columns on existing tables. No existing row is touched:
-- every new column carries a DEFAULT, and every new table starts
-- empty. Re-running is prevented by the _portal_migrations ledger;
-- the statements below are plain SQLite, one per breakpoint, exactly
-- like the earlier migrations.
CREATE TABLE `admin_users` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`email` text NOT NULL,
	`username` text NOT NULL,
	`name` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text NOT NULL DEFAULT 'reporter',
	`permissions` text,
	`totp_secret` text,
	`totp_enabled` integer NOT NULL DEFAULT 0,
	`recovery_codes` text,
	`suspended` integer NOT NULL DEFAULT 0,
	`last_login_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `admin_users_email_unique` UNIQUE(`email`),
	CONSTRAINT `admin_users_username_unique` UNIQUE(`username`)
);
--> statement-breakpoint
CREATE INDEX `admin_users_role_idx` ON `admin_users` (`role`);
--> statement-breakpoint
CREATE TABLE `admin_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`token_hash` text NOT NULL,
	`user_agent` text,
	`ip` text,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `admin_sessions_token_hash_unique` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE INDEX `admin_sessions_user_idx` ON `admin_sessions` (`user_id`);
--> statement-breakpoint
CREATE TABLE `admin_login_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer,
	`email` text NOT NULL,
	`success` integer NOT NULL DEFAULT 0,
	`reason` text,
	`ip` text,
	`user_agent` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `admin_login_history_user_idx` ON `admin_login_history` (`user_id`);
--> statement-breakpoint
CREATE TABLE `admin_audit_logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer,
	`action` text NOT NULL,
	`entity` text,
	`entity_id` text,
	`details` text,
	`ip` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `admin_audit_logs_user_idx` ON `admin_audit_logs` (`user_id`);
--> statement-breakpoint
CREATE INDEX `admin_audit_logs_action_idx` ON `admin_audit_logs` (`action`);
--> statement-breakpoint
CREATE TABLE `original_articles` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`slug` text NOT NULL,
	`summary` text NOT NULL DEFAULT '',
	`body` text NOT NULL DEFAULT '',
	`section` text NOT NULL,
	`language` text NOT NULL DEFAULT 'en',
	`status` text NOT NULL DEFAULT 'draft',
	`author_id` integer,
	`author_name` text,
	`image_url` text,
	`seo_title` text,
	`seo_description` text,
	`linked_id` integer,
	`featured` integer NOT NULL DEFAULT 0,
	`breaking` integer NOT NULL DEFAULT 0,
	`scheduled_at` integer,
	`published_at` integer,
	`views` integer NOT NULL DEFAULT 0,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`author_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `original_articles_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE INDEX `original_articles_status_idx` ON `original_articles` (`status`);
--> statement-breakpoint
CREATE INDEX `original_articles_section_idx` ON `original_articles` (`section`);
--> statement-breakpoint
CREATE INDEX `original_articles_language_idx` ON `original_articles` (`language`);
--> statement-breakpoint
CREATE TABLE `article_revisions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`article_id` integer NOT NULL,
	`title` text NOT NULL,
	`summary` text NOT NULL DEFAULT '',
	`body` text NOT NULL DEFAULT '',
	`note` text,
	`changed_by` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`article_id`) REFERENCES `original_articles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`changed_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `article_revisions_article_idx` ON `article_revisions` (`article_id`);
--> statement-breakpoint
CREATE TABLE `article_overrides` (
	`article_id` integer PRIMARY KEY NOT NULL,
	`hidden` integer NOT NULL DEFAULT 0,
	`featured` integer NOT NULL DEFAULT 0,
	`breaking` integer NOT NULL DEFAULT 0,
	`archived` integer NOT NULL DEFAULT 0,
	`updated_by` integer,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`updated_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`description` text,
	`name_bn` text,
	`parent_id` integer,
	`sort_order` integer NOT NULL DEFAULT 0,
	`created_at` integer NOT NULL,
	CONSTRAINT `categories_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE INDEX `categories_parent_idx` ON `categories` (`parent_id`);
--> statement-breakpoint
CREATE TABLE `tags` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `tags_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `original_article_tags` (
	`article_id` integer NOT NULL,
	`tag_id` integer NOT NULL,
	FOREIGN KEY (`article_id`) REFERENCES `original_articles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT `original_article_tags_unique` UNIQUE(`article_id`, `tag_id`)
);
--> statement-breakpoint
CREATE TABLE `site_pages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL DEFAULT '',
	`status` text NOT NULL DEFAULT 'draft',
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `site_pages_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `menus` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`location` text NOT NULL DEFAULT 'header',
	`items` text NOT NULL DEFAULT '[]',
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `menus_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
CREATE TABLE `media_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`filename` text NOT NULL,
	`url` text NOT NULL,
	`mime_type` text,
	`size` integer,
	`alt_text` text,
	`folder` text,
	`uploaded_by` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`uploaded_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `media_items_created_idx` ON `media_items` (`created_at`);
--> statement-breakpoint
CREATE TABLE `ads` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`slot` text NOT NULL,
	`code` text NOT NULL DEFAULT '',
	`active` integer NOT NULL DEFAULT 1,
	`impressions` integer NOT NULL DEFAULT 0,
	`clicks` integer NOT NULL DEFAULT 0,
	`image_url` text,
	`target_url` text,
	`starts_at` integer,
	`ends_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `push_notifications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL DEFAULT '',
	`url` text,
	`status` text NOT NULL DEFAULT 'draft',
	`recipients` integer NOT NULL DEFAULT 0,
	`sent_at` integer,
	`created_by` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `push_notifications_status_idx` ON `push_notifications` (`status`);
--> statement-breakpoint
CREATE TABLE `admin_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL DEFAULT '',
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `story_assignments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`article_id` integer NOT NULL,
	`assignee_id` integer NOT NULL,
	`assigned_by` integer,
	`status` text NOT NULL DEFAULT 'assigned',
	`note` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`assignee_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assigned_by`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `story_assignments_article_idx` ON `story_assignments` (`article_id`);
--> statement-breakpoint
CREATE INDEX `story_assignments_assignee_idx` ON `story_assignments` (`assignee_id`);
--> statement-breakpoint
CREATE TABLE `story_notes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`article_id` integer NOT NULL,
	`author_id` integer,
	`body` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`author_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `story_notes_article_idx` ON `story_notes` (`article_id`);
--> statement-breakpoint
CREATE TABLE `password_resets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`code_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used` integer NOT NULL DEFAULT 0,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `admin_users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `password_resets_user_idx` ON `password_resets` (`user_id`);
--> statement-breakpoint
ALTER TABLE `story_comments` ADD COLUMN `status` text NOT NULL DEFAULT 'visible';
--> statement-breakpoint
ALTER TABLE `contact_messages` ADD COLUMN `status` text NOT NULL DEFAULT 'new';
--> statement-breakpoint
ALTER TABLE `contact_messages` ADD COLUMN `reply` text;
--> statement-breakpoint
ALTER TABLE `contact_messages` ADD COLUMN `replied_at` integer;
