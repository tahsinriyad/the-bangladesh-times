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
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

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
});

export const bookmarks = sqliteTable("bookmarks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  articleId: integer("article_id")
    .notNull()
    .references(() => articles.id),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const readHistory = sqliteTable("read_history", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  articleId: integer("article_id")
    .notNull()
    .unique()
    .references(() => articles.id),
  readAt: integer("read_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const feedState = sqliteTable("feed_state", {
  id: integer("id").primaryKey(),
  lastFetchedAt: integer("last_fetched_at", { mode: "timestamp_ms" }),
});

export const newsletterSubscribers = sqliteTable("newsletter_subscribers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull().unique(),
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
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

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
  ],
);
