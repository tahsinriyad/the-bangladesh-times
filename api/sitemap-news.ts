// GET /sitemap-news.xml — the Google News sitemap. Google only
// accepts stories published in the last 2 days and at most 1,000
// URLs, so this file lists exactly that: the most recent stories
// from the last 48 hours, each with <news:news> (+ image when
// present). Older stories live in /sitemap-stories.xml as plain
// URLs with no news tags. Part of the /sitemap.xml index.
//
// The portal's OWN original articles inside the 48h window are
// included alongside the wire stories (merged, newest first,
// 1,000 cap across both) — own news belongs in every sitemap.
//
// Database failure answers 503 (never an empty 200): the CDN then
// serves its stale copy via stale-if-error, and Google retries
// instead of concluding the stories are gone.
//
// Frozen publishing (48h window empty while articles exist, e.g.
// a write-blocked database): the latest stories are served
// regardless of age with their honest publication dates and a
// shorter cache TTL — this file is never empty while articles
// exist (2026-12-08: it emptied and the empty file was cached
// max-age=900). A truly empty file (no articles at all) is
// cached only 60s.

import type { VercelReq, VercelRes } from "./_lib.js";
import {
  NEWS_LIMIT,
  SITEMAP_CACHE_CONTROL,
  SITEMAP_EMPTY_CACHE_CONTROL,
  SITEMAP_NEWS_FALLBACK_CACHE_CONTROL,
  fetchSitemapData,
  imageBlock,
  latestOriginals,
  latestRows,
  localizedUrl,
  newsOriginals,
  newsRows,
  originalLoc,
  sendSitemapUnavailable,
  storyLoc,
  xmlEscape,
} from "./_sitemap-lib.js";

type NewsEntry = {
  loc: string;
  published: Date;
  title: string;
  source: string;
  language: string;
  imageUrl: string | null;
};

export default async function handler(_req: VercelReq, res: VercelRes) {
  const now = new Date();
  let entries: NewsEntry[];
  let cacheControl = SITEMAP_CACHE_CONTROL;
  try {
    const { rows, originals, newsFallback } = await fetchSitemapData(true, "news");
    if (newsFallback) cacheControl = SITEMAP_NEWS_FALLBACK_CACHE_CONTROL;
    const wireRows = newsFallback ? latestRows(rows, now) : newsRows(rows, now);
    const ownOriginals = newsFallback
      ? latestOriginals(originals, now)
      : newsOriginals(originals, now);
    entries = [
      ...wireRows.map((row) => ({
        loc: storyLoc(row),
        published: row.publishedAt,
        title: row.title,
        source: row.source,
        language: row.language,
        imageUrl: row.imageUrl,
      })),
      ...ownOriginals.map((orig) => ({
        loc: originalLoc(orig),
        published: orig.publishedAt ?? orig.createdAt,
        title: orig.seoTitle ?? orig.title,
        source: "The Bangladesh Times",
        language: orig.language,
        imageUrl: orig.imageUrl,
      })),
    ]
      .sort((a, b) => b.published.getTime() - a.published.getTime())
      .slice(0, NEWS_LIMIT);
  } catch {
    sendSitemapUnavailable(res);
    return;
  }
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push(
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
  );
  for (const entry of entries) {
    const published = entry.published.toISOString();
    out.push("  <url>");
    out.push(`    <loc>${xmlEscape(localizedUrl(entry.loc, "en"))}</loc>`);
    out.push(`    <lastmod>${published}</lastmod>`);
    out.push("    <changefreq>never</changefreq>");
    out.push("    <priority>0.6</priority>");
    out.push("    <news:news>");
    out.push("      <news:publication>");
    out.push(
      `        <news:name>${xmlEscape(entry.source)}</news:name>`,
    );
    out.push(
      `        <news:language>${xmlEscape(entry.language)}</news:language>`,
    );
    out.push("      </news:publication>");
    out.push(`      <news:publication_date>${published}</news:publication_date>`);
    out.push(`      <news:title>${xmlEscape(entry.title)}</news:title>`);
    out.push("    </news:news>");
    out.push(...imageBlock(entry.imageUrl, entry.title));
    out.push("  </url>");
  }
  out.push("</urlset>");

  if (entries.length === 0) cacheControl = SITEMAP_EMPTY_CACHE_CONTROL;
  res.setHeader("content-type", "application/xml; charset=utf-8");
  res.setHeader("cache-control", cacheControl);
  res.status(200).send(out.join("\n"));
}
