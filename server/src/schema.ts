// Drizzle schema for the News Portal.
//
// articles: cached wire stories fetched from publisher RSS feeds by the
// refreshFeed action, deduped by URL. bookmarks: stories the reader saved.
// read_history: stories the reader opened, newest read first (Recently Read).
// feed_state: single-row bookkeeping for the last successful refresh.
// newsletter_subscribers: reader emails collected by the newsletter signup.
// briefing_sends: one row per day The Morning Briefing email actually went
// out (date_key is the Asia/Dhaka calendar day, YYYY-MM-DD), so the daily
// send can never go twice in one day.
// feed_status: one row per RSS feed URL — when it last succeeded, how many
// items it carried, and its most recent error — so the cache's health and
// growth can be audited via the getFeedStatus action.
// article_translations: cached headline/summary translations per article
// and interface language, produced once by translateArticles and reused by
// every reader who picks that language.
// article_bodies: the full article text fetched from the publisher's own
// page by getArticleBody — one row per article and language (the story's
// own language first, translations of the body added on demand), holding
// the extracted paragraphs as a JSON array; status "failed" marks a page
// that could not be read, so the reader falls back to the wire summary.
// contact_messages: messages sent through the Contact page form, kept for
// the portal's team to read and answer.

import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

// C4 (Batch C): the client_id stamped on bookmarks / read_history
// rows stored before those tables were per-reader (migration
// 0025). No browser ever sends this value, so legacy rows are
// never served to anyone — they were global state that belonged
// to no reader in particular.
export const LEGACY_CLIENT_ID = "legacy-global";

export const articles = sqliteTable("articles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  url: text("url").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  source: text("source").notNull(),
  section: text("section").notNull(),
  language: text("language").notNull().default("en"),
  author: text("author"),
  imageUrl: text("image_url"),
  topic: text("topic"),
  views: integer("views").notNull().default(0),
  publishedAt: integer("published_at", { mode: "timestamp_ms" }).notNull(),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  // When our stored copy of the story was last changed (title,
  // description, author, image or topic corrected by the publisher
  // on a later refresh). This is the story's real dateModified for
  // NewsArticle JSON-LD — never copied from publishedAt. Backfilled
  // from fetched_at by migration 0021 for rows stored before this
  // column existed.
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const bookmarks = sqliteTable(
  "bookmarks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    // C4 (Batch C): whose save this is — the reader's browser id
    // (localStorage `tbt-client-id`, same id reactions and comments
    // already use). Before this, saves were global: every reader
    // saw everyone else's saved stories, and the saved flag in
    // lists was true when ANY reader had saved the story. Rows
    // stored before this column existed carry the sentinel
    // LEGACY_CLIENT_ID (migration 0025) and are never served to
    // any reader — they belonged to no one in particular.
    clientId: text("client_id").notNull(),
    articleId: integer("article_id")
      .notNull()
      .references(() => articles.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("bookmarks_client_article_unique").on(
      table.clientId,
      table.articleId,
    ),
  ],
);

export const readHistory = sqliteTable(
  "read_history",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    // C4 (Batch C): whose history this is — same browser id as
    // bookmarks. Before this, history was global: every reader saw
    // everyone else's Recently Read, and "Clear history" wiped
    // every reader's history. Pre-existing rows carry the
    // LEGACY_CLIENT_ID sentinel (migration 0025) and are never
    // served. The old global unique on article_id alone is replaced
    // by (client_id, article_id): the same story can now sit in
    // many readers' histories.
    clientId: text("client_id").notNull(),
    articleId: integer("article_id")
      .notNull()
      .references(() => articles.id),
    readAt: integer("read_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("read_history_client_article_unique").on(
      table.clientId,
      table.articleId,
    ),
  ],
);

export const feedState = sqliteTable("feed_state", {
  id: integer("id").primaryKey(),
  lastFetchedAt: integer("last_fetched_at", { mode: "timestamp_ms" }),
});

