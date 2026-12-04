DROP TABLE entries;
--> statement-breakpoint
CREATE TABLE articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  url TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL,
  section TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  author TEXT,
  image_url TEXT,
  topic TEXT,
  published_at INTEGER NOT NULL,
  fetched_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX articles_section_published ON articles (section, published_at DESC);
--> statement-breakpoint
CREATE INDEX articles_published ON articles (published_at DESC);
--> statement-breakpoint
CREATE TABLE bookmarks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  article_id INTEGER NOT NULL REFERENCES articles(id),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX bookmarks_article ON bookmarks (article_id);
--> statement-breakpoint
CREATE TABLE feed_state (
  id INTEGER PRIMARY KEY,
  last_fetched_at INTEGER
);
