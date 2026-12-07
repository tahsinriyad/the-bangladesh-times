// RSS 2.0 feed handler for GET /feed.xml (F10), served by the
// existing api/sitemap.ts function via a ?feed=1 rewrite — a
// separate api/feed.ts would be the 13th serverless function and
// the Hobby plan caps deployments at 12 (phase-2 deploy failure,
// 2026-12-08). Underscore files are not functions. the latest ~50 stories,
// portal originals merged with wire stories newest-first. Helps
// feed readers, news directories and Google News discovery.
// Column-limited + windowed queries only; edge-cached like the
// sitemaps; DB failure answers 503 (never an empty 200 feed) so
// the CDN serves the last good copy via stale-if-error.

import { getDb } from "../deploy/db.js";
import * as schema from "../server/src/schema.js";
import { desc, eq, lte, notInArray, and } from "drizzle-orm";
import { siteOrigin, type VercelReq, type VercelRes } from "./_lib.js";
import { xmlEscape } from "./_sitemap-lib.js";
import {
  ORIGINAL_ID_OFFSET,
  storyPathFor,
} from "../server/src/story-url.js";

const FEED_LIMIT = 50;
const FEED_CACHE_CONTROL =
  "public, max-age=900, s-maxage=900, stale-while-revalidate=3600, stale-if-error=86400";

type FeedItem = {
  title: string;
  link: string;
  description: string;
  published: Date;
  source: string;
};

export async function feedHandler(req: VercelReq, res: VercelRes) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("allow", "GET, HEAD");
    res.status(405).send("Method not allowed.");
    return;
  }
  const base = siteOrigin();
  const now = new Date();
  let items: FeedItem[];
  try {
    const db = getDb();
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
      // Overrides table not applied yet: nothing hidden.
    }
    const wireConds = [
      lte(schema.articles.publishedAt, now),
      ...(hiddenIds.length > 0
        ? [notInArray(schema.articles.id, hiddenIds)]
        : []),
    ];
    const [wire, originals] = await Promise.all([
      db
        .select({
          id: schema.articles.id,
          title: schema.articles.title,
          description: schema.articles.description,
          source: schema.articles.source,
          publishedAt: schema.articles.publishedAt,
        })
        .from(schema.articles)
        .where(and(...wireConds))
        .orderBy(desc(schema.articles.publishedAt))
        .limit(FEED_LIMIT),
      db
        .select({
          id: schema.originalArticles.id,
          slug: schema.originalArticles.slug,
          title: schema.originalArticles.title,
          summary: schema.originalArticles.summary,
          scheduledAt: schema.originalArticles.scheduledAt,
          publishedAt: schema.originalArticles.publishedAt,
          createdAt: schema.originalArticles.createdAt,
        })
        .from(schema.originalArticles)
        .where(eq(schema.originalArticles.status, "published"))
        .orderBy(desc(schema.originalArticles.publishedAt))
        .limit(FEED_LIMIT),
    ]);
    items = [
      ...wire
        .filter((r) => r.title.trim() && r.source.trim())
        .map((r) => ({
          title: r.title,
          link: `${base}${storyPathFor(null, r.title, r.id)}`,
          description: r.description,
          published: r.publishedAt,
          source: r.source,
        })),
      ...originals
        .filter((o) => !o.scheduledAt || o.scheduledAt <= now)
        .map((o) => ({
          title: o.title,
          link: `${base}${storyPathFor(o.slug, o.title, o.id + ORIGINAL_ID_OFFSET)}`,
          description: o.summary,
          published: o.publishedAt ?? o.createdAt,
          source: "The Bangladesh Times",
        })),
    ]
      .filter((i) => i.published <= now)
      .sort((a, b) => b.published.getTime() - a.published.getTime())
      .slice(0, FEED_LIMIT);
  } catch {
    res.setHeader("content-type", "text/plain; charset=utf-8");
    res.setHeader("cache-control", "no-store");
    res.setHeader("retry-after", "300");
    res.status(503).send("Feed temporarily unavailable. Please retry later.");
    return;
  }
  const out: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    "    <title>The Bangladesh Times</title>",
    `    <link>${xmlEscape(base)}/</link>`,
    "    <description>Latest Bangladesh and world news from The Bangladesh Times, refreshed every 15 minutes.</description>",
    "    <language>en</language>",
    `    <atom:link href="${xmlEscape(base)}/feed.xml" rel="self" type="application/rss+xml" />`,
  ];
  if (items[0]) {
    out.push(
      `    <lastBuildDate>${items[0].published.toUTCString()}</lastBuildDate>`,
    );
  }
  for (const item of items) {
    out.push(
      "    <item>",
      `      <title>${xmlEscape(item.title)}</title>`,
      `      <link>${xmlEscape(item.link)}</link>`,
      `      <guid isPermaLink="true">${xmlEscape(item.link)}</guid>`,
      `      <description>${xmlEscape(item.description)}</description>`,
      `      <pubDate>${item.published.toUTCString()}</pubDate>`,
      `      <source>${xmlEscape(item.source)}</source>`,
      "    </item>",
    );
  }
  out.push("  </channel>", "</rss>");
  res.setHeader("content-type", "application/rss+xml; charset=utf-8");
  res.setHeader("cache-control", FEED_CACHE_CONTROL);
  res.status(200).send(req.method === "HEAD" ? "" : out.join("\n"));
}