export const newsletterSubscribers = sqliteTable("newsletter_subscribers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull().unique(),
  // JSON array of section slugs the reader wants in The Morning
  // Briefing (e.g. ["world","sports"]). NULL or empty means every
  // topic — the original behaviour, kept for existing subscribers.
  topics: text("topics"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const briefingSends = sqliteTable("briefing_sends", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  dateKey: text("date_key").notNull().unique(),
  recipients: integer("recipients").notNull(),
  sentAt: integer("sent_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const feedStatus = sqliteTable("feed_status", {
  url: text("url").primaryKey(),
  source: text("source").notNull(),
  lastSuccessAt: integer("last_success_at", { mode: "timestamp_ms" }),
  lastError: text("last_error"),
  lastErrorAt: integer("last_error_at", { mode: "timestamp_ms" }),
  lastCount: integer("last_count").notNull().default(0),
});

export const contactMessages = sqliteTable("contact_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email").notNull(),
  subject: text("subject").notNull(),
  message: text("message").notNull(),
  // Admin workflow: new → read → replied. reply holds the stored
  // reply text; repliedAt is set when the reply is sent/stored.
  status: text("status").notNull().default("new"),
  reply: text("reply"),
  repliedAt: integer("replied_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// story_comments: guest comments on a story. No login exists on the
// portal, so a commenter gives a display name and an email once; the
// email is stored only to identify/remember the commenter and is
// never returned by any action — only the name is shown. client_id is
// the browser-generated id (localStorage) used to dedupe reactions
// and to let a commenter delete their own comment. parent_id links a
// reply to the comment it answers; top-level comments have null.
export const storyComments = sqliteTable("story_comments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  articleId: integer("article_id")
    // C6: no FOREIGN KEY to articles(id) — an original article's
    // public id is offset by 1,000,000,000 and never exists in the
    // RSS articles table, so the FK rejected every comment on an
    // original. Existence is checked in actions.ts (storyExists).
    .notNull(),
  parentId: integer("parent_id"),
  authorName: text("author_name").notNull(),
  authorEmail: text("author_email"),
  body: text("body").notNull(),
  clientId: text("client_id").notNull(),
  // Admin moderation: visible (default) | hidden | deleted. "delete"
  // in adminModerateComment hard-deletes the row (and its reactions).
  // The public comment list (getStoryEngagement) only returns
  // status = "visible", so hiding a comment removes it from readers.
  status: text("status").notNull().default("visible"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One reaction per browser (client_id) per story; changing it updates
// the row, tapping the same one again removes it.
export const storyReactions = sqliteTable(
  "story_reactions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    articleId: integer("article_id")
      // C6: no FOREIGN KEY to articles(id) — see storyComments above.
      .notNull(),
    clientId: text("client_id").notNull(),
    reaction: text("reaction", {
      enum: ["like", "love", "care", "angry"],
    }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("story_reactions_article_client_unique").on(
      table.articleId,
      table.clientId,
    ),
  ],
);

// One reaction per browser (client_id) per comment, same rules as
// story reactions.
export const commentReactions = sqliteTable(
  "comment_reactions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    commentId: integer("comment_id")
      .notNull()
      .references(() => storyComments.id),
    clientId: text("client_id").notNull(),
    reaction: text("reaction", {
      enum: ["like", "love", "care", "angry"],
    }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("comment_reactions_comment_client_unique").on(
      table.commentId,
      table.clientId,
    ),
  ],
);

export const articleBodies = sqliteTable(
  "article_bodies",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    articleId: integer("article_id")
      .notNull()
      .references(() => articles.id),
    lang: text("lang").notNull(),
    // JSON array of paragraph strings, in the row's language. Empty when
    // the publisher page could not be read (status "failed").
    paragraphs: text("paragraphs").notNull().default("[]"),
    status: text("status", { enum: ["ok", "failed"] }).notNull(),
    fetchedAt: integer("fetched_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("article_bodies_article_lang_unique").on(
      table.articleId,
      table.lang,
    ),
    index("article_bodies_lang_article_idx").on(table.lang, table.articleId),
  ],
);

export const articleTranslations = sqliteTable(
  "article_translations",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    articleId: integer("article_id")
      .notNull()
      .references(() => articles.id),
    lang: text("lang").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    topic: text("topic"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("article_translations_article_lang_unique").on(
      table.articleId,
      table.lang,
    ),
    // getFeedStatus counts translations per language (migration 0029).
    index("article_translations_lang_article_idx").on(
      table.lang,
      table.articleId,
    ),
  ],
);

/* ------------------------------ admin panel ------------------------------ */

// Admin accounts. passwordHash is `salt:hash` (scrypt, node:crypto) —
// never a plaintext password. totpSecret is the base32 TOTP secret,
// stored only after setup and never returned by any action.
// recoveryCodes is a JSON array of SHA-256 hashes of the one-time
// recovery codes; the plaintext codes are shown once at setup and
// never stored. permissions is a JSON array of permission keys that,
// when non-empty, replaces the role's defaults (see admin-auth.ts).
export const adminUsers = sqliteTable(
  "admin_users",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    email: text("email").notNull().unique(),
    username: text("username").notNull().unique(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role", {
      enum: ["super_admin", "admin", "editor", "reporter", "moderator"],
    })
      .notNull()
      .default("reporter"),
    permissions: text("permissions"),
    totpSecret: text("totp_secret"),
    totpEnabled: integer("totp_enabled").notNull().default(0),
    // The TOTP time-step of the last accepted code (see verifyTotpStep
    // / adminVerifyTotp): a code for a step at or before this one is
    // a replay and is rejected, so one 6-digit code can never mint
    // two sessions inside its ±1-step window.
    totpLastStep: integer("totp_last_step"),
    // Pending TOTP secret for a rotation / first setup (see
    // adminSetupTotp): the new secret lives here until the user
    // proves it with a live code (adminEnableTotp). The live secret
    // and totpEnabled are never touched by setup, so starting a
    // rotation can never silently switch 2FA off (H3).
    pendingTotpSecret: text("pending_totp_secret"),
    recoveryCodes: text("recovery_codes"),
    suspended: integer("suspended").notNull().default(0),
    lastLoginAt: integer("last_login_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index("admin_users_role_idx").on(table.role)],
);

// One row per admin login session. Only the SHA-256 hash of the
// 32-byte token is stored; the token itself lives in the admin
// client's localStorage and is never logged.
export const adminSessions = sqliteTable(
  "admin_sessions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => adminUsers.id),
    tokenHash: text("token_hash").notNull().unique(),
    userAgent: text("user_agent"),
    ip: text("ip"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("admin_sessions_user_idx").on(table.userId)],
);

// Every admin login attempt, successful or not, for the login-history
// page. userId is null when the email matched no account.
export const adminLoginHistory = sqliteTable(
  "admin_login_history",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id").references(() => adminUsers.id),
    email: text("email").notNull(),
    success: integer("success").notNull().default(0),
    reason: text("reason"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index("admin_login_history_user_idx").on(table.userId)],
);

// One row per mutating admin action: who did what to which entity.
// details is a JSON object with the changed fields (never secrets).
export const adminAuditLogs = sqliteTable(
  "admin_audit_logs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id").references(() => adminUsers.id),
    action: text("action").notNull(),
    entity: text("entity"),
    entityId: text("entity_id"),
    details: text("details"),
    ip: text("ip"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("admin_audit_logs_user_idx").on(table.userId),
    index("admin_audit_logs_action_idx").on(table.action),
  ],
);

// Original articles written by the portal's own team (as opposed to
// RSS wire stories in `articles`, which are read-only except for the
// flag overrides in article_overrides). status: draft, pending
// (awaiting approval), published, scheduled (published_at in future
// via scheduled_at), archived, trashed (soft delete). linkedId points
// at the same story's counterpart in the other language (bilingual
// pair). slug is the public address segment.
export const originalArticles = sqliteTable(
  "original_articles",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    slug: text("slug").notNull().unique(),
    summary: text("summary").notNull().default(""),
    body: text("body").notNull().default(""),
    section: text("section").notNull(),
    language: text("language").notNull().default("en"),
    status: text("status", {
      enum: [
        "draft",
        "pending",
        "published",
        "scheduled",
        "archived",
        "trashed",
      ],
    })
      .notNull()
      .default("draft"),
    // Status the article held before it was trashed (set by
    // adminDeleteOriginal / adminBulkOriginal trash, cleared on
    // restore), so adminRestoreOriginal returns the article to its
    // previous status instead of always dropping it to draft.
    previousStatus: text("previous_status"),
    authorId: integer("author_id").references(() => adminUsers.id),
    authorName: text("author_name"),
    imageUrl: text("image_url"),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    linkedId: integer("linked_id"),
    // Editorial flags on originals (the admin list/editor toggles
    // these; RSS stories carry the same flags in article_overrides).
    featured: integer("featured").notNull().default(0),
    breaking: integer("breaking").notNull().default(0),
    scheduledAt: integer("scheduled_at", { mode: "timestamp_ms" }),
    publishedAt: integer("published_at", { mode: "timestamp_ms" }),
    views: integer("views").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("original_articles_status_idx").on(table.status),
    index("original_articles_section_idx").on(table.section),
    index("original_articles_language_idx").on(table.language),
  ],
);

// A snapshot of an original article saved on every create/update, so
// any earlier version can be read back (adminListRevisions).
export const articleRevisions = sqliteTable(
  "article_revisions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    articleId: integer("article_id")
      .notNull()
      .references(() => originalArticles.id),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    body: text("body").notNull().default(""),
    note: text("note"),
    changedBy: integer("changed_by").references(() => adminUsers.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index("article_revisions_article_idx").on(table.articleId)],
);

// Per-RSS-story admin flags. One row per RSS article id that has any
// flag set; the RSS rows themselves are never edited. hidden/archived
// remove the story from the public lists; featured sorts it first in
// its section; breaking marks it as breaking news.
export const articleOverrides = sqliteTable("article_overrides", {
  articleId: integer("article_id").primaryKey(),
  hidden: integer("hidden").notNull().default(0),
  featured: integer("featured").notNull().default(0),
  breaking: integer("breaking").notNull().default(0),
  archived: integer("archived").notNull().default(0),
  updatedBy: integer("updated_by").references(() => adminUsers.id),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const categories = sqliteTable(
  "categories",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    description: text("description"),
    // Bangla display name for the category (the admin Categories
    // page edits it alongside the English name).
    nameBn: text("name_bn"),
    parentId: integer("parent_id"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index("categories_parent_idx").on(table.parentId)],
);

export const tags = sqliteTable("tags", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const originalArticleTags = sqliteTable(
  "original_article_tags",
  {
    articleId: integer("article_id")
      .notNull()
      .references(() => originalArticles.id),
    tagId: integer("tag_id")
      .notNull()
      .references(() => tags.id),
  },
  (table) => [
    uniqueIndex("original_article_tags_unique").on(
      table.articleId,
      table.tagId,
    ),
  ],
);

// Static trust/about pages managed from the admin panel.
export const sitePages = sqliteTable("site_pages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  status: text("status", { enum: ["draft", "published"] })
    .notNull()
    .default("draft"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Named navigation menus; items is a JSON array of
// { label, url } objects. location is where the menu renders
// (header / footer / ...); the admin Menus page edits it.
export const menus = sqliteTable("menus", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  location: text("location").notNull().default("header"),
  items: text("items").notNull().default("[]"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Uploaded/registered media. url points at the file (R2 when uploads
// go through adminUploadMedia); nothing is ever stored in the repo.
// folder is the library folder the item is filed under (the admin
// Media / MediaFolders pages); null/empty means Uncategorized.
export const mediaItems = sqliteTable(
  "media_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    filename: text("filename").notNull(),
    url: text("url").notNull(),
    mimeType: text("mime_type"),
    size: integer("size"),
    altText: text("alt_text"),
    folder: text("folder"),
    uploadedBy: integer("uploaded_by").references(() => adminUsers.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index("media_items_created_idx").on(table.createdAt)],
);

// House ads managed from the panel. code is the ad HTML snippet; it is
// stored only — no ad tag is ever injected on the public site. The
// impressions/clicks counters are internal bookkeeping only.
export const ads = sqliteTable("ads", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  slot: text("slot").notNull(),
  code: text("code").notNull().default(""),
  active: integer("active").notNull().default(1),
  impressions: integer("impressions").notNull().default(0),
  clicks: integer("clicks").notNull().default(0),
  // Placement-ad fields (the admin Ads page edits these; slot is the
  // placement key, e.g. "homepage-top"). Kept beside code so both ad
  // models share one row.
  imageUrl: text("image_url"),
  targetUrl: text("target_url"),
  startsAt: integer("starts_at", { mode: "timestamp_ms" }),
  endsAt: integer("ends_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Push notifications composed in the panel. status "not_configured"
// means the notification was stored but could not be delivered
// (VAPID keys absent, or no push subscriptions registered) — a send
// is never faked.
export const pushNotifications = sqliteTable(
  "push_notifications",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    url: text("url"),
    status: text("status", {
      enum: ["draft", "sent", "not_configured"],
    })
      .notNull()
      .default("draft"),
    recipients: integer("recipients").notNull().default(0),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }),
    createdBy: integer("created_by").references(() => adminUsers.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index("push_notifications_status_idx").on(table.status)],
);

// Push subscriptions registered by readers who allow browser
// notifications. One row per browser endpoint; the endpoint is the
// push service URL (FCM / Mozilla / Apple) and p256dh/auth are the
// subscription keys needed to encrypt a message for it (RFC 8291).
// Rows are deleted when a push service answers 404/410 (expired or
// unsubscribed). No name, email or other personal data is stored.
export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("push_subscriptions_endpoint_unique").on(table.endpoint),
  ],
);

// One row per push delivery attempt: which notification reached which
// subscription, and whether it landed. A retry of a partial send
// skips rows already marked sent (see adminSendPush), so a
// subscriber never gets the same breaking-news push twice — and a
// subscription never attempted stays unrecorded, so the retry
// reaches exactly the ones it missed.
export const pushDeliveries = sqliteTable(
  "push_deliveries",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    notificationId: integer("notification_id")
      .notNull()
      .references(() => pushNotifications.id),
    subscriptionId: integer("subscription_id")
      .notNull()
      .references(() => pushSubscriptions.id),
    status: text("status", { enum: ["sent", "failed"] }).notNull(),
    attemptedAt: integer("attempted_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("push_deliveries_notification_subscription_unique").on(
      table.notificationId,
      table.subscriptionId,
    ),
  ],
);

// Admin-controlled site settings as key/value pairs (site name, logo,
// social links, GA4 id, maintenance mode, homepage layout, ...).
export const adminSettings = sqliteTable("admin_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Editorial assignment of an RSS story to a team member.
export const storyAssignments = sqliteTable(
  "story_assignments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    articleId: integer("article_id").notNull(),
    assigneeId: integer("assignee_id")
      .notNull()
      .references(() => adminUsers.id),
    assignedBy: integer("assigned_by").references(() => adminUsers.id),
    status: text("status", {
      enum: ["assigned", "in_progress", "done"],
    })
      .notNull()
      .default("assigned"),
    note: text("note"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("story_assignments_article_idx").on(table.articleId),
    index("story_assignments_assignee_idx").on(table.assigneeId),
  ],
);

// Internal editorial notes on an RSS story (never shown to readers).
export const storyNotes = sqliteTable(
  "story_notes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    articleId: integer("article_id").notNull(),
    authorId: integer("author_id").references(() => adminUsers.id),
    body: text("body").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index("story_notes_article_idx").on(table.articleId)],
);

// Bot/robot challenges for the admin login + first setup (see
// server/src/admin-botcheck.ts). Only SHA-256 hashes are stored —
// the token and the answer are never stored or returned. A row is
// deleted the first time it is verified, so every challenge is
// single-use; expiresAt bounds it to 10 minutes.
export const adminBotChallenges = sqliteTable(
  "admin_bot_challenges",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tokenHash: text("token_hash").notNull().unique(),
    answerHash: text("answer_hash").notNull(),
    ip: text("ip"),
    used: integer("used").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("admin_bot_challenges_token_hash_idx").on(table.tokenHash),
  ],
);

// Password-reset codes: codeHash is the SHA-256 of the 6-digit code,
// which is emailed once and never stored in plaintext. A row is good
// for one use within 15 minutes.
export const passwordResets = sqliteTable(
  "password_resets",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => adminUsers.id),
    codeHash: text("code_hash").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    used: integer("used").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [index("password_resets_user_idx").on(table.userId)],
);

// Admin-approved verified commenter emails (Batch B2). A guest
// comment whose stored email (case-insensitive) is on this list
// renders with the verified badge + the owner's photo; any other
// email renders with neither. Only a Super Admin can approve or
// remove an address (see verifiedEmailAdminActions in
// server/src/admin-actions-ops.ts). Seeded with the founder's email
// by migration 0026. Emails are stored lowercased; the unique index
// is on the stored form, so the approve action lowercases first.
// Honest limit (same as the old hardcoded check): guest comments
// have no login, so the list controls WHICH emails can ever carry
// the badge — it cannot prove the typist owns the address. Removing
// an address revokes its badge at once.
export const verifiedEmails = sqliteTable(
  "verified_emails",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    email: text("email").notNull(),
    label: text("label").notNull().default(""),
    approvedBy: integer("approved_by"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("verified_emails_email_unique").on(table.email),
  ],
);

// Supporters (SupportKori tips) — migration 0027. The webhook at
// /api/webhooks/supportkori stores ONLY the supporter's name here
// (never amount, never email) after verifying SupportKori's
// HMAC-SHA256 signature; the public listRecentSupporters action
// reads the newest rows for the top-of-page supporter toast.
// deliveryId is SupportKori's unique delivery id — the unique index
// means a retried delivery can never store the same supporter twice.
export const supporters = sqliteTable(
  "supporters",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    deliveryId: text("delivery_id").notNull(),
    event: text("event").notNull().default("support.created"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("supporters_delivery_id_unique").on(table.deliveryId),
    index("supporters_created_at_idx").on(table.createdAt),
  ],
);
