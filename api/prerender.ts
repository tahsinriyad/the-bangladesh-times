// GET /api/prerender — server-rendered HTML for crawlers and AI
// assistants (Googlebot, GPTBot, ClaudeBot, …).
//
// The portal is a JavaScript app: a crawler that does not run
// JavaScript sees the static shell — the generic front-page title
// and description, no story, no headlines. The sitemap already
// lists every story as ?story=<id>, so crawlers DO arrive at story
// URLs; this endpoint is what they get instead of the shell, via
// the Vercel routing middleware (middleware.ts), which rewrites
// non-browser fetchers to this endpoint (it runs before the
// filesystem, where the vercel.json bot-UA rewrite could never fire
// for "/" because the static shell always wins):
// the same shell, but with the story's (or section's) real title,
// description, canonical URL, Open Graph / Twitter tags and a
// NewsArticle JSON-LD block in <head>, and the headlines rendered
// as plain HTML in the body.
//
// Humans never get this page: the rewrite only fires for crawler
// user-agents, and the client removes the #prerendered block on
// mount if it ever sees one. Nothing here changes the app, the
// admin, GTM, ads or the refresh schedule. All text comes from the
// story cache (the publishers' own headlines and summaries); nothing
// is invented, and a story the admin hid or archived is never
// rendered. When BOTH databases fail, a story/front request
// answers a graceful 503 (never a 404 for an existing story) and
// the CDN serves its stale copy via stale-if-error; trust pages
// are static and always answer 200.

import { getDb } from "../deploy/db.js";
import * as schema from "../server/src/schema.js";
// The trust pages' own words (About, FAQ, Privacy, Contact, Terms,
// Disclaimer, Cookie Policy) live in client/src/pages.ts — the same
// source the app renders them from, so the prerendered copy can
// never drift from what a reader sees. pages.ts is pure data (no
// imports, no browser APIs), so it bundles cleanly into this
// serverless function.
import { PAGE_DOCS, type PageKey } from "../client/src/pages.js";
import { and, desc, eq, inArray } from "drizzle-orm";
import { siteOrigin, type VercelReq, type VercelRes } from "./_lib.js";
import { fetchPublisherBody } from "../server/src/actions.js";
import {
  ORIGINAL_ID_OFFSET,
  originalIdFromPublicId,
  storyIdFromPath,
  storyUrlFor,
} from "../server/src/story-url.js";

const ORIGIN = siteOrigin();

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/'/g, "&#39;");
}

