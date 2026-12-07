// Seeds the portal's own original articles (deploy/originals-data.json)
// into the live database. Run at Vercel build time, after migrations,
// where TURSO_DATABASE_URL / TURSO_AUTH_TOKEN are already set:
//
//   node deploy/seed-originals.mjs
//
// Idempotent: an article whose slug already exists is skipped, so
// re-running on every deploy never duplicates anything. Safe to run
// with no data file (exits 0) and with no database configured (skips).
// Articles are published immediately, bylined to The Bangladesh Times
// newsroom, dated at seed time (5 December 2026 for this batch).

import { createDbClient } from "./db-client.mjs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const dataPath = join(dir, "originals-data.json");

let articles;
try {
  articles = JSON.parse(await readFile(dataPath, "utf8"));
} catch {
  console.log("seed-originals: no deploy/originals-data.json, nothing to seed.");
  process.exit(0);
}
if (!Array.isArray(articles) || articles.length === 0) {
  console.log("seed-originals: data file is empty, nothing to seed.");
  process.exit(0);
}

const client = createDbClient();
if (!client) {
  console.log("seed-originals: no database configured, skipping.");
  process.exit(0);
}
// A write-blocked/quota-exhausted database must not fail the
// deploy: seeding is idempotent and retries on the next build.
process.on("unhandledRejection", (err) => {
  const message = String(err?.message ?? err);
  if (/blocked|quota|forbidden|exceeded|rate.?limit/i.test(message)) {
    console.error(
      `seed-originals: deferred — database write-blocked/quota: ${message.slice(0, 200)}. Deploy continues.`,
    );
    process.exit(0);
  }
  throw err;
});
const now = Date.now();
let inserted = 0;
let skipped = 0;

for (const a of articles) {
  if (!a.title || !a.slug || !a.body || !a.section) {
    console.log(`seed-originals: skipping invalid entry (slug=${a.slug ?? "?"})`);
    skipped++;
    continue;
  }
  const existing = await client.execute({
    sql: "SELECT id FROM original_articles WHERE slug = ? LIMIT 1",
    args: [a.slug],
  });
  if (existing.rows.length > 0) {
    skipped++;
    continue;
  }
  await client.execute({
    sql: `INSERT INTO original_articles
      (title, slug, summary, body, section, language, status, author_name,
       image_url, seo_title, seo_description, featured, breaking,
       published_at, created_at, updated_at, views)
      VALUES (?, ?, ?, ?, ?, 'en', 'published', 'The Bangladesh Times',
       ?, ?, ?, 0, 0, ?, ?, ?, 0)`,
    args: [
      a.title,
      a.slug,
      a.summary ?? "",
      a.body,
      a.section,
      a.imageUrl ?? null,
      a.seoTitle ?? null,
      a.seoDescription ?? null,
      now,
      now,
      now,
    ],
  });
  inserted++;
}

console.log(
  `seed-originals: inserted ${inserted}, skipped ${skipped} (already present), total in file ${articles.length}.`,
);
