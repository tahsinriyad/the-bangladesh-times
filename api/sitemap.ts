// GET /sitemap.xml — a sitemap INDEX (see api/_sitemap-lib.ts for why
// the old single file was split: it was 5.6 MB with <news:news> on all
// 2,828 stories, including ones up to 12 years old, and Google Search
// Console reported it as "Couldn't fetch").
//   /sitemap-pages.xml   — the 21 views, with hreflang alternates
//   /sitemap-news.xml    — ≤1,000 stories from the last 48h, with news tags
//   /sitemap-stories.xml — every other story as a plain URL, no news tags

import type { VercelReq, VercelRes } from "./_lib.js";
import { feedHandler } from "./_feed-lib.js";
import { SITEMAP_CACHE_CONTROL,
  fetchSitemapLastmod, origin, xmlEscape } from "./_sitemap-lib.js";

export default async function handler(req: VercelReq, res: VercelRes) {
  // /feed.xml + /rss.xml rewrite here with ?feed=1 (12-function
  // Hobby limit — see api/_feed-lib.ts).
  if (new URL(req.url ?? "/", "http://localhost").searchParams.has("feed")) {
    return feedHandler(req, res);
  }
  const base = origin();
  const lastmod = await fetchSitemapLastmod();
  const children = ["sitemap-pages.xml", "sitemap-news.xml", "sitemap-stories.xml"];
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
  for (const child of children) {
    out.push("  <sitemap>");
    out.push(`    <loc>${xmlEscape(`${base}/${child}`)}</loc>`);
    if (lastmod) out.push(`    <lastmod>${lastmod}</lastmod>`);
    out.push("  </sitemap>");
  }
  out.push("</sitemapindex>");

  res.setHeader("content-type", "application/xml; charset=utf-8");
  res.setHeader("cache-control", SITEMAP_CACHE_CONTROL);
  res.status(200).send(out.join("\n"));
}
