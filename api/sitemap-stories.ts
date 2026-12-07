// GET /sitemap-stories.xml — every story that is NOT in the Google
// News file (older than 48 hours, or beyond the 1,000-URL news cap),
// as plain URLs with NO <news:news> tags, plus published original
// articles as headline URLs. Part of the /sitemap.xml index. A
// scheduled original only enters once its scheduled time passes.
// Every story URL is its headline URL (/news/<slug>-<id>).

import type { VercelReq, VercelRes } from "./_lib.js";
import {
  SITEMAP_STORIES_CACHE_CONTROL,
  fetchSitemapData,
  imageBlock,
  localizedUrl,
  originalLoc,
  plainRows,
  sendSitemapUnavailable,
  storyLoc,
  xmlEscape,
} from "./_sitemap-lib.js";

export default async function handler(_req: VercelReq, res: VercelRes) {
  const now = new Date();
  let rows, originals;
  try {
    ({ rows, originals } = await fetchSitemapData(true, "stories"));
  } catch {
    // 503, never an empty 200: CDN serves the last good file.
    sendSitemapUnavailable(res);
    return;
  }
  const plain = plainRows(rows, now);
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push(
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
  );
  for (const row of plain) {
    const path = storyLoc(row);
    const published = row.publishedAt.toISOString();
    out.push("  <url>");
    out.push(`    <loc>${xmlEscape(localizedUrl(path, "en"))}</loc>`);
    out.push(`    <lastmod>${published}</lastmod>`);
    out.push("    <changefreq>never</changefreq>");
    out.push("    <priority>0.6</priority>");
    out.push(...imageBlock(row.imageUrl, row.title));
    out.push("  </url>");
  }
  for (const orig of originals) {
    if (orig.scheduledAt && orig.scheduledAt > now) continue;
    const path = originalLoc(orig);
    const published = (orig.publishedAt ?? orig.createdAt).toISOString();
    const title = orig.seoTitle ?? orig.title;
    out.push("  <url>");
    out.push(`    <loc>${xmlEscape(localizedUrl(path, "en"))}</loc>`);
    out.push(`    <lastmod>${published}</lastmod>`);
    out.push("    <changefreq>weekly</changefreq>");
    out.push("    <priority>0.7</priority>");
    out.push(...imageBlock(orig.imageUrl, title));
    out.push("  </url>");
  }
  out.push("</urlset>");

  res.setHeader("content-type", "application/xml; charset=utf-8");
  res.setHeader("cache-control", SITEMAP_STORIES_CACHE_CONTROL);
  res.status(200).send(out.join("\n"));
}