function clamp(value: string, max: number): string {
  const text = value.trim();
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

/** Section / trust-page titles and descriptions (same words the
 *  client head manager uses in client/src/seo.ts). */
const VIEWS: Record<string, { title: string; description: string }> = {
  front: {
    title: "The Bangladesh Times - News",
    description: "Latest Bangladesh and world news — politics, business, sports, technology and breaking news, refreshed every 15 minutes, in ten languages.",
  },
  live: {
    title: "Live News Blog — Latest Updates as They Happen",
    description:
      "The Bangladesh Times live blog: the last twelve hours of news from Bangladesh and the world, timestamped and updated as new stories arrive from the wires.",
  },
  world: {
    title: "World News — International Headlines",
    description:
      "World news and international headlines from the BBC, Al Jazeera, The New York Times, The Guardian and more — gathered by The Bangladesh Times and refreshed every 15 minutes.",
  },
  bangladesh: {
    title: "Bangladesh News — Latest Headlines from Dhaka & Beyond",
    description:
      "The latest Bangladesh news: politics, society, business and sport from Prothom Alo, the Dhaka Tribune, The Daily Star and BBC Bangla, refreshed every 15 minutes.",
  },
  opinion: {
    title: "Opinion — Comment & Analysis",
    description:
      "Opinion, comment and analysis from The New York Times, the Dhaka Tribune, The Daily Star and more, gathered by The Bangladesh Times.",
  },
  business: {
    title: "Business News — Markets, Trade & the Economy",
    description:
      "Business news from Bangladesh and the world: markets, trade, banking and the economy, from the BBC, The New York Times, The Guardian and the Dhaka Tribune.",
  },
  technology: {
    title: "Technology News — Gadgets, AI & the Internet",
    description:
      "Technology news: gadgets, artificial intelligence, startups and the internet, from the BBC, The Guardian, TechCrunch, Ars Technica and Wired.",
  },
  sports: {
    title: "Sports News — Cricket, Football & More",
    description:
      "Sports news from Bangladesh and the world — cricket, football and more, from the BBC, ESPN, The Guardian and the Dhaka Tribune, refreshed every 15 minutes.",
  },
  entertainment: {
    title: "Entertainment News — Film, Music & Culture",
    description:
      "Entertainment news: film, music, television and culture from the BBC, The New York Times, The Guardian and the Dhaka Tribune's Showtime.",
  },
  health: {
    title: "Health News — Medicine & Wellbeing",
    description:
      "Health news and medical reporting from the BBC and the world's wires, gathered by The Bangladesh Times and refreshed every 15 minutes.",
  },
  science: {
    title: "Science News — Space, Climate & Discovery",
    description:
      "Science news: space, climate, the environment and new discoveries, from the BBC, The Guardian and ScienceDaily, refreshed every 15 minutes.",
  },
  bangla: {
    title: "বাংলা খবর — সর্বশেষ সংবাদ",
    description:
      "বাংলায় সর্বশেষ খবর: প্রথম আলো, বিবিসি বাংলা, আজকের পত্রিকা, সামকাল ও যুগান্তরের প্রতিবেদন — প্রতি ঘণ্টায় হালনাগাদ, দ্য বাংলাদেশ টাইমসে।",
  },
  photos: {
    title: "Photo of the Day — News in Pictures",
    description:
      "The day's news in pictures: the most-read photographed stories from Bangladesh and the world, on The Bangladesh Times.",
  },
  archive: {
    title: "News Archive — Past Editions by Date",
    description:
      "Browse The Bangladesh Times archive by date: every story the portal has gathered, day by day, from 24 named publishers (50 configured feeds).",
  },
  about: {
    title: "About The Bangladesh Times",
    description:
      "What The Bangladesh Times is: an online news portal bringing the day's reporting from 24 named publishers (50 configured feeds) together in one calm, readable front page, in ten languages. Developed by Tahsinullah Riyad. News refreshed every 15 minutes.",
  },
  faq: {
    title: "FAQ — Frequently Asked Questions | The Bangladesh Times",
    description:
      "Frequently asked questions about The Bangladesh Times: what the portal is, who developed it (Tahsinullah Riyad), how often news is updated (every 15 minutes), which ten languages it reads in, and how to subscribe to The Morning Briefing.",
  },
  privacy: {
    title: "Privacy Policy",
    description:
      "The Bangladesh Times privacy policy: what the portal stores about its readers, why, and the choices readers have.",
  },
  contact: {
    title: "Contact The Bangladesh Times",
    description:
      "Corrections, tips and questions for The Bangladesh Times — write to the team through the contact form.",
  },
  terms: {
    title: "Terms of Use",
    description:
      "The terms of use for reading and using The Bangladesh Times.",
  },
  disclaimer: {
    title: "Disclaimer",
    description:
      "The Bangladesh Times disclaimer: headlines, summaries and photographs belong to their publishers; every story links to the full report at its source.",
  },
  cookies: {
    title: "Cookie Policy",
    description:
      "The Bangladesh Times cookie policy: the portal itself sets no advertising or tracking cookies, but it loads Google Tag Manager (GTM-K4LH4MZH); language and theme preferences stay in the reader's own browser.",
  },
  sitemap: {
    title: "Sitemap — Every Page on The Bangladesh Times",
    description:
      "The sitemap for The Bangladesh Times: every news section, every trust page (About, FAQ, Privacy Policy, Terms of Use, Disclaimer, Cookie Policy, Contact) and the machine-readable sitemap files.",
  },
};

/** Trust pages with clean direct URLs (/about, /faq, …) — their
 *  canonical is the clean path, never the legacy ?page= form. */
const TRUST_PAGE_KEYS = new Set([
  "about",
  "faq",
  "privacy",
  "contact",
  "terms",
  "disclaimer",
  "cookies",
  "sitemap",
]);

type Story = {
  id: number | string;
  url: string;
  title: string;
  description: string;
  source: string;
  section: string;
  language: string;
  author: string | null;
  imageUrl: string | null;
  publishedAt: string;
  // Real last-modified time of our stored copy — articles.updated_at
  // (backfilled from fetched_at) or original_articles.updated_at.
  // Never a copy of publishedAt; null only when the row predates
  // the column (the migration backfills it, so this is defensive).
  updatedAt: string | null;
  // True for the portal's own original articles, false for wire /
  // aggregated stories — the author rule differs between the two.
  isOriginal: boolean;
  portalUrl: string;
  // The portal's own original articles carry their full text in the
  // stored body (split into paragraphs by loadStory); wire stories
  // carry null here and their paragraphs come from loadBodyParagraphs
  // (the article_bodies cache, or a live fetch of the publisher page).
  body: string[] | null;
};

/** An original article's stored body, split into paragraphs on
 *  blank lines — the same split the reader (getArticleBody) uses,
 *  so the prerendered text and the reader text can never drift. */
function originalBodyParagraphs(body: string): string[] {
  return body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

/** The story's own page — its headline URL (/news/<slug>-<id>),
 *  or null when it is not in the cache, is an original that is not
 *  published, or the admin hid/archived it. `raw` is a legacy
 *  ?story= value (an id, or original-<id>), or a headline-URL
 *  public id as a string. */
async function loadStory(
  raw: string,
): Promise<Story | null> {
  try {
    const db = getDb();
    const original = raw.match(/^original-(\d+)$/);
    if (original) {
      const rows = await db
        .select()
        .from(schema.originalArticles)
        .where(eq(schema.originalArticles.id, Number(original[1])))
        .limit(1);
      const row = rows[0];
      if (!row || row.status !== "published") return null;
      return {
        id: `original-${row.id}`,
        url: storyUrlFor(row.slug, row.title, row.id + ORIGINAL_ID_OFFSET),
        title: row.title,
        description: row.summary,
        source: "The Bangladesh Times",
        section: row.section,
        language: row.language,
        author: row.authorName,
        imageUrl: row.imageUrl,
        publishedAt: (row.publishedAt ?? row.createdAt).toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        isOriginal: true,
        portalUrl: storyUrlFor(
          row.slug,
          row.title,
          row.id + ORIGINAL_ID_OFFSET,
        ),
        body: originalBodyParagraphs(row.body),
      };
    }
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) return null;
    // A headline URL carries the original's OFFSET public id, not
    // the RSS id: map it back to the real original id first.
    const origId = originalIdFromPublicId(id);
    if (origId !== null) {
      const rows = await db
        .select()
        .from(schema.originalArticles)
        .where(eq(schema.originalArticles.id, origId))
        .limit(1);
      const row = rows[0];
      if (!row || row.status !== "published") return null;
      return {
        id: `original-${row.id}`,
        url: storyUrlFor(row.slug, row.title, row.id + ORIGINAL_ID_OFFSET),
        title: row.title,
        description: row.summary,
        source: "The Bangladesh Times",
        section: row.section,
        language: row.language,
        author: row.authorName,
        imageUrl: row.imageUrl,
        publishedAt: (row.publishedAt ?? row.createdAt).toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        isOriginal: true,
        portalUrl: storyUrlFor(
          row.slug,
          row.title,
          row.id + ORIGINAL_ID_OFFSET,
        ),
        body: originalBodyParagraphs(row.body),
      };
    }
    const rows = await db
      .select()
      .from(schema.articles)
      .where(eq(schema.articles.id, id))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    const overrides = await db
      .select()
      .from(schema.articleOverrides)
      .where(eq(schema.articleOverrides.articleId, id))
      .limit(1);
    const flag = overrides[0];
    if (flag && (flag.hidden === 1 || flag.archived === 1)) return null;
    return {
      id: row.id,
      url: row.url,
      title: row.title,
      description: row.description,
      source: row.source,
      section: row.section,
      language: row.language,
      author: row.author,
      imageUrl: row.imageUrl,
      publishedAt: row.publishedAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      isOriginal: false,
      portalUrl: storyUrlFor(storedSlug(row), row.title, row.id),
      body: null,
    };
  } catch (err) {
    // A database failure is NOT "story gone": rethrow so the handler
    // answers a graceful 503 (and the CDN serves its stale copy via
    // stale-if-error) instead of 404ing an existing story.
    throw err;
  }
}


// A failed body fetch is retried at most once per six hours per
// story — the same rule the reader (ensureOriginalBody) uses, so a
// publisher outage does not turn every crawler hit into a fresh
// fetch of a page that cannot be read.
const BODY_FAILURE_RETRY_MS = 6 * 60 * 60 * 1000;

/** The story's full body paragraphs for the prerendered page:
 *  the portal's own originals from their stored body; wire stories
 *  from the article_bodies cache the reader fills (same rows, same
 *  extraction), or — when no cached copy exists — a live fetch of
 *  the publisher's page with the reader's own extractor, cached
 *  back into article_bodies so the next crawler and the next reader
 *  both reuse it. Every paragraph is the publisher's own text, with
 *  the source attribution and the link to the source kept in the
 *  page; a page that cannot be read (paywall, blocked, failed
 *  fetch — NYT returns 403) yields no paragraphs, never invented
 *  text, and the summary + source link still render. */
async function loadBodyParagraphs(story: Story): Promise<string[]> {
  if (story.body && story.body.length > 0) return story.body;
  if (typeof story.id !== "number") return [];
  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(schema.articleBodies)
      .where(
        and(
          eq(schema.articleBodies.articleId, story.id),
          eq(schema.articleBodies.lang, story.language),
        ),
      )
      .limit(1);
    const row = rows[0];
    if (row) {
      if (row.status === "ok") {
        try {
          const parsed: unknown = JSON.parse(row.paragraphs);
          if (Array.isArray(parsed)) {
            const paras = parsed.filter(
              (p): p is string => typeof p === "string" && p.length > 0,
            );
            if (paras.length > 0) return paras;
          }
        } catch {
          /* a corrupt cached row falls through to a fresh fetch */
        }
      } else if (Date.now() - row.fetchedAt.getTime() < BODY_FAILURE_RETRY_MS) {
        return [];
      }
    }
    const fetched = await fetchPublisherBody({
      url: story.url,
      title: story.title,
      description: story.description,
      imageUrl: story.imageUrl,
    } as unknown as typeof schema.articles.$inferSelect);
    const paragraphs = fetched?.paragraphs ?? [];
    await db
      .insert(schema.articleBodies)
      .values({
        articleId: story.id,
        lang: story.language,
        paragraphs: JSON.stringify(paragraphs),
        status: paragraphs.length > 0 ? "ok" : "failed",
        fetchedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [schema.articleBodies.articleId, schema.articleBodies.lang],
        set: {
          paragraphs: JSON.stringify(paragraphs),
          status: paragraphs.length > 0 ? "ok" : "failed",
          fetchedAt: new Date(),
        },
      });
    return paragraphs;
  } catch {
    return [];
  }
}

