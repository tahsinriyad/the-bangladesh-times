// GET /sitemap-pages.xml — the portal's views (front page, live blog,
// sections, trust/about/faq pages), each with hreflang alternates for
// the ten languages. Part of the /sitemap.xml index.

import type { VercelReq, VercelRes } from "./_lib.js";
import {
  VIEWS,
  SITEMAP_CACHE_CONTROL,
  fetchSitemapLastmod,
  hreflangLinks,
  localizedUrl,
  xmlEscape,
} from "./_sitemap-lib.js";

export default async function handler(_req: VercelReq, res: VercelRes) {
  const lastmod = await fetchSitemapLastmod();
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push(
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
  );
  for (const view of VIEWS) {
    out.push("  <url>");
    out.push(`    <loc>${xmlEscape(localizedUrl(view.path, "en"))}</loc>`);
    out.push(hreflangLinks(view.path));
    if (lastmod) out.push(`    <lastmod>${lastmod}</lastmod>`);
    out.push(`    <changefreq>${view.changefreq}</changefreq>`);
    out.push(`    <priority>${view.priority}</priority>`);
    out.push("  </url>");
  }
  out.push("</urlset>");

  res.setHeader("content-type", "application/xml; charset=utf-8");
  res.setHeader("cache-control", SITEMAP_CACHE_CONTROL);
  res.status(200).send(out.join("\n"));
}
