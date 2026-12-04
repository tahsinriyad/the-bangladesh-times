// GET /sitemap-news.xml — the Google News sitemap. Google only
// accepts stories published in the last 2 days and at most 1,000
// URLs, so this file lists exactly that: the most recent stories
// from the last 48 hours, each with <news:news> (+ image when
// present). Older stories live in /sitemap-stories.xml as plain
// URLs with no news tags. Part of the /sitemap.xml index.

import type { VercelReq, VercelRes } from "./_lib.js";
import {
  fetchSitemapData,
  imageBlock,
  localizedUrl,
  newsRows,
  storyLoc,
  xmlEscape,
} from "./_sitemap-lib.js";

export default async function handler(_req: VercelReq, res: VercelRes) {
  const now = new Date();
  const { rows } = await fetchSitemapData();
  const news = newsRows(rows, now);
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push(
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
  );
  for (const row of news) {
    const path = storyLoc(row);
    const published = row.publishedAt.toISOString();
    out.push("  <url>");
    out.push(`    <loc>${xmlEscape(localizedUrl(path, "en"))}</loc>`);
    out.push(`    <lastmod>${published}</lastmod>`);
    out.push("    <changefreq>never</changefreq>");
    out.push("    <priority>0.6</priority>");
    out.push("    <news:news>");
    out.push("      <news:publication>");
    out.push(`        <news:name>${xmlEscape(row.source)}</news:name>`);
    out.push(
      `        <news:language>${xmlEscape(row.language)}</news:language>`,
    );
    out.push("      </news:publication>");
    out.push(`      <news:publication_date>${published}</news:publication_date>`);
    out.push(`      <news:title>${xmlEscape(row.title)}</news:title>`);
    out.push("    </news:news>");
    out.push(...imageBlock(row.imageUrl, row.title));
    out.push("  </url>");
  }
  out.push("</urlset>");

  res.setHeader("content-type", "application/xml; charset=utf-8");
  res.setHeader("cache-control", "public, max-age=900, s-maxage=900");
  res.status(200).send(out.join("\n"));
}