/** A stored slug when the row carries one (originals always do; RSS
 *  rows only once the headline-URL migration lands). Undefined falls
 *  back to slugifying the headline inside storyUrlFor. */
function storedSlug(row: unknown): string | null {
  const slug = (row as { slug?: unknown } | null)?.slug;
  return typeof slug === "string" && slug.trim() ? slug : null;
}

/** The newest headlines for a section (front = every section),
 *  hidden/archived stories excluded. */
async function loadHeadlines(
  section: string | null,
  limit: number,
): Promise<Story[]> {
  try {
    const db = getDb();
    const rows = section
      ? await db
          .select()
          .from(schema.articles)
          .where(eq(schema.articles.section, section))
          .orderBy(desc(schema.articles.publishedAt))
          .limit(limit * 2)
      : await db
          .select()
          .from(schema.articles)
          .orderBy(desc(schema.articles.publishedAt))
          .limit(limit * 2);
    if (rows.length === 0) return [];
    // The hidden/archived flags live on the same rows; a hidden or
    // archived story never renders here.
    const flags = await db
      .select()
      .from(schema.articleOverrides)
      .where(
        inArray(
          schema.articleOverrides.articleId,
          rows.map((r) => r.id),
        ),
      );
    const blocked = new Set(
      flags
        .filter((f) => f.hidden === 1 || f.archived === 1)
        .map((f) => f.articleId),
    );
    return rows
      .filter((r) => !blocked.has(r.id))
      .slice(0, limit)
      .map((row) => ({
        id: row.id,
        url: row.url,
        title: row.title,
        description: row.description,
        source: row.source,
        section: row.section,
        language: row.language,
        author: row.author,
        imageUrl: row.imageUrl,
        publishedAt: row.publishedAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        isOriginal: false,
        portalUrl: storyUrlFor(storedSlug(row), row.title, row.id),
        body: null,
      }));
  } catch (err) {
    throw err;
  }
}

