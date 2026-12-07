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
import { and, desc, eq, gte, isNull, lte, notInArray, or } from "drizzle-orm";
import { cachedRead } from "../server/src/read-cache.js";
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

/** The stories file lists every URL in the archive, so regenerating
 *  it reads one row per URL by construction. It changes slowly
 *  (stories leaving the 48h news window), so it gets a longer edge
 *  TTL than the news file: fresh 1h, stale-while-revalidate 1 day. */
/** Frozen-news fallback (48h window empty, latest stories served
 *  instead): shorter fresh TTL so real fresh news replaces the
 *  fallback within minutes once publishing resumes. */
export const SITEMAP_NEWS_FALLBACK_CACHE_CONTROL =
  "public, max-age=300, s-maxage=300, stale-while-revalidate=3600, stale-if-error=86400";

/** Truly empty sitemap (no articles exist at all): never
 *  long-cached — an empty file cached 15 min tells Google the
 *  stories are gone and delays recovery (2026-12-08: news frozen
 *  Dec 5, 48h window emptied, empty file served max-age=900). */
export const SITEMAP_EMPTY_CACHE_CONTROL =
  "public, max-age=60, s-maxage=60, stale-while-revalidate=300, stale-if-error=86400";

export const SITEMAP_STORIES_CACHE_CONTROL =
  "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400, stale-if-error=86400";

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

// Column-limited row shapes: only what the sitemap XML emits.
// Selecting every column of every article on every sitemap hit was
// a direct rows-read quota burn (2026-12-07 outage).
export type FeedRow = Pick<
  typeof schema.articles.$inferSelect,
  "id" | "title" | "source" | "language" | "imageUrl" | "publishedAt"
>;
export type OriginalRow = Pick<
  typeof schema.originalArticles.$inferSelect,
  | "id"
  | "slug"
  | "title"
  | "seoTitle"
  | "language"
  | "imageUrl"
  | "status"
  | "scheduledAt"
  | "publishedAt"
  | "createdAt"
>;

