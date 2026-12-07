// Shared data + XML helpers for the split sitemap (see api/sitemap.ts).
//
// Why the sitemap is split: the old single /sitemap.xml was 5.6 MB and
// carried <news:news> on ALL 2,828 stories, including ones up to 12
// years old. Google News sitemaps only accept stories published in
// the last 2 days and at most 1,000 URLs, so Google Search Console
// reported the file as "Couldn't fetch". The split keeps every rule
// inside Google's limits:
//   /sitemap.xml          — index pointing at the three files below
//   /sitemap-pages.xml    — the 21 views, with hreflang alternates
//   /sitemap-news.xml     — at most 1,000 stories from the last 48h,
//                           WITH <news:news> (+ image when present)
//   /sitemap-stories.xml  — every other story as a plain URL (no news
//                           tags), plus published original articles
// Admin-hidden/archived stories leave every file, exactly like the
// portal's getSitemap does.

import { getDb } from "../deploy/db.js";
import * as schema from "../server/src/schema.js";
import { desc, eq } from "drizzle-orm";
import { siteOrigin, type VercelRes } from "./_lib.js";
import {
  ORIGINAL_ID_OFFSET,
  storyPathFor,
} from "../server/src/story-url.js";

/** Google News sitemaps only accept stories from the last 2 days. */
export const NEWS_WINDOW_MS = 48 * 60 * 60 * 1000;
/** Google News sitemaps accept at most 1,000 URLs. */
export const NEWS_LIMIT = 1000;

/** Edge cache for every sitemap file: fresh 15 min, stale-while-
 *  revalidate 1h, and stale-if-error a full day — a database
 *  outage must serve the last good sitemap, never an empty one
 *  (2026-12-07: sitemap-news.xml went empty during the D1 quota
 *  outage, which tells Google the stories are gone). */
export const SITEMAP_CACHE_CONTROL =
  "public, max-age=900, s-maxage=900, stale-while-revalidate=3600, stale-if-error=86400";

/** Graceful sitemap failure: 503 + Retry-After, never cached, so
 *  the CDN serves its stale copy (stale-if-error) and crawlers
 *  retry later instead of indexing an empty file. */
