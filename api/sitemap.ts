// GET /sitemap.xml — served by Vercel at the site root (rewrite in
// vercel.json). Generates the same sitemap the portal's getSitemap
// action builds inside the Muse runtime — the front page, the live
// blog, every section and the trust pages, each with hreflang
// alternates for the ten languages, plus every story in the portable
// database as ?story= URLs with Google News sitemap data — but reads
// the story cache from the Turso/libSQL database (deploy/db.ts)
// instead of ctx.db, so it works on Vercel's serverless runtime.

import { getDb } from "../deploy/db.js";
import * as schema from "../server/src/schema.js";
import { desc, eq } from "drizzle-orm";
import { siteOrigin, type VercelReq, type VercelRes } from "./_lib.js";

const VIEWS: { path: string; changefreq: string; priority: string }[] = [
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
  { path: "?page=about", changefreq: "monthly", priority: "0.5" },
  { path: "?page=faq", changefreq: "monthly", priority: "0.4" },
  { path: "?page=contact", changefreq: "monthly", priority: "0.4" },
  { path: "?page=privacy", changefreq: "monthly", priority: "0.3" },
  { path: "?page=terms", changefreq: "monthly", priority: "0.3" },
  { path: "?page=disclaimer", changefreq: "monthly", priority: "0.3" },
  { path: "?page=cookies", changefreq: "monthly", priority: "0.3" },
];

const HREFLANG_CODES = [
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

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export default async function handler(_req: VercelReq, res: VercelRes) {
  const origin = siteOrigin();
  const localizedUrl = (path: string, lang: string): string => {
    if (lang === "en") return `${origin}/${path}`;
    const glue = path.includes("?") ? "&" : "?";
    return `${origin}/${path}${glue}lang=${lang}`;
  };
  const hreflangLinks = (path: string): string =>
    [
      ...HREFLANG_CODES.map(
        (code) =>
          `    <xhtml:link rel="alternate" hreflang="${code}" href="${xmlEscape(localizedUrl(path, code))}"/>`,
      ),
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${xmlEscape(localizedUrl(path, "en"))}"/>`,
    ].join("\n");

  let rows: (typeof schema.articles.$inferSelect)[] = [];
  let originals: (typeof schema.originalArticles.$inferSelect)[] = [];
  let lastmod = new Date().toISOString();
  try {
    const db = getDb();
    rows = await db
      .select()
      .from(schema.articles)
      .orderBy(desc(schema.articles.publishedAt));
    originals = await db
      .select()
      .from(schema.originalArticles)
      .where(eq(schema.originalArticles.status, "published"))
      .orderBy(desc(schema.originalArticles.publishedAt));
    const state = await db.select().from(schema.feedState);
    const last = state[0]?.lastFetchedAt;
    if (last) lastmod = last.toISOString();
  } catch {
    // Database not configured yet: the sitemap still lists every view,
    // so the deployment is crawlable from the first minute.
    rows = [];
    originals = [];
  }

  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push(
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
  );
  for (const view of VIEWS) {
    out.push("  <url>");
    out.push(`    <loc>${xmlEscape(localizedUrl(view.path, "en"))}</loc>`);
    out.push(hreflangLinks(view.path));
    out.push(`    <lastmod>${lastmod}</lastmod>`);
    out.push(`    <changefreq>${view.changefreq}</changefreq>`);
    out.push(`    <priority>${view.priority}</priority>`);
    out.push("  </url>");
  }
  for (const row of rows) {
    const path = `?story=${row.id}`;
    const published = row.publishedAt.toISOString();
    out.push("  <url>");
    out.push(`    <loc>${xmlEscape(localizedUrl(path, "en"))}</loc>`);
    out.push(hreflangLinks(path));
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
    if (row.imageUrl) {
      out.push("    <image:image>");
      out.push(`      <image:loc>${xmlEscape(row.imageUrl)}</image:loc>`);
      out.push(`      <image:caption>${xmlEscape(row.title)}</image:caption>`);
      out.push("    </image:image>");
    }
    out.push("  </url>");
  }
  // Published original articles: our own stories, as
  // ?story=original-<id> URLs. A scheduled original only enters once
  // its scheduled time passes.
  const now = new Date();
  for (const orig of originals) {
    if (orig.scheduledAt && orig.scheduledAt > now) continue;
    const path = `?story=original-${orig.id}`;
    const published = (orig.publishedAt ?? orig.createdAt).toISOString();
    const title = orig.seoTitle ?? orig.title;
    out.push("  <url>");
    out.push(`    <loc>${xmlEscape(localizedUrl(path, "en"))}</loc>`);
    out.push(hreflangLinks(path));
    out.push(`    <lastmod>${published}</lastmod>`);
    out.push("    <changefreq>weekly</changefreq>");
    out.push("    <priority>0.7</priority>");
    if (orig.imageUrl) {
      out.push("    <image:image>");
      out.push(`      <image:loc>${xmlEscape(orig.imageUrl)}</image:loc>`);
      out.push(`      <image:caption>${xmlEscape(title)}</image:caption>`);
      out.push("    </image:image>");
    }
    out.push("  </url>");
  }
  out.push("</urlset>");

  res.setHeader("content-type", "application/xml; charset=utf-8");
  res.setHeader("cache-control", "public, max-age=900, s-maxage=900");
  res.status(200).send(out.join("\n"));
}