/** The live static shell (client/dist/index.html), fetched from the
 *  site itself with the TBT-Prerender user-agent — the routing
 *  middleware always passes that agent through, so the fetch cannot
 *  loop back into /api/prerender. Falls back to a minimal shell
 *  carrying the same head when the fetch fails — the crawler still
 *  gets title, meta and the rendered headlines. */
async function loadShell(): Promise<string> {
  try {
    // The shell is fetched from the deployment serving this
    // request (SHELL_ORIGIN, set by the Cloudflare adapter) so
    // pages.dev verification works before DNS moves; canonical
    // URLs in the page still use ORIGIN.
    const shellOrigin = process.env.SHELL_ORIGIN ?? ORIGIN;
    const res = await fetch(`${shellOrigin}/index.html`, {
      headers: {
        "user-agent": "TBT-Prerender/1.0",
        accept: "text/html",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const text = await res.text();
      if (text.includes("<title>")) return text;
    }
  } catch {
    // Fall through to the minimal shell.
  }
  return [
    "<!doctype html>",
    '<html lang="en">',
    "  <head>",
    '    <meta charset="utf-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1" />',
    "    <title>The Bangladesh Times - News</title>",
    '    <meta name="msvalidate.01" content="F7C03920990146CD83FA096759FE8CC7" />',
    '    <meta name="description" content="" />',
    `    <link rel="canonical" href="${ORIGIN}/" />`,
    // Favicon links + WebSite/Organization schema, the same signals
    // the live shell carries: this fallback is what a crawler gets
    // when the shell fetch fails, so it must still name the site and
    // point at its icon — without them Google can only show the
    // bare domain and no favicon.
    `    <link rel="icon" href="${ORIGIN}/favicon.ico" sizes="any" />`,
    `    <link rel="icon" type="image/png" sizes="48x48" href="${ORIGIN}/favicon-48x48.png" />`,
    `    <link rel="icon" type="image/png" href="${ORIGIN}/favicon.png" />`,
    '    <script type="application/ld+json">',
    '      {',
    '        "@context": "https://schema.org",',
    '        "@graph": [',
    '          {',
    '            "@type": "NewsMediaOrganization",',
    '            "@id": "https://thebangladeshtimes.asf.run/#organization",',
    '            "name": "The Bangladesh Times",',
    '            "url": "https://thebangladeshtimes.asf.run/",',
    '            "email": "info@thebangladeshtimes.asf.run",',
    '            "founder": { "@type": "Person", "name": "Tahsinullah Riyad", "jobTitle": "Founder & Editor" },',
    '            "sameAs": ["https://www.facebook.com/thebangladeshtimesglobal"],',
    '            "logo": {',
    '              "@type": "ImageObject",',
    '              "url": "https://thebangladeshtimes.asf.run/favicon.png",',
    '              "width": 512,',
    '              "height": 512',
    '            }',
    '          },',
    '          {',
    '            "@type": "WebSite",',
    '            "@id": "https://thebangladeshtimes.asf.run/#website",',
    '            "name": "The Bangladesh Times",',
    '            "url": "https://thebangladeshtimes.asf.run/",',
    '            "publisher": { "@id": "https://thebangladeshtimes.asf.run/#organization" }',
    '          }',
    '        ]',
    '      }',
    '    </script>',
    '    <meta property="og:type" content="website" />',
    '    <meta property="og:site_name" content="The Bangladesh Times" />',
    '    <meta property="og:title" content="The Bangladesh Times - News" />',
    '    <meta property="og:description" content="" />',
    `    <meta property="og:url" content="${ORIGIN}/" />`,
    `    <meta property="og:image" content="${ORIGIN}/og-image.png" />`,
    '    <meta name="twitter:card" content="summary_large_image" />',
    '    <meta name="twitter:title" content="The Bangladesh Times - News" />',
    '    <meta name="twitter:description" content="" />',
    `    <meta name="twitter:image" content="${ORIGIN}/og-image.png" />`,
    "  </head>",
    "  <body>",
    '    <div data-generated-space-root=""></div>',
    "  </body>",
    "</html>",
  ].join("\n");
}

/** Sets one <meta name|property> tag's content, or inserts the tag
 *  before </head> when the shell has no such tag. */
function setMeta(
  html: string,
  attr: "name" | "property",
  key: string,
  content: string,
): string {
  const tagRe = new RegExp(
    `<meta[^>]*${attr}="${key}"[^>]*>`,
    "i",
  );
  const found = html.match(tagRe);
  if (found) {
    const replaced = found[0].replace(
      /content="[^"]*"/i,
      `content="${escapeAttr(content)}"`,
    );
    return html.replace(found[0], replaced);
  }
  const tag = `    <meta ${attr}="${key}" content="${escapeAttr(content)}" />\n  </head>`;
  return html.replace("</head>", tag);
}

/** Title with the site-name suffix, unless the title already ends
 *  with the site name (FAQ "... | The Bangladesh Times", Contact /
 *  About "... The Bangladesh Times") — appending again produced
 *  "... | The Bangladesh Times — The Bangladesh Times" (F12). */
function fullTitle(title: string): string {
  if (title === VIEWS.front!.title) return title;
  if (/The Bangladesh Times\s*$/.test(title)) return title;
  return `${title} — The Bangladesh Times`;
}

function setTitle(html: string, title: string): string {
  const full = fullTitle(title);
  if (/<title>[^<]*<\/title>/i.test(html)) {
    return html.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(full)}</title>`);
  }
  return html.replace("</head>", `    <title>${escapeHtml(full)}</title>\n  </head>`);
}

function setCanonical(html: string, url: string): string {
  const tagRe = /<link[^>]*rel="canonical"[^>]*>/i;
  const found = html.match(tagRe);
  if (found) {
    const replaced = found[0].replace(
      /href="[^"]*"/i,
      `href="${escapeAttr(url)}"`,
    );
    return html.replace(found[0], replaced);
  }
  return html.replace(
    "</head>",
    `    <link rel="canonical" href="${escapeAttr(url)}" />\n  </head>`,
  );
}

/** Rewrites every hreflang alternate to this view's URL (each
 *  language keeps its own ?lang= code; x-default is the plain URL). */
function setHreflangs(html: string, url: string): string {
  return html.replace(
    /<link[^>]*rel="alternate"[^>]*hreflang="([^"]+)"[^>]*>/gi,
    (tag, code: string) => {
      const href =
        code === "en" || code === "x-default"
          ? url
          : `${url}${url.includes("?") ? "&" : "?"}lang=${code}`;
      return tag.replace(/href="[^"]*"/i, `href="${escapeAttr(href)}"`);
    },
  );
}

/** Absolute image URL for JSON-LD: feed images are absolute already;
 *  an original's stored image may be a site-relative path, which
 *  schema.org rejects — resolve it against the site origin. */
function absoluteImageUrl(imageUrl: string | null): string | null {
  if (!imageUrl) return null;
  if (/^https?:\/\//i.test(imageUrl)) return imageUrl;
  if (imageUrl.startsWith("/")) return `${ORIGIN}${imageUrl}`;
  return imageUrl;
}

export function storyJsonLd(story: Story, paragraphs: string[] = []): string {
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: story.title,
    description: story.description,
    datePublished: story.publishedAt,
    inLanguage: story.language,
    articleSection: story.section,
    mainEntityOfPage: story.portalUrl,
    // The site is free and open — the SWG/paywall integration was
    // explicitly cancelled by the owner, so this is always true and
    // no paywall fields are ever emitted.
    isAccessibleForFree: true,
    // Author rule: the portal's own originals are Tahsinullah
    // Riyad's (Founder & Editor — confirmed by him 2026-12-05);
    // wire/aggregated stories are the originating publisher's, never
    // his and never the wire journalist's byline as the portal's own.
    author: story.isOriginal
      ? {
          "@type": "Person",
          name: "Tahsinullah Riyad",
          jobTitle: "Founder & Editor",
        }
      : { "@type": "Organization", name: story.source },
    publisher: {
      "@type": "NewsMediaOrganization",
      "@id": `${ORIGIN}/#organization`,
      name: "The Bangladesh Times",
      url: `${ORIGIN}/`,
      sameAs: ["https://www.facebook.com/thebangladeshtimesglobal"],
      logo: {
        "@type": "ImageObject",
        url: `${ORIGIN}/favicon.png`,
        width: 512,
        height: 512,
      },
    },
  };
  // dateModified is the story's real updated value — never a copy
  // of datePublished. Omit it entirely when no updated value is
  // stored, rather than faking one.
  if (story.updatedAt) data.dateModified = story.updatedAt;
  // The full body text in the structured data, so AI assistants
  // quoting the story see the article itself, not just its
  // description. Only when paragraphs were actually read — never
  // invented, never a copy of the description.
  if (paragraphs.length > 0) data.articleBody = paragraphs.join("\n\n");
  // isBasedOn points at the original report — only wire stories
  // have one; an original IS the portal's own reporting.
  if (!story.isOriginal) data.isBasedOn = story.url;
  const image = absoluteImageUrl(story.imageUrl);
  if (image) data.image = [image];
  return `<script type="application/ld+json">\n${JSON.stringify(data)}\n    </script>\n  </head>`;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function headlineListHtml(stories: Story[]): string {
  const items = stories
    .map((s) => {
      const date = fmtDate(s.publishedAt);
      return [
        "        <li>",
        "          <article>",
        `            <h2><a href="${escapeAttr(s.portalUrl)}">${escapeHtml(s.title)}</a></h2>`,
        s.description
          ? `            <p>${escapeHtml(clamp(s.description, 240))}</p>`
          : "",
        `            <p><small>${escapeHtml(s.source)}${date ? ` · ${escapeHtml(date)}` : ""}</small></p>`,
        "          </article>",
        "        </li>",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");
  return ["      <ul>", items, "      </ul>"].join("\n");
}

/** The trust pages (?page=about, faq, privacy, contact, terms,
 *  disclaimer, cookies). Their full body text — every section, every
 *  paragraph — rendered as plain HTML, so a crawler or AI assistant
 *  that fetches the page without running JavaScript reads the real
 *  page, not just its one-sentence description. Previously this
 *  endpoint only set the trust pages' title/description and then
 *  rendered twenty headlines underneath, so the About text and the
 *  FAQ answers were invisible to anything that does not run JS. */
const TRUST_PAGES: readonly PageKey[] = [
  "about",
  "faq",
  "privacy",
  "contact",
  "terms",
  "disclaimer",
  "cookies",
  "sitemap",
];

function isTrustPage(value: string | null): value is PageKey {
  return value != null && (TRUST_PAGES as readonly string[]).includes(value);
}

function trustPageHtml(key: PageKey): string {
  const doc = PAGE_DOCS.en[key];
  const parts = [
    '      <main id="prerendered">',
    `        <h1>${escapeHtml(VIEWS[key]!.title)}</h1>`,
  ];
  if (doc.updated) {
    parts.push(`        <p><small>${escapeHtml(doc.updated)}</small></p>`);
  }
  for (const section of doc.sections) {
    parts.push(`        <h2>${escapeHtml(section.heading)}</h2>`);
    for (const paragraph of section.paragraphs) {
      parts.push(`        <p>${escapeHtml(paragraph)}</p>`);
    }
  }
  if (key === "contact") {
    // The contact section points at the on-site form; a crawler
    // reading the raw page also gets the newsroom address, which is
    // already published on the About and FAQ pages.
    parts.push(
      "        <p>You can also email the newsroom at info@thebangladeshtimes.asf.run.</p>",
    );
  }
  if (key === "sitemap") {
    // Real links, not just text: the sitemap page exists so readers
    // and crawlers can follow every part of the portal.
    const linkList = (heading: string, links: [string, string][]) =>
      [
        `        <h2>${escapeHtml(heading)}</h2>`,
        "        <ul>",
        ...links.map(
          ([label, href]) =>
            `          <li><a href="${escapeAttr(href)}">${escapeHtml(label)}</a></li>`,
        ),
        "        </ul>",
      ];
    parts.push(
      ...linkList("News sections", [
        ["Front page", `${ORIGIN}/`],
        ["Live Blog", `${ORIGIN}/?section=live`],
        ["World", `${ORIGIN}/?section=world`],
        ["Bangladesh", `${ORIGIN}/?section=bangladesh`],
        ["Opinion", `${ORIGIN}/?section=opinion`],
        ["Business", `${ORIGIN}/?section=business`],
        ["Technology", `${ORIGIN}/?section=technology`],
        ["Sports", `${ORIGIN}/?section=sports`],
        ["Entertainment", `${ORIGIN}/?section=entertainment`],
        ["Health", `${ORIGIN}/?section=health`],
        ["Science", `${ORIGIN}/?section=science`],
        ["Bangla", `${ORIGIN}/?section=bangla`],
        ["Photo of the Day", `${ORIGIN}/?section=photos`],
        ["Archive", `${ORIGIN}/?section=archive`],
      ]),
      ...linkList("About this site", [
        ["About", `${ORIGIN}/about`],
        ["FAQ", `${ORIGIN}/faq`],
        ["Privacy Policy", `${ORIGIN}/privacy`],
        ["Terms of Use", `${ORIGIN}/terms`],
        ["Disclaimer", `${ORIGIN}/disclaimer`],
        ["Cookie Policy", `${ORIGIN}/cookies`],
        ["Contact", `${ORIGIN}/contact`],
      ]),
      ...linkList("Machine-readable files", [
        ["Sitemap index", `${ORIGIN}/sitemap.xml`],
        ["Sitemap — newest stories", `${ORIGIN}/sitemap-news.xml`],
        ["Sitemap — all stories", `${ORIGIN}/sitemap-stories.xml`],
        ["Sitemap — pages", `${ORIGIN}/sitemap-pages.xml`],
        ["robots.txt", `${ORIGIN}/robots.txt`],
        ["llms.txt", `${ORIGIN}/llms.txt`],
      ]),
    );
  }
  parts.push("      </main>");
  return parts.join("\n");
}

function trustPageJsonLd(
  key: PageKey,
  title: string,
  description: string,
  canonical: string,
): string {
  if (key === "faq") {
    const data = {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: PAGE_DOCS.en.faq.sections.map((section) => ({
        "@type": "Question",
        name: section.heading,
        acceptedAnswer: {
          "@type": "Answer",
          text: section.paragraphs.join(" "),
        },
      })),
    };
    return `<script type="application/ld+json">\n${JSON.stringify(data)}\n    </script>\n  </head>`;
  }
  const data = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: title,
    description,
    url: canonical,
    inLanguage: "en",
    isPartOf: {
      "@type": "WebSite",
      name: "The Bangladesh Times",
      url: `${ORIGIN}/`,
    },
    publisher: {
      "@type": "NewsMediaOrganization",
      name: "The Bangladesh Times",
      url: `${ORIGIN}/`,
      sameAs: ["https://www.facebook.com/thebangladeshtimesglobal"],
    },
  };
  return `<script type="application/ld+json">\n${JSON.stringify(data)}\n    </script>\n  </head>`;
}

const KNOWN_SECTIONS = new Set([
  "front", "live", "world", "bangladesh", "opinion", "business",
  "technology", "sports", "entertainment", "health", "science",
  "bangla", "photos", "archive", "saved", "history",
]);

export default async function handler(req: VercelReq, res: VercelRes) {
  // F11: HEAD is answered like GET with an empty body (link
  // checkers / uptime monitors use it; it used to 405).
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("allow", "GET, HEAD");
    res.status(405).json({ ok: false, error: "Method not allowed." });
    return;
  }
  const url = new URL(req.url ?? "/", "http://localhost");
  // A story arrives as ?story=<id> (legacy link, or the /news/
  // rewrite's destination query) or as a /news/<slug>-<id> path
  // (when the rewrite passes the original path through). The
  // Routing Middleware rewrites fetcher requests to this endpoint
  // and carries the original path in ?path=, because the rewrite
  // itself would lose it.
  const pathParam = url.searchParams.get("path");
  const pathStoryId = storyIdFromPath(pathParam ?? url.pathname);
  const storyParam =
    url.searchParams.get("story") ??
    (pathStoryId != null ? String(pathStoryId) : null);
  const sectionParam = url.searchParams.get("section");
  const pageParam = url.searchParams.get("page");

  let shell = await loadShell();
  let title = VIEWS.front!.title;
  let description = VIEWS.front!.description;
  let canonical = `${ORIGIN}/`;
  let ogType = "website";
  let image: string | null = null;
  let publishedAt: string | null = null;
  let modifiedAt: string | null = null;
  let body = "";
  let jsonLd = "";

  let status = 200;
  let degraded = false;
  let emptyHeadlines = false;
  if (storyParam) {
    let story: Story | null = null;
    try {
      story = await loadStory(storyParam);
    } catch {
      // Both databases unreachable: an existing story must NEVER
      // 404 because of a database failure (2026-12-07 D1 quota
      // outage). Answer 503 + Retry-After with a graceful page;
      // the CDN serves its stale copy of this URL instead when it
      // has one (stale-if-error on the success response below).
      degraded = true;
      status = 503;
      body = [
        '      <main id="prerendered">',
        "        <h1>The Bangladesh Times</h1>",
        "        <p>This story is temporarily unavailable. Please try again in a few minutes.</p>",
        `        <p><a href="${ORIGIN}/">Read the latest news</a></p>`,
        "      </main>",
      ].join("\n");
    }
    if (degraded) {
      // body/status set above; skip story rendering.
    } else if (story) {
      title = story.title;
      description = clamp(story.description || story.title, 300);
      canonical = story.portalUrl;
      ogType = "article";
      image = story.imageUrl;
      publishedAt = story.publishedAt;
      modifiedAt = story.updatedAt;
      // The full body, so a crawler or AI assistant reads the story
      // itself — not just its headline and summary — in raw HTML.
      const paragraphs = await loadBodyParagraphs(story);
      jsonLd = storyJsonLd(story, paragraphs);
      const related = await loadHeadlines(story.section, 5).catch(
        () => [] as Story[],
      );
      const others = related.filter(
        (r) => String(r.id) !== String(story.id),
      );
      body = [
        '      <main id="prerendered">',
        `        <h1>${escapeHtml(story.title)}</h1>`,
        story.description
          ? `        <p>${escapeHtml(story.description)}</p>`
          : "",
        ...paragraphs.map((p) => `        <p>${escapeHtml(p)}</p>`),
        `        <p><small>${escapeHtml(story.source)}${publishedAt ? ` · ${escapeHtml(fmtDate(publishedAt))}` : ""}</small></p>`,
        `        <p><a href="${escapeAttr(story.url)}">Read the full report at ${escapeHtml(story.source)}</a></p>`,
        others.length > 0
          ? "        <h2>More from The Bangladesh Times</h2>\n" +
            headlineListHtml(others)
          : "",
        "      </main>",
      ]
        .filter(Boolean)
        .join("\n");
    } else {
      // Unknown, hidden or removed story: a crawler must not get a
      // 200 for a story that does not exist (soft 404) — the page
      // says plainly the story is gone, and the status says so too.
      // A real browser never reaches this endpoint (the Routing
      // Middleware passes browsers to the SPA, which shows its own
      // not-available state), so no reader experience changes.
      status = 404;
      body = [
        '      <main id="prerendered">',
        "        <h1>The Bangladesh Times</h1>",
        "        <p>This story is no longer available.</p>",
        "      </main>",
      ].join("\n");
    }
  } else if (isTrustPage(pageParam)) {
    // A trust page (?page=about, faq, …): the full page text, no
    // headlines underneath — the body IS the page. Its canonical is
    // the clean direct URL (/about, /faq, …), never the legacy
    // ?page= form — the same rule the client head manager uses.
    const view = VIEWS[pageParam] ?? VIEWS.front!;
    title = view.title;
    description = view.description;
    canonical = `${ORIGIN}/${pageParam}`;
    jsonLd = trustPageJsonLd(pageParam, title, description, canonical);
    body = trustPageHtml(pageParam);
  } else if (
    (pageParam !== null && pageParam !== "seo") ||
    (sectionParam !== null && !KNOWN_SECTIONS.has(sectionParam))
  ) {
    // F13: unknown ?section=/?page= used to render the front page
    // 200 with a bogus canonical (soft-duplicate). Answer a real
    // 404 with the front-page canonical instead. Known personal
    // sections (saved/history) and the client ?page=seo view stay
    // valid below.
    status = 404;
    body = [
      '      <main id="prerendered">',
      "        <h1>The Bangladesh Times</h1>",
      "        <p>This page could not be found.</p>",
      `        <p><a href="${ORIGIN}/">Read the latest news</a></p>`,
      "      </main>",
    ].join("\n");
  } else {
    const key = pageParam ?? sectionParam ?? "front";
    const view = VIEWS[key] ?? VIEWS.front!;
    title = view.title;
    description = view.description;
    const qs = new URLSearchParams();
    if (sectionParam) qs.set("section", sectionParam);
    // Trust pages have clean direct URLs (/about, /faq, …): the
    // canonical is the clean path, never the legacy ?page= form.
    // (The legacy form still renders the same page — the rewrite
    // destination carries ?page=, and the client rewrites the bar.)
    if (pageParam && TRUST_PAGE_KEYS.has(pageParam)) {
      canonical = `${ORIGIN}/${pageParam}`;
    } else {
      if (pageParam) qs.set("page", pageParam);
      const query = qs.toString();
      canonical = query ? `${ORIGIN}/?${query}` : `${ORIGIN}/`;
    }
    let headlines: Story[] = [];
    try {
      headlines = await loadHeadlines(
        sectionParam && !pageParam ? sectionParam : null,
        20,
      );
    } catch {
      // Database outage: 503 so the CDN serves its stale front
      // page (stale-if-error) instead of caching an empty one.
      degraded = true;
      status = 503;
    }
    if (headlines.length === 0 && !degraded) emptyHeadlines = true;
    body = [
      '      <main id="prerendered">',
      `        <h1>${escapeHtml(title)}</h1>`,
      `        <p>${escapeHtml(description)}</p>`,
      headlines.length > 0 ? headlineListHtml(headlines) : "",
      degraded
        ? "        <p>Headlines are temporarily unavailable. Please try again in a few minutes.</p>"
        : "",
      "      </main>",
    ]
      .filter(Boolean)
      .join("\n");
  }

  // Head: story/section title, description, canonical, hreflangs,
  // Open Graph / Twitter cards and (for stories) NewsArticle data.
  // The front-page title stays bare; every other view takes the
  // site name as a suffix, matching the client head manager.
  shell = title === VIEWS.front!.title
    ? shell.replace(
        /<title>[^<]*<\/title>/i,
        `<title>${escapeHtml(VIEWS.front!.title)}</title>`,
      )
    : setTitle(shell, title);
  shell = setMeta(shell, "name", "description", description);
  shell = setCanonical(shell, canonical);
  shell = setHreflangs(shell, canonical);
  shell = setMeta(shell, "property", "og:type", ogType);
  shell = setMeta(shell, "property", "og:title", fullTitle(title));
  shell = setMeta(shell, "property", "og:description", description);
  shell = setMeta(shell, "property", "og:url", canonical);
  shell = setMeta(
    shell,
    "property",
    "og:image",
    image ?? `${ORIGIN}/og-image.png`,
  );
  shell = setMeta(shell, "name", "twitter:card", "summary_large_image");
  shell = setMeta(shell, "name", "twitter:title", fullTitle(title));
  shell = setMeta(shell, "name", "twitter:description", description);
  shell = setMeta(
    shell,
    "name",
    "twitter:image",
    image ?? `${ORIGIN}/og-image.png`,
  );
  if (publishedAt) {
    shell = setMeta(shell, "property", "article:published_time", publishedAt);
  }
  if (modifiedAt) {
    shell = setMeta(shell, "property", "article:modified_time", modifiedAt);
  }
  if (jsonLd) {
    shell = shell.replace("</head>", jsonLd);
  }
  // Body: the rendered headlines go right after the app root, so
  // the raw HTML carries them; the client removes this block on
  // mount (see client/src/main.tsx).
  const rootRe = /<div\s+data-generated-space-root=""\s*><\/div>/;
  if (rootRe.test(shell)) {
    shell = shell.replace(rootRe, (m) => `${m}\n${body}`);
  } else {
    shell = shell.replace("</body>", `${body}\n  </body>`);
  }

  res.setHeader("content-type", "text/html; charset=utf-8");
  if (emptyHeadlines) {
    // An empty front/section page must NEVER be cached (the Dec 7
    // empty homepage must not pin itself on phones/CDN): no-store,
    // so the next fetch re-renders with real headlines.
    res.setHeader("Cache-Control", "no-store");
  } else if (degraded) {
    // Never cache the degraded page; Retry-After tells crawlers
    // this is temporary. The CDN answers from its stale copy of
    // the last good response for this URL when it has one.
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Retry-After", "300");
  } else if (status === 404) {
    res.setHeader("Cache-Control", "public, max-age=60, s-maxage=60");
  } else {
    // Edge-cache the good page: fresh for 5 minutes, then served
    // stale while revalidating for an hour, and — the bulletproof
    // part — served stale for up to a day if revalidation hits a
    // database outage (stale-if-error). Vary on User-Agent so a
    // cache never serves the crawler page to a human reader.
    res.setHeader(
      "Cache-Control",
      "public, max-age=300, s-maxage=300, stale-while-revalidate=3600, stale-if-error=86400",
    );
  }
  res.setHeader("Vary", "User-Agent");
  res.status(status).send(req.method === "HEAD" ? "" : shell);
}