export type SitemapData = {
  rows: FeedRow[];
  originals: OriginalRow[];
  /** Honest lastmod: feed_state timestamp, or null when unknown.
   *  Never fabricated as "now". */
  lastmod: string | null;
  /** News mode only: the 48h window was empty (publishing frozen)
   *  and rows/originals are the latest stories regardless of age,
   *  so sitemap-news.xml is never empty while articles exist. */
  newsFallback?: boolean;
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

export type SitemapMode = "news" | "stories" | "all";

/**
 * Last-modified time for the sitemap index / pages files: ONE row
 * from feed_state. These files previously selected every article
 * and original just to learn this timestamp. Returns null on DB
 * failure or before the first refresh — callers omit <lastmod>
 * rather than fabricating "now" (F6).
 */
export async function fetchSitemapLastmod(): Promise<string | null> {
  try {
    return await cachedRead("sitemap-lastmod", 300_000, async () => {
      const db = getDb();
      const state = await db
        .select({ lastFetchedAt: schema.feedState.lastFetchedAt })
        .from(schema.feedState)
        .limit(1);
      const last = state[0]?.lastFetchedAt;
      return last ? last.toISOString() : null;
    });
  } catch {
    return null;
  }
}

const articleCols = {
  id: schema.articles.id,
  title: schema.articles.title,
  source: schema.articles.source,
  language: schema.articles.language,
  imageUrl: schema.articles.imageUrl,
  publishedAt: schema.articles.publishedAt,
};
const originalCols = {
  id: schema.originalArticles.id,
  slug: schema.originalArticles.slug,
  title: schema.originalArticles.title,
  seoTitle: schema.originalArticles.seoTitle,
  language: schema.originalArticles.language,
  imageUrl: schema.originalArticles.imageUrl,
  status: schema.originalArticles.status,
  scheduledAt: schema.originalArticles.scheduledAt,
  publishedAt: schema.originalArticles.publishedAt,
  createdAt: schema.originalArticles.createdAt,
};

/**
 * Story data for the sitemaps, windowed + column-limited per file:
 * - "news": only the last 48h, at most NEWS_LIMIT wire rows (SQL
 *   window + LIMIT, hidden ids excluded in SQL) + originals in the
 *   same window. Never scans the archive.
 * - "stories": every story URL (the file lists them all by
 *   construction), column-limited, capped at the 50k archive cap,
 *   long edge TTL + in-process cache so origin hits are rare.
 * - "all": legacy combined shape (tests / callers that need both).
 * With `required` a database failure throws, so the handler answers
 * 503 and the CDN serves the last good file; without it, failure
 * degrades to empty data. Results are cached in-process 5 minutes
 * as a second line behind the CDN cache.
 */
export async function fetchSitemapData(
  required = false,
  mode: SitemapMode = "all",
): Promise<SitemapData> {
  try {
    return await cachedRead(`sitemap-data:${mode}`, 300_000, () =>
      fetchSitemapDataUncached(mode),
    );
  } catch (err) {
    if (required) throw err;
    return { rows: [], originals: [], lastmod: null };
  }
}

async function fetchSitemapDataUncached(
  mode: SitemapMode,
): Promise<SitemapData> {
  const now = new Date();
  const db = getDb();
  // Admin-hidden/archived ids (small table, id column only), excluded
  // in SQL so windowed LIMITs stay exact.
  let hiddenIds: number[] = [];
  try {
    const overrides = await db
      .select({
        articleId: schema.articleOverrides.articleId,
        hidden: schema.articleOverrides.hidden,
        archived: schema.articleOverrides.archived,
      })
      .from(schema.articleOverrides);
    hiddenIds = overrides
      .filter((o) => o.hidden === 1 || o.archived === 1)
      .map((o) => o.articleId);
  } catch {
    // article_overrides table not applied yet: nothing is hidden.
  }
  const hiddenExcl =
    hiddenIds.length > 0
      ? notInArray(schema.articles.id, hiddenIds)
      : undefined;

  let rows: FeedRow[];
  let originals: OriginalRow[];
  if (mode === "news") {
    const cutoff = new Date(now.getTime() - NEWS_WINDOW_MS);
    const windowConds = [
      gte(schema.articles.publishedAt, cutoff),
      lte(schema.articles.publishedAt, now),
      ...(hiddenExcl ? [hiddenExcl] : []),
    ];
    rows = await db
      .select(articleCols)
      .from(schema.articles)
      .where(and(...windowConds))
      .orderBy(desc(schema.articles.publishedAt))
      .limit(NEWS_LIMIT);
    originals = await db
      .select(originalCols)
      .from(schema.originalArticles)
      .where(
        and(
          eq(schema.originalArticles.status, "published"),
          or(
            and(
              gte(schema.originalArticles.publishedAt, cutoff),
              lte(schema.originalArticles.publishedAt, now),
            ),
            and(
              isNull(schema.originalArticles.publishedAt),
              gte(schema.originalArticles.createdAt, cutoff),
              lte(schema.originalArticles.createdAt, now),
            ),
          ),
        ),
      )
      .orderBy(desc(schema.originalArticles.publishedAt))
      .limit(NEWS_LIMIT);
  } else {
    rows = await db
      .select(articleCols)
      .from(schema.articles)
      .where(
        and(
          lte(schema.articles.publishedAt, now),
          ...(hiddenExcl ? [hiddenExcl] : []),
        ),
      )
      .orderBy(desc(schema.articles.publishedAt))
      .limit(50000);
    originals = await db
      .select(originalCols)
      .from(schema.originalArticles)
      .where(eq(schema.originalArticles.status, "published"))
      .orderBy(desc(schema.originalArticles.publishedAt))
      .limit(5000);
  }
  rows = rows.filter((r) => !isJunkStory(r) && r.publishedAt <= now);
  let newsFallback = false;
  if (mode === "news" && rows.length === 0 && originals.length === 0) {
    // Frozen publishing (e.g. write-blocked DB): the 48h window
    // empties and an empty news sitemap tells Google the stories
    // are gone. Fall back to the latest stories regardless of
    // age (still capped at NEWS_LIMIT, still column-limited,
    // hidden ids still excluded) — never empty while articles
    // exist. Publication dates stay honest in the XML.
    newsFallback = true;
    rows = (
      await db
        .select(articleCols)
        .from(schema.articles)
        .where(
          and(
            lte(schema.articles.publishedAt, now),
            ...(hiddenExcl ? [hiddenExcl] : []),
          ),
        )
        .orderBy(desc(schema.articles.publishedAt))
        .limit(NEWS_LIMIT)
    ).filter((r) => !isJunkStory(r) && r.publishedAt <= now);
    originals = await db
      .select(originalCols)
      .from(schema.originalArticles)
      .where(
        and(
          eq(schema.originalArticles.status, "published"),
          or(
            isNull(schema.originalArticles.scheduledAt),
            lte(schema.originalArticles.scheduledAt, now),
          ),
        ),
      )
      .orderBy(desc(schema.originalArticles.publishedAt))
      .limit(NEWS_LIMIT);
  }
  const lastmod = await fetchSitemapLastmod();
  return { rows, originals, lastmod, newsFallback };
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

/** Latest wire stories regardless of age (frozen-news fallback),
 *  newest first, capped at the Google News limit. */
export function latestRows(rows: FeedRow[], now: Date): FeedRow[] {
  return rows.filter((r) => r.publishedAt <= now).slice(0, NEWS_LIMIT);
}

/** Latest published originals regardless of age (frozen-news
 *  fallback); future-scheduled / future-dated ones never enter. */
export function latestOriginals(
  originals: OriginalRow[],
  now: Date,
): OriginalRow[] {
  return originals
    .filter((o) => {
      if (o.scheduledAt && o.scheduledAt > now) return false;
      return (o.publishedAt ?? o.createdAt) <= now;
    })
    .sort(
      (a, b) =>
        (b.publishedAt ?? b.createdAt).getTime() -
        (a.publishedAt ?? a.createdAt).getTime(),
    )
    .slice(0, NEWS_LIMIT);
}