export function sendSitemapUnavailable(res: VercelRes): void {
  res.setHeader("content-type", "text/plain; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.setHeader("retry-after", "300");
  res.status(503).send("Sitemap temporarily unavailable. Please retry later.");
}

export const VIEWS: { path: string; changefreq: string; priority: string }[] = [
  { path: "", changefreq: "hourly", priority: "1.0" },
  { path: "?section=live", changefreq: "always", priority: "0.9" },
  { path: "?section=world", changefreq: "hourly", priority: "0.9" },
  { path: "?section=bangladesh", changefreq: "hourly", priority: "0.9" },
  { path: "?section=bangla", changefreq: "hourly", priority: "0.9" },
  { path: "?section=opinion", changefreq: "hourly", priority: "0.8" },
  { path: "?section=business", changefreq: "hourly", priority: "0.8" },
  { path: "?section=technology", changefreq: "hourly", priority: "0.8" },
  { path: "?section=sports", changefreq: "hourly", priority: "0.8" },
  { path: "?section=entertainment", changefreq: "hourly", priority: "0.7" },
  { path: "?section=health", changefreq: "hourly", priority: "0.7" },
  { path: "?section=science", changefreq: "hourly", priority: "0.7" },
  { path: "?section=photos", changefreq: "hourly", priority: "0.6" },
  { path: "?section=archive", changefreq: "daily", priority: "0.5" },
  { path: "about", changefreq: "monthly", priority: "0.5" },
  { path: "faq", changefreq: "monthly", priority: "0.4" },
  { path: "contact", changefreq: "monthly", priority: "0.4" },
  { path: "privacy", changefreq: "monthly", priority: "0.3" },
  { path: "terms", changefreq: "monthly", priority: "0.3" },
  { path: "disclaimer", changefreq: "monthly", priority: "0.3" },
  { path: "cookies", changefreq: "monthly", priority: "0.3" },
  { path: "sitemap", changefreq: "monthly", priority: "0.4" },
];

export const HREFLANG_CODES = [
  "en",
  "bn",
  "hi",
  "ur",
  "ar",
  "es",
  "fr",
  "de",
  "ru",
  "zh",
] as const;

export function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function origin(): string {
  return siteOrigin();
}

/** A story's headline path: /news/<headline-slug>-<id>. The stored
 *  slug wins over the current title, so a corrected headline never
 *  moves the URL; rows without a stored slug derive it from the
 *  title, so a story always has a headline URL. */
export function storyLoc(row: FeedRow): string {
  // The RSS table has no slug column yet, so the stored slug is
  // read tolerantly: present → it wins, absent → the slug is
  // derived from the title, so a story always has a headline URL.
  const slug = (row as { slug?: unknown }).slug;
  return storyPathFor(
    typeof slug === "string" && slug.trim() ? slug : null,
    row.title,
    row.id,
  );
}

/** A published original's headline path, with its offset public id
 *  and its stored editorial slug when it has one. */
export function originalLoc(orig: OriginalRow): string {
  return storyPathFor(orig.slug, orig.title, orig.id + ORIGINAL_ID_OFFSET);
}

export function localizedUrl(path: string, lang: string): string {
  const base = origin();
  // Paths arrive in both shapes: "?story=..." (no leading slash) and
  // "/news/<slug>-<id>" (leading slash). Strip one leading slash so
  // a headline path never becomes a double-slash URL.
  const clean = path.startsWith("/") ? path.slice(1) : path;
  if (lang === "en") return `${base}/${clean}`;
  const glue = clean.includes("?") ? "&" : "?";
  return `${base}/${clean}${glue}lang=${lang}`;
}

export function hreflangLinks(path: string): string {
  return [
    ...HREFLANG_CODES.map(
      (code) =>
        `    <xhtml:link rel="alternate" hreflang="${code}" href="${xmlEscape(localizedUrl(path, code))}"/>`,
    ),
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${xmlEscape(localizedUrl(path, "en"))}"/>`,
  ].join("\n");
}

export type FeedRow = typeof schema.articles.$inferSelect;
export type OriginalRow = typeof schema.originalArticles.$inferSelect;

export type SitemapData = {
  rows: FeedRow[];
  originals: OriginalRow[];
  lastmod: string;
};

/**
 * Junk a feed parser can swallow by mistake: newsletter sign-up
 * pages and empty titles/sources are not news stories and must never
 * reach any sitemap (a 2019 Guardian "Sign up for the Feast
 * newsletter" page was listed as news before this filter).
 */
export function isJunkStory(row: FeedRow): boolean {
  const title = (row.title ?? "").trim();
  const source = (row.source ?? "").trim();
  if (!title || !source) return true;
  if (/sign\s*up\s+for/i.test(title) && /newsletter/i.test(title)) return true;
  return false;
}

/**
 * Story data for the sitemaps. With `required` (news/stories
 * files) a database failure throws, so the handler answers 503
 * and the CDN serves the last good file. Without it (index/pages,
 * which only need lastmod) a failure degrades to empty data and
 * the static file still serves.
 */
export async function fetchSitemapData(
  required = false,
): Promise<SitemapData> {
  const now = new Date();
  let rows: FeedRow[] = [];
  let originals: OriginalRow[] = [];
  let lastmod = now.toISOString();
  try {
    const db = getDb();
    rows = await db
      .select()
      .from(schema.articles)
      .orderBy(desc(schema.articles.publishedAt));
    // Admin-hidden/archived stories leave the sitemap, exactly like
    // the portal's getSitemap does.
    try {
      const overrides = await db.select().from(schema.articleOverrides);
      const hidden = new Set(
        overrides
          .filter((o) => o.hidden === 1 || o.archived === 1)
          .map((o) => o.articleId),
      );
      if (hidden.size > 0) rows = rows.filter((r) => !hidden.has(r.id));
    } catch {
      // article_overrides table not applied yet: nothing is hidden.
    }
    originals = await db
      .select()
      .from(schema.originalArticles)
      .where(eq(schema.originalArticles.status, "published"))
      .orderBy(desc(schema.originalArticles.publishedAt));
    const state = await db.select().from(schema.feedState);
    const last = state[0]?.lastFetchedAt;
    if (last) lastmod = last.toISOString();
  } catch (err) {
    if (required) throw err;
    // Database not configured yet: the files still list every view,
    // so the deployment is crawlable from the first minute.
    rows = [];
    originals = [];
  }
  // Drop junk and anything dated in the future, newest first.
  rows = rows.filter((r) => !isJunkStory(r) && r.publishedAt <= now);
  return { rows, originals, lastmod };
}

/** Stories eligible for <news:news>: published within the last 48h. */
export function newsRows(rows: FeedRow[], now: Date): FeedRow[] {
  const cutoff = new Date(now.getTime() - NEWS_WINDOW_MS);
  return rows
    .filter((r) => r.publishedAt >= cutoff && r.publishedAt <= now)
    .slice(0, NEWS_LIMIT);
}

/** Everything else: plain story URLs, no news tags. */
export function plainRows(rows: FeedRow[], now: Date): FeedRow[] {
  const newsIds = new Set(newsRows(rows, now).map((r) => r.id));
  return rows.filter((r) => !newsIds.has(r.id));
}

export function imageBlock(imageUrl: string | null, caption: string): string[] {
  if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) return [];
  return [
    "    <image:image>",
    `      <image:loc>${xmlEscape(imageUrl)}</image:loc>`,
    `      <image:caption>${xmlEscape(caption)}</image:caption>`,
    "    </image:image>",
  ];
}

/** Published originals inside the Google News 48h window, newest
 *  first — the portal's own news belongs in sitemap-news.xml too,
 *  not only in sitemap-stories.xml. Scheduled originals enter
 *  only once their scheduled time passes. */
export function newsOriginals(
  originals: OriginalRow[],
  now: Date,
): OriginalRow[] {
  const cutoff = new Date(now.getTime() - NEWS_WINDOW_MS);
  return originals
    .filter((o) => {
      if (o.scheduledAt && o.scheduledAt > now) return false;
      const published = o.publishedAt ?? o.createdAt;
      return published >= cutoff && published <= now;
    })
    .sort(
      (a, b) =>
        (b.publishedAt ?? b.createdAt).getTime() -
        (a.publishedAt ?? a.createdAt).getTime(),
    );
}
