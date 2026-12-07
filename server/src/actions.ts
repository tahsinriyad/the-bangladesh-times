// Actions for The Bangladesh Times news portal.
//
// Stories come from the publishers' own public RSS feeds (BBC News,
// Al Jazeera, The New York Times, The Guardian, Prothom Alo, The Daily
// Star, Dhaka Tribune, BBC Bangla, DW, NPR and many more, plus Google
// News' Bangladesh editions for papers whose own feeds are unreachable),
// fetched server-side by refreshFeed, parsed, deduped by URL and cached
// in the articles table. The cache keeps everything the feeds carry —
// no day limit; it is capped only at MAX_ARTICLES so storage stays
// bounded, and stories accumulate hour by hour as the feeds expose
// them. Readers read the cache; the hourly cron schedule and the
// on-open staleness check keep it current. Opening a story also records
// it in read_history (Recently Read) via recordView. Opening a story
// also loads its full text from the publisher's own page
// (getArticleBody): the extracted paragraphs are cached in
// article_bodies, translated on demand like the headlines, and a page
// that cannot be read leaves the reader with the wire summary plus the
// source link — the portal never writes story text itself. Prayer times for Dhaka
// and Khulna come from the Aladhan API (getPrayerTimes). The Morning
// Briefing email (sendMorningBriefing) goes to newsletter subscribers
// from info@thebangladeshtimes.asf.run via Resend through the
// privileged sendBriefingEmail handler.

import { z } from "zod";
import {
  definePortalAction as defineAction,
  TranslationUnavailableError,
  type PortalCtx as Ctx,
} from "./portal-context.js";
import { and, asc, desc, eq, gte, inArray, like, lt, lte, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import * as schema from "./schema.js";
import { adminActions } from "./admin-actions.js";
import { auditLog, getSetting, getSiteMode, requireAdmin, type SiteMode } from "./admin-auth.js";
import { sanitizeAdHtml, safeAdUrl } from "./ad-sanitize.js";
import { storyPathFor, storyUrlFor } from "./story-url.js";
import { cachedRead, clearReadCache } from "./read-cache.js";
import {
  issueBotChallenge,
  verifyBotChallenge,
} from "./admin-botcheck.js";

/* ------------------------------ site modes -------------------------------- */

// Site modes (Admin → Maintenance). Stored server-side in
// admin_settings, so they apply to every visitor. Enforcement lives
// here, in the public write/fetch actions — never only in the client:
//   normal       — everything works.
//   maintenance  — public reads stay cached but no new writes or
//                  fetches; the client hides the whole public site.
//   under_attack — news stays readable, but no new feed fetching, and
//                  comments + contact messages need the site's own
//                  bot challenge (siteBotChallenge) to be accepted.
//   freeze       — the site is paused: no new fetches and no new
//                  comments, reactions, newsletter signups or contact
//                  messages; cached news stays readable, frozen.
const SITE_PAUSED = "The site is paused right now — please try again later.";

// F7 (partial, low-risk): newsletter subscribe / unsubscribe /
// update-topics / get-preferences are unauthenticated and email-only
// (the signup box UX has no account or token). A signed-token /
// double-opt-in flow is the full fix and needs an email-template +
// UX change; until then, rate-limit per IP+email in-process so one
// caller cannot mass-subscribe, mass-unsubscribe or enumerate
// addresses. 20/hour is far above any real reader's use. Per-instance
// only (serverless), so this bounds abuse, it does not eliminate it.
const newsletterHits = new Map<string, number[]>();
function checkNewsletterRate(ctx: Ctx, email: string): void {
  const key = `${ctx.clientIp ?? "unknown"}|${email.toLowerCase()}`;
  const now = Date.now();
  const recent = (newsletterHits.get(key) ?? []).filter(
    (t) => now - t < 60 * 60 * 1000,
  );
  if (recent.length >= 20) {
    throw new Error("Too many newsletter requests — please try again later.");
  }
  recent.push(now);
  if (newsletterHits.size > 4096) newsletterHits.clear();
  newsletterHits.set(key, recent);
}

async function requireWritableSite(ctx: Ctx): Promise<SiteMode> {
  const mode = await getSiteMode(ctx);
  if (mode !== "normal" && mode !== "under_attack") {
    throw new Error(SITE_PAUSED);
  }
  return mode;
}

/** In under_attack mode a comment/contact write must pass the site's
 *  own bot challenge; in normal mode no challenge is needed. */
async function requireBotCheckIfUnderAttack(
  ctx: Ctx,
  mode: SiteMode,
  args: { botChallengeToken?: string; botChallengeAnswer?: string },
): Promise<void> {
  if (mode !== "under_attack") return;
  const passed = await verifyBotChallenge(
    ctx,
    args.botChallengeToken,
    args.botChallengeAnswer,
  );
  if (!passed) {
    throw new Error(
      "Please complete the robot check before sending — the site is in Under Attack Mode.",
    );
  }
}

/* ---------------------------------- feeds --------------------------------- */

type FeedDef = {
  source: string;
  url: string;
  section: string;
  language: string;
  // Optional: refine the section from the item's own first category tag.
  categorySections?: Record<string, string>;
};

// Section feeds come before the home/top feeds so a story that appears in
// both keeps its real section when deduped by URL.
const FEEDS: FeedDef[] = [
  { source: "BBC News", url: "https://feeds.bbci.co.uk/news/world/rss.xml", section: "world", language: "en" },
  { source: "The New York Times", url: "https://rss.nytimes.com/services/xml/rss/nyt/World.xml", section: "world", language: "en" },
  { source: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml", section: "world", language: "en" },
  { source: "The New York Times", url: "https://rss.nytimes.com/services/xml/rss/nyt/Opinion.xml", section: "opinion", language: "en" },
  { source: "Dhaka Tribune", url: "https://www.dhakatribune.com/feed/opinion", section: "opinion", language: "en" },
  { source: "The Daily Star", url: "https://www.thedailystar.net/opinion/rss.xml", section: "opinion", language: "en" },
  {
    source: "Dhaka Tribune",
    url: "https://www.dhakatribune.com/feed/",
    section: "bangladesh",
    language: "en",
    categorySections: {
      sports: "sports",
      football: "sports",
      cricket: "sports",
      business: "business",
      world: "world",
      "foreign affairs": "world",
      showtime: "entertainment",
    },
  },
  { source: "The Daily Star", url: "https://www.thedailystar.net/news/bangladesh/rss.xml", section: "bangladesh", language: "en" },
  { source: "BBC News", url: "https://feeds.bbci.co.uk/news/business/rss.xml", section: "business", language: "en" },
  { source: "The New York Times", url: "https://rss.nytimes.com/services/xml/rss/nyt/Business.xml", section: "business", language: "en" },
  { source: "BBC News", url: "https://feeds.bbci.co.uk/news/technology/rss.xml", section: "technology", language: "en" },
  { source: "The New York Times", url: "https://rss.nytimes.com/services/xml/rss/nyt/Technology.xml", section: "technology", language: "en" },
  { source: "BBC News", url: "https://feeds.bbci.co.uk/sport/rss.xml", section: "sports", language: "en" },
  { source: "The New York Times", url: "https://rss.nytimes.com/services/xml/rss/nyt/Sports.xml", section: "sports", language: "en" },
  { source: "BBC News", url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml", section: "entertainment", language: "en" },
  { source: "The New York Times", url: "https://rss.nytimes.com/services/xml/rss/nyt/Arts.xml", section: "entertainment", language: "en" },
  { source: "BBC News", url: "https://feeds.bbci.co.uk/news/health/rss.xml", section: "health", language: "en" },
  { source: "BBC News", url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", section: "science", language: "en" },
  { source: "প্রথম আলো", url: "https://www.prothomalo.com/stories.rss", section: "bangla", language: "bn" },
  { source: "BBC বাংলা", url: "https://feeds.bbci.co.uk/bengali/rss.xml", section: "bangla", language: "bn" },
  { source: "BBC News", url: "https://feeds.bbci.co.uk/news/rss.xml", section: "top", language: "en" },
  { source: "The New York Times", url: "https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml", section: "top", language: "en" },
  // Expansion round (verified live 2026-12-04): more international wires.
  { source: "The Guardian", url: "https://www.theguardian.com/world/rss", section: "world", language: "en" },
  { source: "The Guardian", url: "https://www.theguardian.com/uk/rss", section: "world", language: "en" },
  { source: "The Guardian", url: "https://www.theguardian.com/us/rss", section: "world", language: "en" },
  { source: "The Guardian", url: "https://www.theguardian.com/business/rss", section: "business", language: "en" },
  { source: "The Guardian", url: "https://www.theguardian.com/technology/rss", section: "technology", language: "en" },
  { source: "The Guardian", url: "https://www.theguardian.com/sport/rss", section: "sports", language: "en" },
  { source: "The Guardian", url: "https://www.theguardian.com/culture/rss", section: "entertainment", language: "en" },
  { source: "The Guardian", url: "https://www.theguardian.com/science/rss", section: "science", language: "en" },
  { source: "NPR", url: "https://feeds.npr.org/1001/rss.xml", section: "top", language: "en" },
  { source: "DW", url: "https://rss.dw.com/rdf/rss-en-all", section: "world", language: "en" },
  { source: "The Hindu", url: "https://www.thehindu.com/news/international/feeder/default.rss", section: "world", language: "en" },
  { source: "Times of India", url: "https://timesofindia.indiatimes.com/rssfeedstopstories.cms", section: "top", language: "en" },
  // Dawn: its own RSS 403s from Vercel (Vercel egress IPs are
  // blocked by Dawn's CDN), so — like Reuters/Samakal/Jugantor —
  // its stories come through a Google News site search. Headlines
  // only, no full text: the reader fails fast to summary + source
  // link like Reuters. Each item's own <source> is "Dawn", so
  // attribution stays "Dawn". Do NOT point this back at
  // dawn.com/feeds/home — it 403s from Vercel (last error
  // "Dawn feed returned HTTP 403", 2026-12-05).
  { source: "Dawn", url: "https://news.google.com/rss/search?q=site:dawn.com&hl=en&gl=US&ceid=US:en", section: "world", language: "en" },
  { source: "Sky News", url: "https://feeds.skynews.com/feeds/rss/home.xml", section: "top", language: "en" },
  { source: "Sky News", url: "https://feeds.skynews.com/feeds/rss/world.xml", section: "world", language: "en" },
  { source: "NBC News", url: "https://feeds.nbcnews.com/nbcnews/public/world", section: "world", language: "en" },
  { source: "UN News", url: "https://news.un.org/feed/subscribe/en/news/all/rss.xml", section: "world", language: "en" },
  { source: "ESPN", url: "https://www.espn.com/espn/rss/news", section: "sports", language: "en" },
  { source: "TechCrunch", url: "https://techcrunch.com/feed/", section: "technology", language: "en" },
  { source: "Ars Technica", url: "https://feeds.arstechnica.com/arstechnica/index", section: "technology", language: "en" },
  { source: "Wired", url: "https://www.wired.com/feed/rss", section: "technology", language: "en" },
  { source: "ScienceDaily", url: "https://www.sciencedaily.com/rss/all.xml", section: "science", language: "en" },
  { source: "Channel News Asia", url: "https://www.channelnewsasia.com/api/v1/rss-outbound-feed?_format=xml", section: "world", language: "en" },
  // More Bangladeshi papers: Ajker Patrika's own feed works; Samakal and
  // Jugantor block direct RSS (403), so their stories come through
  // Google News site searches — each item's own <source> names the paper.
  { source: "আজকের পত্রিকা", url: "https://www.ajkerpatrika.com/feed", section: "bangla", language: "bn" },
  { source: "Google News", url: "https://news.google.com/rss?hl=en&gl=BD&ceid=BD:en", section: "top", language: "en" },
  { source: "Google News", url: "https://news.google.com/rss?hl=bn&gl=BD&ceid=BD:bn", section: "bangla", language: "bn" },
  // Reuters: its own RSS is bot-blocked (401 / JS challenge from a
  // server fetch), so its stories come through a Google News site
  // search, like Samakal and Jugantor below — every item's own
  // <source> is "Reuters", so attribution stays "Reuters".
  { source: "Reuters", url: "https://news.google.com/rss/search?q=site:reuters.com&hl=en&gl=US&ceid=US:en", section: "world", language: "en" },
  { source: "Google News", url: "https://news.google.com/rss/search?q=site:samakal.com&hl=bn&gl=BD&ceid=BD:bn", section: "bangla", language: "bn" },
  { source: "Google News", url: "https://news.google.com/rss/search?q=site:jugantor.com&hl=bn&gl=BD&ceid=BD:bn", section: "bangla", language: "bn" },
];

const SECTIONS = [
  "front",
  "world",
  "bangladesh",
  "opinion",
  "business",
  "technology",
  "sports",
  "entertainment",
  "health",
  "science",
  "bangla",
] as const;

const STALE_MS = 30 * 60 * 1000;
// No day limit: stories are kept as long as the cache has room. The cap
// only bounds storage — at 50,000 stories the oldest fall off.
const MAX_ARTICLES = 50000;

/* ------------------------------- RSS parsing ------------------------------ */

// A numeric entity outside the Unicode range (a typo'd or hostile feed
// can carry e.g. "&#999999999;") makes String.fromCodePoint throw, which
// used to kill the whole feed's parse; such entities decode to nothing.
function safeCodePoint(cp: number): string {
  return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff
    ? String.fromCodePoint(cp)
    : "";
}

function decodeEntitiesOnce(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      safeCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      safeCodePoint(parseInt(dec, 10)),
    )
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

// Some feeds double-encode their entities ("&amp;amp;", "&amp;nbsp;"), so
// decode in passes until the text stops changing (at most 3 passes).
function decodeEntities(input: string): string {
  let out = input;
  for (let pass = 0; pass < 3; pass++) {
    const next = decodeEntitiesOnce(out);
    if (next === out) break;
    out = next;
  }
  return out;
}

function cleanText(input: string | null): string {
  if (!input) return "";
  return decodeEntities(input)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    // Any entity spelling that survived decoding is furniture, not text.
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Topic tags arrive comma-joined with stray spaces and empty segments
// ("Living,  CNA Lifestyle , Singapore"); normalise to "A, B, C".
function normalizeTopic(topic: string | null): string | null {
  if (!topic) return null;
  const parts = topic
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  return parts.length > 0 ? parts.join(", ") : null;
}

const SUMMARY_JUNK = [
  "editor's pick",
  "googletag",
  "most viewed",
  "click to comment",
  "comments policy",
  "advertisement",
];

// Some feeds (The Daily Star) embed a whole rendered page in <description>.
// When the cleaned summary is bloated, rebuild it from the article's own
// first real paragraph instead.
function salvageDescription(
  raw: string | null,
  cleaned: string,
  title: string,
): string {
  if (!raw || cleaned.length <= 700) return cleaned.slice(0, 600);
  const paras: string[] = [];
  for (const m of raw.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)) {
    const p = cleanText(m[1] ?? "");
    const lower = p.toLowerCase();
    if (
      p.length >= 80 &&
      p.length <= 900 &&
      !SUMMARY_JUNK.some((junk) => lower.includes(junk))
    ) {
      paras.push(p);
    }
  }
  let lede = paras[0] ?? cleaned;
  // Some feeds repeat the headline as the first line of the body.
  if (title && lede.toLowerCase().startsWith(title.toLowerCase())) {
    lede = lede.slice(title.length).trim();
  }
  return lede.slice(0, 500);
}

// Dhaka Tribune summaries end with the site's "Details" read-more label —
// sometimes after an ellipsis, sometimes bare after the last sentence.
// The Guardian's end with "Continue reading..." and Ajker Patrika's with
// the Bangla word for "details" (বিস্তারিত). All three are page
// furniture, not part of the summary.
function stripFeedTail(text: string): string {
  return text
    .replace(/\.\.\.\s*Details$/, "...")
    .replace(/…\s*Details$/, "…")
    .replace(/\s+Details$/, "")
    .replace(/\s*Continue reading[.…]*$/, "")
    .replace(/\s*বিস্তারিত$/, "");
}

function tagText(block: string, tag: string): string | null {
  const match = block.match(
    new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`),
  );
  return match?.[1] ?? null;
}

function attrValue(tag: string, attr: string): string | null {
  // Feeds and publisher pages quote attributes both ways; accept
  // double or single quotes so a single-quoted url is not missed.
  const match =
    tag.match(new RegExp(`${attr}="([^"]*)"`)) ??
    tag.match(new RegExp(`${attr}='([^']*)'`));
  return match?.[1] ?? null;
}

function usableImageUrl(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  const path = url.split(/[?#]/)[0] ?? url;
  return !/\.avif$/i.test(path);
}

// Some wires expose only a small rendition of a photo whose own CDN
// serves larger renditions of the very same file at a predictable URL.
// Shown in a wide hero or card frame, the small file is upscaled several
// times over and renders soft and pixelated, so swap in the larger
// rendition of the same photo (each pattern verified live against the
// publisher's CDN — no URL is guessed):
// - BBC ichef thumbnails arrive 240px wide; the same image is served at
//   1280px wide by changing the size segment of the URL.
// - Dhaka Tribune's feed embeds its 300x300 cache crop; the same crop
//   pipeline serves a 1100x619 rendition of the same photo.
function upgradeImageUrl(url: string): string {
  return url
    .replace(
      /^(https:\/\/ichef\.bbci\.co\.uk\/(?:ace\/standard|news))\/\d+\//,
      "$1/1280/",
    )
    .replace(
      /^(https:\/\/ecdn\.dhakatribune\.net\/contents\/cache\/images)\/\d+x\d+x1\//,
      "$1/1100x619x1/",
    );
}

function extractImage(block: string): string | null {
  const candidates: { url: string; width: number }[] = [];
  for (const m of block.matchAll(/<media:content[^>]*>/g)) {
    const url = attrValue(m[0], "url");
    if (url) candidates.push({ url, width: Number(attrValue(m[0], "width") ?? 0) });
  }
  for (const m of block.matchAll(/<media:thumbnail[^>]*>/g)) {
    const url = attrValue(m[0], "url");
    if (url) candidates.push({ url, width: Number(attrValue(m[0], "width") ?? 0) });
  }
  const usable = candidates
    .map((c) => ({ ...c, url: decodeEntities(c.url) }))
    .filter((c) => usableImageUrl(c.url));
  if (usable.length > 0) {
    usable.sort((a, b) => b.width - a.width);
    const big = usable.find((c) => c.width <= 1600) ?? usable[0];
    return big ? upgradeImageUrl(big.url) : null;
  }
  // An enclosure with no type (or a type some other feed omitted)
  // is still a photo when its URL ends in an image extension.
  for (const m of block.matchAll(/<enclosure[^>]*>/g)) {
    const type = attrValue(m[0], "type") ?? "";
    const url = attrValue(m[0], "url");
    if (!url) continue;
    const decoded = decodeEntities(url);
    const looksImage = /\.(?:jpe?g|png|webp|gif)(?:[?#]|$)/i.test(
      decoded.split(/[?#]/)[0] ?? "",
    );
    if ((type.startsWith("image") || (!type && looksImage)) && usableImageUrl(decoded)) {
      return upgradeImageUrl(decoded);
    }
  }
  const body =
    tagText(block, "content:encoded") ?? tagText(block, "description") ?? "";
  const img = body.match(/<img[^>]+src=(?:"([^"]+)"|'([^']+)')/);
  if (img?.[1] ?? img?.[2]) {
    const decoded = decodeEntities((img[1] ?? img[2]) as string);
    if (usableImageUrl(decoded)) return upgradeImageUrl(decoded);
  }
  return null;
}

type ParsedItem = {
  url: string;
  title: string;
  description: string;
  author: string | null;
  imageUrl: string | null;
  topic: string | null;
  publishedAt: Date;
  // The item's own <source> element (Google News carries one per story,
  // naming the real publisher); null for ordinary feeds.
  sourceName: string | null;
};

function parseFeed(xml: string): ParsedItem[] {
  const items: ParsedItem[] = [];
  for (const match of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/g)) {
    const block = match[1];
    if (!block) continue;
    const url = cleanText(tagText(block, "link"));
    if (!url.startsWith("http")) continue;
    // Google News titles end with " - <publisher>"; the publisher is the
    // story's real source, so keep it and drop the suffix from the title.
    const sourceName = cleanText(tagText(block, "source")) || null;
    let title = cleanText(tagText(block, "title"));
    if (sourceName && title.endsWith(` - ${sourceName}`)) {
      title = title.slice(0, title.length - sourceName.length - 3).trim();
    }
    if (!title) continue;
    // Most feeds use <pubDate>; DW's RDF feed uses <dc:date> (ISO 8601)
    // and Atom-style feeds use <updated> — accept all three.
    const rawDate =
      cleanText(tagText(block, "pubDate")) ||
      cleanText(tagText(block, "dc:date")) ||
      cleanText(tagText(block, "updated"));
    const parsed = rawDate ? Date.parse(rawDate) : NaN;
    // A feed item dated in the future (clock skew or a misconfigured
    // publisher CMS) would otherwise pin itself to the top of every
    // list and show a negative age; anything beyond a small tolerance
    // is treated as published now.
    const publishedAt =
      Number.isNaN(parsed) || parsed > Date.now() + 5 * 60 * 1000
        ? new Date()
        : new Date(parsed);
    const rawDescription = tagText(block, "description");
    // Some feeds put a staffer's email in dc:creator; that is not a byline.
    const creator = cleanText(tagText(block, "dc:creator"));
    let description = stripFeedTail(
      salvageDescription(rawDescription, cleanText(rawDescription), title),
    );
    // Google News "descriptions" are just the headline repeated with the
    // publisher's name appended — and for clustered stories, a run of
    // OTHER stories' headlines after the name. Everything from the
    // publisher's name onward is that furniture: cut there, and drop
    // the whole thing when nothing beyond the headline remains.
    if (sourceName) {
      const at = description.indexOf(sourceName);
      if (at >= 0) description = description.slice(0, at).trim();
    }
    if (description === title) description = "";
    items.push({
      url,
      title,
      description,
      author: creator && !creator.includes("@") ? creator : null,
      imageUrl: extractImage(block),
      topic: normalizeTopic(cleanText(tagText(block, "category")) || null),
      publishedAt,
      sourceName,
    });
  }
  return items;
}

/* --------------------------------- helpers -------------------------------- */

const articleShape = z.object({
  id: z.number(),
  url: z.string(),
  title: z.string(),
  description: z.string(),
  source: z.string(),
  section: z.string(),
  language: z.string(),
  author: z.string().nullable(),
  imageUrl: z.string().nullable(),
  // The story's stored headline slug (null for RSS rows, which have
  // no stored slug — the client derives their headline URL from the
  // title). Originals carry their stored editorial slug, so the
  // share button and the sitemap build the same headline URL.
  slug: z.string().nullable(),
  topic: z.string().nullable(),
  publishedAt: z.string(),
  // Real last-modified time of our stored copy (articles.updated_at /
  // original_articles.updated_at) — the client's NewsArticle JSON-LD
  // uses this for dateModified, never a copy of publishedAt.
  updatedAt: z.string(),
  views: z.number(),
  bookmarked: z.boolean(),
});

const listResponse = z.object({
  articles: z.array(articleShape),
  lastUpdated: z.string().nullable(),
  total: z.number(),
});

type ArticleRow = typeof schema.articles.$inferSelect;
type ArticleOut = z.infer<typeof articleShape>;

function toArticle(row: ArticleRow, bookmarkedIds: Set<number>): ArticleOut {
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
    topic: row.topic,
    publishedAt: row.publishedAt.toISOString(),
    // C1 (Batch C): updated_at can still be NULL in the live table
    // for rows stored before migration 0021 — and the refresh
    // upsert's CASE kept a NULL there forever when the stored copy
    // was unchanged. A NULL here used to throw inside toArticle and
    // 500 the whole list window (the Bangla tab died on its
    // 22nd-newest story). Fall back to publishedAt so one bad row
    // can never take a whole list down again.
    updatedAt: (row.updatedAt ?? row.publishedAt).toISOString(),
    views: row.views,
    bookmarked: bookmarkedIds.has(row.id),
    // RSS rows have no stored slug: the client and the sitemap
    // derive the headline slug from the title instead.
    slug: null,
  };
}

/* ------------------------- admin overrides (public) ------------------------ */

// Original articles are served inside the public lists alongside RSS
// rows, but the two id spaces collide (both auto-increment from 1),
// so public original ids are offset by this much. The admin panel
// uses the real ids; only the public listArticles/search surface
// carries offset ids, and the story URL is the headline URL
// (/news/<headline-slug>-<offsetId>), so a reader link never depends
// on the offset alone.
export const ORIGINAL_ID_OFFSET = 1_000_000_000;

/** One published original article as a public list row. */
function toOriginalPublic(
  row: typeof schema.originalArticles.$inferSelect,
): ArticleOut {
  return {
    id: row.id + ORIGINAL_ID_OFFSET,
    url: storyUrlFor(row.slug, row.title, row.id + ORIGINAL_ID_OFFSET),
    title: row.title,
    description: row.summary,
    source: "The Bangladesh Times",
    section: row.section,
    language: row.language,
    author: row.authorName,
    imageUrl: row.imageUrl,
    topic: null,
    publishedAt: (row.publishedAt ?? row.createdAt).toISOString(),
    // C1 (Batch C): same NULL guard as toArticle — an original
    // stored with a NULL updated_at must not 500 its list.
    updatedAt: (row.updatedAt ?? row.publishedAt ?? row.createdAt).toISOString(),
    views: row.views,
    // Bookmarks reference RSS rows only, so an original is never
    // bookmarked in this shape.
    bookmarked: false,
    slug: row.slug,
  };
}

// C6 fix — original articles in the public lists carry offset ids
// (real id + ORIGINAL_ID_OFFSET) and their bodies, views, reactions
// and comments live in original_articles, not in the RSS `articles`
// table. Every public handler that resolves a story id must accept
// both id spaces, or an original can never be opened, counted,
// reacted to or commented on.
/** The real original-article id for a public (offset) story id, or null. */
function originalIdFromPublicId(articleId: number): number | null {
  return articleId >= ORIGINAL_ID_OFFSET
    ? articleId - ORIGINAL_ID_OFFSET
    : null;
}

/** True when the public story id names an RSS story or a published original. */
async function storyExists(ctx: Ctx, articleId: number): Promise<boolean> {
  const db = ctx.db();
  const rss = await db
    .select({ id: schema.articles.id })
    .from(schema.articles)
    .where(eq(schema.articles.id, articleId))
    .limit(1);
  if (rss[0]) return true;
  const origId = originalIdFromPublicId(articleId);
  if (origId === null) return false;
  const orig = await db
    .select({ id: schema.originalArticles.id })
    .from(schema.originalArticles)
    .where(
      and(
        eq(schema.originalArticles.id, origId),
        eq(schema.originalArticles.status, "published"),
      ),
    )
    .limit(1);
  return Boolean(orig[0]);
}

/** RSS article ids the admin panel hid or archived (article_overrides).
 *  Also returns the featured ids, which sort first in their section,
 *  and the breaking ids, which lead the breaking banner. Every public
 *  list must use this — a story the admin hid must not resurface in
 *  search, Top 5, Trending, Photos, the Archive, the Live Blog, the
 *  sitemap, or a direct ?story= link. */
async function loadPublicOverrides(ctx: Ctx): Promise<{
  hiddenIds: Set<number>;
  featuredIds: Set<number>;
  breakingIds: Set<number>;
}> {
  // Every public list reads the overrides table; it is small but the
  // poll path should not pay a query per visitor. 30s TTL: an admin
  // hide/feature takes effect within half a minute on warm instances
  // (edge-cached lists already lag by their s-maxage).
  return cachedRead("public-overrides", 30_000, () =>
    loadPublicOverridesUncached(ctx),
  );
}

async function loadPublicOverridesUncached(ctx: Ctx): Promise<{
  hiddenIds: Set<number>;
  featuredIds: Set<number>;
  breakingIds: Set<number>;
}> {
  const db = ctx.db();
  let rows: (typeof schema.articleOverrides.$inferSelect)[];
  try {
    rows = await db.select().from(schema.articleOverrides);
  } catch (err) {
    // The admin tables do not exist yet (migration 0014 not
    // applied): no overrides, so nothing is hidden or featured.
    if (err instanceof Error && /no such table/i.test(err.message)) {
      return {
        hiddenIds: new Set(),
        featuredIds: new Set(),
        breakingIds: new Set(),
      };
    }
    throw err;
  }
  const hiddenIds = new Set<number>();
  const featuredIds = new Set<number>();
  const breakingIds = new Set<number>();
  for (const row of rows) {
    if (row.hidden === 1 || row.archived === 1) hiddenIds.add(row.articleId);
    if (row.featured === 1) featuredIds.add(row.articleId);
    if (row.breaking === 1) breakingIds.add(row.articleId);
  }
  return { hiddenIds, featuredIds, breakingIds };
}

/** SQL condition excluding admin-hidden/archived RSS rows, or
 *  undefined when nothing is hidden (so the query stays unchanged). */
function hiddenExclusion(hiddenIds: Set<number>): SQL | undefined {
  return hiddenIds.size > 0
    ? notInArray(schema.articles.id, [...hiddenIds])
    : undefined;
}

/** Publishes scheduled originals whose time has come: status
 *  "scheduled" with scheduled_at <= now becomes "published" with
 *  published_at = the scheduled time. Runs on every refresh/cron
 *  call and on every public list read (via publishedOriginals and
 *  the list handlers), so a scheduled story goes live at/after its
 *  time with no admin action. The update matches only rows still
 *  "scheduled", so a second run — or two racing runs — can never
 *  publish the same story twice. Returns the number published.
 *  Frozen/paused modes publish nothing: a scheduled story whose
 *  time arrives during Freeze, Maintenance or Under Attack stays
 *  scheduled until the site is Normal again — otherwise the modes
 *  would not actually freeze the edition. */
let nextPublishDueCheckAt = 0;
async function publishDueOriginals(ctx: Ctx): Promise<number> {
  // URGENT FIX (2026-12-08, user phone showed "No stories"): this
  // sweep is a WRITE hiding inside every public READ. On a
  // write-blocked database (Turso quota freeze) the UPDATE threw,
  // the whole article list 500'd, and the front page emptied —
  // intermittently, because only the first call per cold instance
  // hit it. Rules now:
  //  1. Read first: only UPDATE when a due scheduled original
  //     actually exists (normal case = zero writes on reads).
  //  2. NEVER throw: any failure (blocked/quota/missing table/…)
  //     logs and returns 0; readers still get their articles.
  //  3. Backoff: success/no-op rechecks in 30s, failure in 5 min,
  //     so a blocked DB is not hammered per poll.
  const nowMs = Date.now();
  if (nowMs < nextPublishDueCheckAt) return 0;
  nextPublishDueCheckAt = nowMs + 30_000;
  try {
    const mode = await getSiteMode(ctx);
    if (mode !== "normal") return 0;
    const db = ctx.db();
    const now = new Date();
    const due = await db
      .select({ id: schema.originalArticles.id })
      .from(schema.originalArticles)
      .where(
        and(
          eq(schema.originalArticles.status, "scheduled"),
          lte(schema.originalArticles.scheduledAt, now),
        ),
      )
      .limit(1);
    if (due.length === 0) return 0;
    const updated = await db
      .update(schema.originalArticles)
      .set({
        status: "published",
        publishedAt: sql`coalesce(${schema.originalArticles.scheduledAt}, ${now.getTime()})`,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.originalArticles.status, "scheduled"),
          lte(schema.originalArticles.scheduledAt, now),
        ),
      )
      .returning({ id: schema.originalArticles.id });
    if (updated.length > 0) {
      // Newly published originals must appear promptly, not after
      // the published-originals cache TTL.
      clearReadCache();
    }
    return updated.length;
  } catch (err) {
    nextPublishDueCheckAt = Date.now() + 5 * 60_000;
    console.error(
      "publishDueOriginals skipped (read path must not fail):",
      err instanceof Error ? err.message.slice(0, 200) : err,
    );
    return 0;
  }
}

/** One published original by real id, or null when it is not live
 *  (missing, not published, or still scheduled for the future). */
async function liveOriginalById(
  ctx: Ctx,
  realId: number,
): Promise<typeof schema.originalArticles.$inferSelect | null> {
  const db = ctx.db();
  const now = new Date();
  try {
    const rows = await db
      .select()
      .from(schema.originalArticles)
      .where(eq(schema.originalArticles.id, realId))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    if (row.status !== "published") return null;
    if (row.scheduledAt && row.scheduledAt > now) return null;
    return row;
  } catch (err) {
    if (err instanceof Error && /no such table/i.test(err.message)) {
      return null;
    }
    throw err;
  }
}

/** SQL guard for "this original is live now": its scheduled time (if
 *  any) has passed. Published originals normally carry no
 *  scheduled_at at all (publishing clears it); the guard is the
 *  second line of defence for rows that still carry one. */
function originalDueCondition(): SQL | undefined {
  return or(
    sql`${schema.originalArticles.scheduledAt} IS NULL`,
    sql`${schema.originalArticles.scheduledAt} <= ${Date.now()}`,
  );
}

/** Published originals for the public lists: status published with
 *  no future scheduled_at. The section filter applies when one is
 *  given; source/topic filters exclude originals (they carry no
 *  publisher source or topic). Returns [] when the admin tables do
 *  not exist yet (migration 0014 not applied) so the public site
 *  keeps serving RSS instead of failing. */
async function publishedOriginals(
  ctx: Ctx,
  section: string,
): Promise<typeof schema.originalArticles.$inferSelect[]> {
  // All published originals (full bodies included) were re-read on
  // every list poll. They change only on publish/edit; 2-minute TTL.
  return cachedRead(`published-originals:${section}`, 120_000, () =>
    publishedOriginalsUncached(ctx, section),
  );
}

async function publishedOriginalsUncached(
  ctx: Ctx,
  section: string,
): Promise<typeof schema.originalArticles.$inferSelect[]> {
  // A scheduled original whose time has come goes live first, so a
  // list read is itself a publish trigger — the story appears here
  // at/after its scheduled time even if no refresh ran in between.
  await publishDueOriginals(ctx);
  const db = ctx.db();
  const now = Date.now();
  const scheduledOk = or(
    sql`${schema.originalArticles.scheduledAt} IS NULL`,
    sql`${schema.originalArticles.scheduledAt} <= ${now}`,
  );
  const conditions: SQL[] = [
    eq(schema.originalArticles.status, "published"),
  ];
  if (scheduledOk) conditions.push(scheduledOk);
  if (section !== "front") {
    conditions.push(eq(schema.originalArticles.section, section));
  }
  try {
    return await db
      .select()
      .from(schema.originalArticles)
      .where(and(...conditions))
      .orderBy(desc(schema.originalArticles.publishedAt));
  } catch (err) {
    if (err instanceof Error && /no such table/i.test(err.message)) {
      return [];
    }
    throw err;
  }
}

// C4 (Batch C): the reader's browser id (localStorage
// `tbt-client-id`, the same id reactions and comments already
// send). Saved stories and reading history are per-reader; a
// request that carries no id gets no saved flags at all, never
// another reader's.
const clientIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,128}$/, "Invalid reader id");

async function bookmarkedIdSet(
  ctx: Ctx,
  clientId?: string,
): Promise<Set<number>> {
  if (!clientId) return new Set();
  const db = ctx.db();
  const rows = await db
    .select({ articleId: schema.bookmarks.articleId })
    .from(schema.bookmarks)
    .where(eq(schema.bookmarks.clientId, clientId));
  return new Set(rows.map((r) => r.articleId));
}

/** Published originals inside a time window, for the public lists
 *  that are time-boxed (Top, Trending, Live Blog, Photos, Archive).
 *  The window uses the effective publish time — published_at, falling
 *  back to created_at when a published row somehow carries none.
 *  Publishes due scheduled originals first (same trigger as
 *  publishedOriginals). Returns the page rows plus the true count in
 *  the window, so totals stay honest. Returns empty when the admin
 *  tables do not exist yet. */
async function originalsInWindow(
  ctx: Ctx,
  opts: {
    since?: Date;
    until?: Date;
    limit: number;
    /** Rank by views then recency (Top / Trending / Photos) instead
     *  of recency (Live Blog / Archive). */
    byViews?: boolean;
    /** Only originals carrying a picture (Photos). */
    imageOnly?: boolean;
  },
): Promise<{
  rows: (typeof schema.originalArticles.$inferSelect)[];
  total: number;
}> {
  await publishDueOriginals(ctx);
  const db = ctx.db();
  const effective = sql`coalesce(${schema.originalArticles.publishedAt}, ${schema.originalArticles.createdAt})`;
  const conditions: SQL[] = [
    eq(schema.originalArticles.status, "published"),
  ];
  if (opts.since) conditions.push(gte(effective, opts.since));
  if (opts.until) conditions.push(lt(effective, opts.until));
  if (opts.imageOnly) {
    conditions.push(sql`${schema.originalArticles.imageUrl} IS NOT NULL`);
  }
  const due = originalDueCondition();
  if (due) conditions.push(due);
  const where = and(...conditions);
  try {
    const [rows, countRows] = await Promise.all([
      opts.byViews
        ? db
            .select()
            .from(schema.originalArticles)
            .where(where)
            .orderBy(
              desc(schema.originalArticles.views),
              desc(effective),
            )
            .limit(opts.limit)
        : db
            .select()
            .from(schema.originalArticles)
            .where(where)
            .orderBy(desc(effective))
            .limit(opts.limit),
      db
        .select({ n: sql<number>`count(*)` })
        .from(schema.originalArticles)
        .where(where),
    ]);
    return { rows, total: countRows[0]?.n ?? 0 };
  } catch (err) {
    if (err instanceof Error && /no such table/i.test(err.message)) {
      return { rows: [], total: 0 };
    }
    throw err;
  }
}

/** Merge an RSS page and an originals page with the same ranking
 *  every public list uses: most views first, ties by recency. */
function mergeByViews(
  rss: ArticleOut[],
  originals: ArticleOut[],
  limit: number,
): ArticleOut[] {
  return [...rss, ...originals]
    .sort((a, b) => {
      if (a.views !== b.views) return b.views - a.views;
      if (a.publishedAt !== b.publishedAt) {
        return a.publishedAt < b.publishedAt ? 1 : -1;
      }
      return b.id - a.id;
    })
    .slice(0, limit);
}

/** Merge an RSS page and an originals page newest-first. */
function mergeByRecency(
  rss: ArticleOut[],
  originals: ArticleOut[],
  limit: number,
): ArticleOut[] {
  return [...rss, ...originals]
    .sort((a, b) => {
      if (a.publishedAt !== b.publishedAt) {
        return a.publishedAt < b.publishedAt ? 1 : -1;
      }
      return b.id - a.id;
    })
    .slice(0, limit);
}

// Publisher names reach the cache with whatever casing the feed's
// <source> element used — Google News prints the same paper as both
// "SAMAKAL" and "Samakal" — so a publisher filter matches
// case-insensitively and catches every casing variant at once.
function sourceMatches(name: string): SQL {
  return sql`lower(${schema.articles.source}) = ${name.toLowerCase()}`;
}

async function lastUpdatedIso(ctx: Ctx): Promise<string | null> {
  const db = ctx.db();
  const rows = await db
    .select()
    .from(schema.feedState)
    .where(eq(schema.feedState.id, 1))
    .limit(1);
  const last = rows[0]?.lastFetchedAt;
  return last ? last.toISOString() : null;
}

async function articleCount(ctx: Ctx): Promise<number> {
  // count(*) over all articles is a full index scan in rows-read
  // terms — the Dec 7 quota burn. The total changes only on the
  // 15-minute refresh; cache it for 10 minutes.
  return cachedRead("article-count", 600_000, async () => {
    const db = ctx.db();
    const rows = await db
      .select({ n: sql<number>`count(*)` })
      .from(schema.articles);
    return rows[0]?.n ?? 0;
  });
}

/* ------------------------------ SEO files ------------------------------- */

// The portal's canonical home. Every canonical URL, Open Graph URL,
// JSON-LD identifier and sitemap entry is built on this origin; the
// reader chose thebangladeshtimes.asf.run as the site's domain. On the
// Vercel deployment the same origin is environment-overridable
// (SITE_URL, read by api/_lib.ts for the standalone functions); the
// Muse runtime always serves the canonical domain, so the constant
// stands here.
const SITE_ORIGIN = "https://thebangladeshtimes.asf.run";

// The portal's crawlable views, in sitemap order. Saved stories and
// reading history are personal views with nothing to index, so they
// are not listed (and robots.txt disallows their query forms).
const SITEMAP_VIEWS: { path: string; changefreq: string; priority: string }[] = [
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

// The ten interface languages, as hreflang codes. English is the
// default edition (no ?lang= in its URLs); every other language's URL
// carries its code, and x-default points at the default edition.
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

function localizedUrl(path: string, lang: string): string {
  // Paths arrive in both shapes: "?story=..." (no leading slash) and
  // "/news/<slug>-<id>" (leading slash). Strip one leading slash so
  // a headline path never becomes a double-slash URL.
  const clean = path.startsWith("/") ? path.slice(1) : path;
  if (lang === "en") return `${SITE_ORIGIN}/${clean}`;
  const glue = clean.includes("?") ? "&" : "?";
  return `${SITE_ORIGIN}/${clean}${glue}lang=${lang}`;
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// hreflang alternate links for one sitemap URL: one per language plus
// x-default, exactly the set the page itself declares.
function hreflangLinks(path: string): string {
  const lines = HREFLANG_CODES.map(
    (code) =>
      `    <xhtml:link rel="alternate" hreflang="${code}" href="${xmlEscape(localizedUrl(path, code))}"/>`,
  );
  lines.push(
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${xmlEscape(localizedUrl(path, "en"))}"/>`,
  );
  return lines.join("\n");
}

// Every live story in the cache goes into the sitemap — there is no
// article cap. A single urlset allows up to 50,000 URLs and the story
// cache itself is capped at 50,000 rows, so the whole archive always
// fits in one file; older stories simply carry no Google News weight
// (News sitemaps only look at the last two days) but stay listed for
// regular indexing.

// Reads a response body as text with a hard byte cap: a hostile or
// broken upstream that streams an unbounded body (a "feed" that is
// really a multi-GB file) is cut off at the cap instead of exhausting
// the worker's memory. Returns null when the cap is exceeded.
async function readBodyCapped(
  res: Response,
  maxBytes: number,
): Promise<string | null> {
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!res.body) {
    const text = await res.text();
    return text.length > maxBytes ? null : text;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

// One feed fetch with retry: HTTP 429 / 5xx and network errors back off
// exponentially (0.8s, 2s, 5s) and retry instead of failing the feed for
// the whole hour — Google News in particular rate-limits bursts, and a
// backed-off retry a few seconds later almost always succeeds. Other
// 4xx responses are not retried (the feed itself is gone or moved).
async function fetchFeedWithRetry(
  feed: FeedDef,
): Promise<{ feed: FeedDef; items: ParsedItem[] }> {
  const backoffs = [800, 2000, 5000];
  let lastError: Error = new Error("feed fetch failed");
  for (let attempt = 0; attempt <= backoffs.length; attempt++) {
    try {
      const res = await fetch(feed.url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; BangladeshTimes/1.0; RSS reader)",
          Accept: "application/rss+xml, application/xml, text/xml",
        },
        signal: AbortSignal.timeout(20000),
        redirect: "follow",
      });
      if (!res.ok) {
        const retryable = res.status === 429 || res.status >= 500;
        throw Object.assign(
          new Error(`${feed.source} feed returned HTTP ${res.status}`),
          { retryable },
        );
      }
      const xml = await readBodyCapped(res, 8_000_000);
      if (xml === null) {
        throw Object.assign(
          new Error(`${feed.source} feed exceeded the size limit`),
          { retryable: false },
        );
      }
      return { feed, items: parseFeed(xml) };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error("feed fetch failed");
      const retryable =
        (err as { retryable?: boolean }).retryable !== false;
      const delay = backoffs[attempt];
      if (!retryable || delay === undefined) break;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

async function doRefresh(ctx: Ctx): Promise<{ added: number; failedFeeds: string[] }> {
  const db = ctx.db();
  const results = await Promise.allSettled(FEEDS.map(fetchFeedWithRetry));

  // Record each feed's outcome so audits can verify which wires are
  // healthy: last success time, item count, and the latest error.
  const statusStatements: BatchItem<"sqlite">[] = [];
  const statusNow = new Date();
  results.forEach((result, i) => {
    const feed = FEEDS[i];
    if (!feed) return;
    if (result.status === "fulfilled") {
      statusStatements.push(
        db
          .insert(schema.feedStatus)
          .values({
            url: feed.url,
            source: feed.source,
            lastSuccessAt: statusNow,
            lastError: null,
            lastErrorAt: null,
            lastCount: result.value.items.length,
          })
          .onConflictDoUpdate({
            target: schema.feedStatus.url,
            set: {
              source: feed.source,
              lastSuccessAt: statusNow,
              lastError: null,
              lastErrorAt: null,
              lastCount: result.value.items.length,
            },
          }),
      );
    } else {
      const message =
        result.reason instanceof Error
          ? result.reason.message.slice(0, 200)
          : "A feed could not be read";
      statusStatements.push(
        db
          .insert(schema.feedStatus)
          .values({
            url: feed.url,
            source: feed.source,
            lastSuccessAt: null,
            lastError: message,
            lastErrorAt: statusNow,
            lastCount: 0,
          })
          .onConflictDoUpdate({
            target: schema.feedStatus.url,
            set: {
              source: feed.source,
              lastError: message,
              lastErrorAt: statusNow,
            },
          }),
      );
    }
  });
  const [firstStatus, ...restStatus] = statusStatements;
  if (firstStatus) await db.batch([firstStatus, ...restStatus]);

  const failedFeeds: string[] = [];
  const fresh: (ParsedItem & { feed: FeedDef; section: string })[] = [];
  const seen = new Set<string>();
  for (const result of results) {
    if (result.status === "fulfilled") {
      const { feed } = result.value;
      for (const item of result.value.items) {
        if (seen.has(item.url)) continue;
        seen.add(item.url);
        const mapped = item.topic
          ? feed.categorySections?.[item.topic.toLowerCase()]
          : undefined;
        fresh.push({ ...item, feed, section: mapped ?? feed.section });
      }
    } else {
      failedFeeds.push(
        result.reason instanceof Error
          ? result.reason.message.slice(0, 120)
          : "A feed could not be read",
      );
    }
  }

  // Turso bills every row scanned and every row written, monthly per
  // organisation — and the free plan blocks ALL writes once any single
  // metric is exceeded. The old code scanned the whole articles table
  // and re-upserted EVERY fetched story on every 15-minute refresh
  // (fetchedAt: now alone rewrote each row), which burned the monthly
  // write quota in ~3 days and took the site's news down in Dec 2026.
  // Now only the stories in this refresh's feed response are looked
  // up — url is UNIQUE, so these are indexed lookups, not a table
  // scan — and only new or actually-changed rows are written at all.
  // Unchanged stories cost zero writes. A publisher correcting a
  // story still flows through, because the changed fields differ.
  const existingByUrl = new Map<
    string,
    {
      title: string;
      description: string;
      author: string | null;
      imageUrl: string | null;
      topic: string | null;
      publishedAt: Date;
    }
  >();
  // D1 allows at most 100 bound parameters per statement.
  for (let i = 0; i < fresh.length; i += 90) {
    const chunk = fresh.slice(i, i + 90);
    const rows = await db
      .select({
        url: schema.articles.url,
        title: schema.articles.title,
        description: schema.articles.description,
        author: schema.articles.author,
        imageUrl: schema.articles.imageUrl,
        topic: schema.articles.topic,
        publishedAt: schema.articles.publishedAt,
      })
      .from(schema.articles)
      .where(inArray(schema.articles.url, chunk.map((c) => c.url)));
    for (const row of rows) existingByUrl.set(row.url, row);
  }
  const now = new Date();
  const newCount = fresh.filter((item) => !existingByUrl.has(item.url)).length;

  // New stories are inserted; known ones are only rewritten when
  // their content actually changed. Section and source stay with
  // whichever feed claimed the story first.
  const statements: BatchItem<"sqlite">[] = [];
  for (const item of fresh) {
    const values = {
      url: item.url,
      title: item.title.slice(0, 500),
      description: item.description,
      source: item.sourceName ?? item.feed.source,
      section: item.section,
      language: item.feed.language,
      author: item.author ? item.author.slice(0, 200) : null,
      imageUrl: item.imageUrl,
      topic: item.topic ? item.topic.slice(0, 120) : null,
      publishedAt: item.publishedAt,
      fetchedAt: now,
      updatedAt: now,
    };
    const prev = existingByUrl.get(item.url);
    if (prev) {
      const unchanged =
        prev.title === values.title &&
        prev.description === values.description &&
        (prev.author ?? null) === (values.author ?? null) &&
        (prev.imageUrl ?? null) === (values.imageUrl ?? null) &&
        (prev.topic ?? null) === (values.topic ?? null) &&
        prev.publishedAt.getTime() === values.publishedAt.getTime();
      if (unchanged) continue;
    }
    statements.push(
      db
        .insert(schema.articles)
        .values(values)
        .onConflictDoUpdate({
          target: schema.articles.url,
          set: {
            title: values.title,
            description: values.description,
            author: values.author,
            imageUrl: values.imageUrl,
            topic: values.topic,
            publishedAt: values.publishedAt,
            fetchedAt: now,
            // Bump updatedAt only when the stored copy actually
            // changed — a refresh that re-stores identical content
            // must not move dateModified. `IS NOT` is null-safe in
            // SQLite, so NULL vs text compares correctly. C1 (Batch
            // C): a NULL updatedAt is also healed to now — the old
            // CASE kept NULL forever on unchanged rows, which is how
            // the live table ended up with NULL rows that 500'd the
            // Bangla tab.
            updatedAt: sql`case when ${schema.articles.updatedAt} is null then ${now} when ${schema.articles.title} is not excluded.title or ${schema.articles.description} is not excluded.description or ${schema.articles.author} is not excluded.author or ${schema.articles.imageUrl} is not excluded.image_url or ${schema.articles.topic} is not excluded.topic then ${now} else ${schema.articles.updatedAt} end`,
          },
        }),
    );
  }

  // No retention prune: stories stay until the MAX_ARTICLES cap pushes
  // the oldest out (the cap cleanup below also removes any bookmark,
  // history and translation rows they leave behind). Stamp the time.
  statements.push(
    db
      .insert(schema.feedState)
      .values({ id: 1, lastFetchedAt: now })
      .onConflictDoUpdate({
        target: schema.feedState.id,
        set: { lastFetchedAt: now },
      }),
  );

  const [first, ...rest] = statements;
  if (first) await db.batch([first, ...rest]);

  // Cap the cache at the newest MAX_ARTICLES stories, then drop any
  // bookmark / history rows the cap left pointing at deleted stories.
  // The cap is 50,000 and the cache holds ~6,000, so these DELETEs
  // are normally no-ops — but each one still scans the whole articles
  // table on every refresh. Only run them when the count actually
  // exceeds the cap.
  if ((await articleCount(ctx)) > MAX_ARTICLES) {
    await db.run(
      sql`DELETE FROM articles WHERE id IN (
      SELECT id FROM articles ORDER BY published_at DESC LIMIT -1 OFFSET ${MAX_ARTICLES}
    )`,
    );
    await db.run(
      sql`DELETE FROM bookmarks WHERE article_id NOT IN (SELECT id FROM articles)`,
    );
    await db.run(
      sql`DELETE FROM read_history WHERE article_id NOT IN (SELECT id FROM articles)`,
    );
    await db.run(
      sql`DELETE FROM article_translations WHERE article_id NOT IN (SELECT id FROM articles)`,
    );
    await db.run(
      sql`DELETE FROM article_bodies WHERE article_id NOT IN (SELECT id FROM articles)`,
    );
  }

  // NOTE (Dec 2026, Turso quota fix): the per-refresh repair scans
  // that used to live here — re-cleaning read-more tails, Google News
  // cluster descriptions, doubly-encoded entities and small BBC /
  // Dhaka Tribune photos across the WHOLE table on every refresh —
  // are gone. They were one-time migrations for rows cached by older
  // parsers; the live data is already clean (verified: 0 tail rows,
  // 0 entity rows, 3 Google News rows), and each scan cost a full
  // table read every 15 minutes. Parse-time cleaning at ingest
  // (cleanText / stripFeedTail / upgradeImageUrl) keeps new rows
  // clean. If a future parser change ever needs a backfill again, run
  // it as a one-off script — never inside the hot refresh path.

  await preTranslateRecent(ctx);

  return { added: newCount, failedFeeds };
}

/* ------------------------------ translations ------------------------------ */

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  bn: "Bangla (Bengali)",
  hi: "Hindi",
  ur: "Urdu",
  ar: "Arabic",
  es: "Spanish",
  fr: "French",
  de: "German",
  ru: "Russian",
  zh: "Simplified Chinese",
};

// Translates the given stories' headlines, summaries and topic tags
// into `lang` with the model and caches them in article_translations;
// returns the fresh entries. Callers pass only stories that actually
// need translating.
async function translateAndCache(
  ctx: Ctx,
  lang: string,
  missing: ArticleRow[],
): Promise<
  { id: number; title: string; description: string; topic: string | null }[]
> {
  if (missing.length === 0) return [];
  const db = ctx.db();
  const target = LANGUAGE_NAMES[lang] ?? "English";
  const listing = missing
    .map(
      (r) =>
        `[id ${r.id}]\nHeadline: ${r.title}\nSummary: ${r.description || "(none)"}\nTopic: ${r.topic || "(none)"}`,
    )
    .join("\n\n");
  const result = await ctx.inference.complete(
    `Translate each news headline, summary and topic tag below into ${target}. ` +
      `Keep the meaning exact and the tone journalistic; keep person, ` +
      `place, organisation and publication names recognisable (transliterate ` +
      `them the way ${target} news media normally do). Translate every ` +
      `item, keeping its id. Where the summary is "(none)", give an empty ` +
      `summary; where the topic is "(none)", give a null topic.\n\n${listing}`,
    {
      schema: z.object({
        items: z.array(
          z.object({
            // z.coerce: the OpenRouter free model answers ids as
            // JSON strings ("1421717") — a plain z.number() rejects
            // the whole reply. Coercion accepts both forms; the
            // .int() still rejects anything that is not an id.
            id: z.coerce.number().int(),
            title: z.string(),
            description: z.string(),
            topic: z.string().nullable(),
          }),
        ),
      }),
    },
  );
  const fresh: {
    id: number;
    title: string;
    description: string;
    topic: string | null;
  }[] = [];
  const inserts: BatchItem<"sqlite">[] = [];
  for (const item of result.items) {
    const source = missing.find((r) => r.id === item.id);
    if (!source || !item.title.trim()) continue;
    const entry = {
      id: item.id,
      title: item.title.trim().slice(0, 500),
      description: (item.description ?? "").trim().slice(0, 700),
      topic: item.topic?.trim() ? item.topic.trim().slice(0, 120) : null,
    };
    fresh.push(entry);
    inserts.push(
      db
        .insert(schema.articleTranslations)
        .values({
          articleId: entry.id,
          lang,
          title: entry.title,
          description: entry.description,
          topic: entry.topic,
        })
        .onConflictDoNothing(),
    );
  }
  const [firstInsert, ...restInserts] = inserts;
  if (firstInsert) {
    try {
      await db.batch([firstInsert, ...restInserts]);
    } catch (err) {
      // Caching translations is a write inside a read: on a
      // write-blocked DB the reader still gets the fresh
      // translation, it just is not cached for next time.
      console.error(
        "translation cache write skipped:",
        err instanceof Error ? err.message.slice(0, 200) : err,
      );
    }
  }
  return fresh;
}

// The portal defaults to English and Bangla is its second language, so
// every refresh pre-translates cached stories that still lack a
// translation, both ways — Bangla stories into English, English stories
// into Bangla — newest first, so fresh news is covered promptly and
// the backfill works through the older cache over successive refreshes.
// Other languages still translate on demand via translateArticles.
//
// C5 (Batch C): this used to be unbounded — up to 1,000 passes of 96
// stories per direction per 15-minute refresh, in 4 parallel chunks,
// with split-and-retry on failure. On the previous provider's free
// tier that stampeded straight into HTTP 429, and every retry/split
// multiplied the calls exactly when the provider was rate-limiting,
// so almost nothing got translated (93/3,076 English cached) while
// the quota burned. Now:
// one bounded pass per direction per refresh (96 stories), chunks of
// 12 sent sequentially with a pause between them, no split-or-retry
// on a rate-limit — a 429 stops ALL translation work for this
// refresh and arms a 10-minute cooldown (module-level, so a warm
// serverless instance or the Muse runtime honours it; a cold start
// is still bounded by the per-refresh cap). A non-429 failure still
// splits an oversized batch once, as before.
const PRETRANSLATE_PER_DIRECTION = 48;
const PRETRANSLATE_CHUNK = 12;
const PRETRANSLATE_CHUNK_DELAY_MS = 1500;
const PRETRANSLATE_COOLDOWN_MS = 10 * 60 * 1000;
let preTranslateCooldownUntil = 0;

function isRateLimitError(err: unknown): boolean {
  return (
    err instanceof Error && /429|rate.?limit/i.test(err.message)
  );
}

async function preTranslateRecent(ctx: Ctx): Promise<void> {
  // No translation provider on this deployment: there is nothing
  // to pre-translate, and attempting every batch would only burn
  // the refresh on retries that can never succeed. Stories stay
  // in their original language and the next refresh retries
  // nothing — the admin Health page reports not_configured with
  // the exact variable to add.
  if (!ctx.inference.configured) return;
  if (Date.now() < preTranslateCooldownUntil) return;
  const db = ctx.db();
  const directions = [
    ["bn", "en"],
    ["en", "bn"],
  ] as const;
  for (const [from, to] of directions) {
    // Only recent stories are pre-translated: the front page shows
    // the last few days, and older stories translate on demand when a
    // reader opens them (translateArticles). Bounding the window keeps
    // the per-refresh scan and the translation writes small — the
    // unbounded version pre-translated the whole backlog on every
    // refresh, which helped burn the monthly Turso quota in Dec 2026.
    const rows = await db
      .select()
      .from(schema.articles)
      .where(
        and(
          eq(schema.articles.language, from),
          gte(
            schema.articles.publishedAt,
            new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
          ),
          sql`${schema.articles.id} NOT IN (SELECT article_id FROM article_translations WHERE lang = ${to})`,
        ),
      )
      .orderBy(desc(schema.articles.publishedAt))
      .limit(PRETRANSLATE_PER_DIRECTION);
    if (rows.length === 0) continue;
    const chunks: ArticleRow[][] = [];
    for (let i = 0; i < rows.length; i += PRETRANSLATE_CHUNK) {
      chunks.push(rows.slice(i, i + PRETRANSLATE_CHUNK));
    }
    // Sequential, with a pause between chunks: a burst of parallel
    // calls is what trips the provider's per-minute limit.
    // A batch can fail because the model's answer overflows (long
    // summaries, many stories) or because the inference channel
    // rate-limits bursts. Split an oversized batch in half and retry
    // the halves — recursively — so one oversized batch never costs
    // the whole direction; a small batch gets one retry after a
    // pause before the failure is surfaced, logged and deferred.
    // A rate-limit is never split or retried: it stops this
    // direction (and the other one — see below) for this refresh.
    const attempt = async (chunk: ArticleRow[]): Promise<boolean> => {
      try {
        await translateAndCache(ctx, to, chunk);
        return true;
      } catch (err) {
        if (isRateLimitError(err)) return false;
        if (chunk.length > 6) {
          const mid = Math.ceil(chunk.length / 2);
          const first = await attempt(chunk.slice(0, mid));
          if (!first) return false;
          return attempt(chunk.slice(mid));
        }
        await new Promise((resolve) => setTimeout(resolve, 2000));
        try {
          await translateAndCache(ctx, to, chunk);
          return true;
        } catch (retryErr) {
          if (isRateLimitError(retryErr)) return false;
          console.error(
            `preTranslate ${from}->${to} batch failed; will retry next refresh:`,
            retryErr,
          );
          return true;
        }
      }
    };
    let rateLimited = false;
    for (const chunk of chunks) {
      const ok = await attempt(chunk);
      if (!ok) {
        // Rate-limited: arm the cooldown and stop everything — the
        // other direction would hit the same limit.
        preTranslateCooldownUntil = Date.now() + PRETRANSLATE_COOLDOWN_MS;
        console.error(
          `preTranslate ${from}->${to} rate-limited; translation paused for ${PRETRANSLATE_COOLDOWN_MS / 60000} minutes.`,
        );
        rateLimited = true;
        break;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, PRETRANSLATE_CHUNK_DELAY_MS),
      );
    }
    if (rateLimited) return;
  }
}

/* ---------------------------- full article text --------------------------- */

// The reader shows the FULL story, not just the wire summary: the first
// time a story is opened, its publisher page is fetched server-side and
// the article's own paragraphs are extracted and cached in
// article_bodies. Nothing is written, summarised or paraphrased by the
// portal — every paragraph shown is the publisher's own text, taken
// from the page the story's link points to. A page that cannot be read
// (paywall, script-only shell, blocked or failed fetch) caches a
// "failed" row instead, and the reader falls back to the wire summary
// plus the prominent link to the story at its source. When the reader's
// language differs from the story's, the extracted body is translated
// once by the model and cached under that language, like the headline
// translations — a failed translation is never cached, so the next
// open retries it.

const BODY_MIN_PARAGRAPHS = 3;
const BODY_MIN_CHARS = 700;
const BODY_MAX_PARAGRAPHS = 150;
const BODY_MAX_CHARS = 60000;
// A failed fetch is retried at most once per six hours per story, so a
// publisher outage does not turn every open into a fresh fetch.
const BODY_FAILURE_RETRY_MS = 6 * 60 * 60 * 1000;

// Strong page-furniture signals: a paragraph carrying one of these is a
// sign-up box, share prompt or legal footer, not story text.
const BODY_JUNK = [
  "sign up for",
  "sign up to",
  "subscribe now",
  "all rights reserved",
  "we use cookies",
  "accept all cookies",
  "download our app",
  "share this article",
  // C6 (Batch C): caption and paywall lines that used to survive as
  // the reader's first paragraph — a photo caption, a "continue
  // reading" gate or a subscriber-only notice is page furniture,
  // not the story's lede.
  "image caption",
  "photo caption",
  "to continue reading",
  "subscribe to read",
  "sign in to read",
  "this article is for subscribers",
  "already a subscriber",
];

// A leading paragraph that is a media prompt, a credit line or a
// sign-in gate ("Watch:", "Listen:", "Photo by …", "Sign in …") is
// page furniture even when it is long enough to pass the length
// filter — strip such lines from the FRONT of the story only, so a
// genuine lede further down is never touched.
const LEADING_JUNK = /^(watch|listen|image|photo|picture|video)\s*[:\-–—]/i;
const LEADING_GATE = /^(sign in|log in|subscribe)\b/i;

// Splits an HTML-bearing body (some publishers embed the story as
// <p>-marked HTML inside their structured data) into cleaned
// paragraphs; a plain-text body splits on its line breaks instead.
function paragraphsFromBodyText(decoded: string): string[] {
  const chunks = [...decoded.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/gi)];
  if (chunks.length > 0) {
    return chunks.map((m) => cleanText(m[1] ?? ""));
  }
  return decoded
    .split(/\n+/)
    .map((s) => cleanText(s))
    .filter((s) => s.length > 0);
}

// Many publishers embed the complete story in a JSON-LD block's
// articleBody field — the cleanest possible source: the publisher's own
// structured text, with no page furniture around it.
function bodyFromJsonLd(html: string): string[] | null {
  for (const m of html.matchAll(
    /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    let data: unknown;
    try {
      data = JSON.parse((m[1] ?? "").trim());
    } catch {
      continue;
    }
    const queue: unknown[] = Array.isArray(data) ? [...data] : [data];
    while (queue.length > 0) {
      const node = queue.shift();
      if (!node || typeof node !== "object") continue;
      const record = node as Record<string, unknown>;
      const graph = record["@graph"];
      if (Array.isArray(graph)) queue.push(...graph);
      const body = record["articleBody"];
      if (typeof body === "string" && body.trim().length >= BODY_MIN_CHARS) {
        const paras = paragraphsFromBodyText(decodeEntities(body)).filter(
          (p) => p.length >= 30,
        );
        if (paras.length >= 2) return paras;
      }
    }
  }
  return null;
}

// Publishers wrap the story in one of a small set of containers —
// the class/id/name markers below cover the wires this portal
// reads (BBC, Al Jazeera, NYT, Guardian, Reuters, Prothom Alo,
// Daily Star, Dhaka Tribune, BBC Bangla and the rest), each of which
// names its body container some variant of article/story/post/
// entry/content-body. A candidate matches when its opening tag
// carries one of these markers in class, id, itemprop or
// data-gu-name / name attributes.
const BODY_CONTAINER_MARKERS =
  /(article[-_ ]?body|articlebody|story[-_ ]?body|story[-_ ]?content|post[-_ ]?content|entry[-_ ]?content|content[-_ ]?body|article[-_ ]?content|story[-_ ]?text|field[-_ ]?body|main[-_ ]?content|article__body|story__body|wysiwyg)/i;

// Image paths that are never the story's lead photo: site chrome,
// logos, icons, avatars and tracking pixels.
const NON_LEAD_IMAGE = /(logo|icon|avatar|sprite|pixel|1x1|blank|placeholder|favicon)/i;

// <p> texts of one HTML scope, cleaned.
function extractParagraphsFromScope(scope: string): string[] {
  return [...scope.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/gi)].map((m) =>
    cleanText(m[1] ?? ""),
  );
}

// Leaf-<div> texts of one scope: a div whose text holds no nested
// <div>, so a paragraph is not counted once per ancestor as well as
// itself. Some Bangla wires put each paragraph in its own <div>
// instead of a <p>; this is their fallback.
function extractDivParagraphs(scope: string): string[] {
  const out: string[] = [];
  for (const m of scope.matchAll(
    /<div(?:\s[^>]*)?>((?:(?!<div[\s>])[\s\S])*?)<\/div>/gi,
  )) {
    const text = cleanText(m[1] ?? "");
    if (text.length >= 80 && text.includes(" ")) out.push(text);
  }
  return out;
}

// How much story-like paragraph text a candidate holds: the score
// a container is judged by. Raw HTML length is not used —
// related-story blocks are link-heavy and long but carry little
// <p> text.
function scoreParagraphs(paras: string[], title: string): number {
  let total = 0;
  const titleLower = title.trim().toLowerCase();
  for (const p of paras) {
    if (p.length < 40) continue;
    const lower = p.toLowerCase();
    if (titleLower && lower === titleLower) continue;
    if (/^(read more|also read|related|advertisement)\b/.test(lower)) continue;
    if (BODY_JUNK.some((junk) => lower.includes(junk))) continue;
    total += p.length;
  }
  return total;
}

// Extracts the story's paragraphs from a publisher page: the JSON-LD
// body when the publisher provides one, otherwise the <p> text of
// the best-scoring body container — a named container
// (itemprop="articleBody", a class/id marker above, the NYT
// section[name="articleBody"], the Guardian data-gu-name="body"),
// else the <article> block with the most paragraph text, else the
// whole page — with scripts, styles and comments stripped first.
// Furniture paragraphs, duplicates and the repeated headline are
// dropped, and the result is capped so one page cannot flood the
// cache. Returns [] when nothing on the page reads as the story —
// the caller then reports the story unavailable instead of
// inventing text.
function extractBodyParagraphs(html: string, title: string): string[] {
  let raw = bodyFromJsonLd(html);
  if (!raw) {
    const work = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<aside[\s>][\s\S]*?<\/aside>/gi, " ")
      .replace(/<(?:nav|footer)[\s>][\s\S]*?<\/(?:nav|footer)>/gi, " ");
    // Candidate containers: named body containers first, then
    // <article> blocks. The whole page is only a last resort.
    const candidates: string[] = [];
    for (const m of work.matchAll(
      /<(?:div|section|article|main)[^>]*(?:itemprop="articleBody"|data-gu-name="body"|name="articleBody")[^>]*>([\s\S]*?)<\/(?:div|section|article|main)>/gi,
    )) {
      if (m[1]) candidates.push(m[1]);
    }
    for (const m of work.matchAll(
      /<(?:div|section|article|main)[^>]*(?:class|id)="([^"]*)"[^>]*>([\s\S]*?)<\/(?:div|section|article|main)>/gi,
    )) {
      if (m[2] && BODY_CONTAINER_MARKERS.test(m[1] ?? "")) {
        candidates.push(m[2]);
      }
    }
    for (const m of work.matchAll(
      /<article(?:\s[^>]*)?>([\s\S]*?)<\/article>/gi,
    )) {
      if (m[1]) candidates.push(m[1]);
    }
    let best: string[] | null = null;
    let bestScore = 0;
    for (const scope of candidates) {
      const paras = extractParagraphsFromScope(scope);
      const score = scoreParagraphs(paras, title);
      if (score > bestScore) {
        bestScore = score;
        best = paras;
      }
      // A <div>-per-paragraph page scores ~0 on <p> text: try its
      // leaf divs before moving on to a weaker container.
      if (score < BODY_MIN_CHARS) {
        const divParas = extractDivParagraphs(scope);
        const divScore = scoreParagraphs(divParas, title);
        if (divScore > bestScore) {
          bestScore = divScore;
          best = divParas;
        }
      }
    }
    if (best && bestScore >= BODY_MIN_CHARS) {
      raw = best;
    } else {
      // No container read as the story: fall back to the whole
      // page's paragraphs (the junk filter below still applies).
      raw = extractParagraphsFromScope(work);
      if (scoreParagraphs(raw, title) < BODY_MIN_CHARS) {
        const divParas = extractDivParagraphs(work);
        if (scoreParagraphs(divParas, title) > scoreParagraphs(raw, title)) {
          raw = divParas;
        }
      }
    }
  }
  const seen = new Set<string>();
  const paras: string[] = [];
  let total = 0;
  const titleLower = title.trim().toLowerCase();
  for (const p of raw) {
    if (p.length < 40) continue;
    const lower = p.toLowerCase();
    if (titleLower && lower === titleLower) continue;
    if (/^(read more|also read|related|advertisement)\b/.test(lower)) continue;
    if (BODY_JUNK.some((junk) => lower.includes(junk))) continue;
    if (seen.has(lower)) continue;
    seen.add(lower);
    paras.push(p);
    total += p.length;
    if (paras.length >= BODY_MAX_PARAGRAPHS || total >= BODY_MAX_CHARS) break;
  }
  // Publisher pages end the story with a cluster of links to other
  // stories ("More on this story" headlines): short lines with no
  // sentence-ending punctuation. A run of two or more such lines at
  // the very end is page furniture, not story text, and is dropped;
  // a single short closing line stays — genuine sign-offs and final
  // quotes can look exactly like that.
  const headlineLike = (p: string) =>
    p.length < 80 && !/[.!?।…"')\]]$/.test(p.trim());
  let end = paras.length;
  while (end > 0 && headlineLike(paras[end - 1] ?? "")) end--;
  if (paras.length - end >= 2) paras.length = end;
  // C6 (Batch C): strip media-prompt / credit / sign-in lines from
  // the front — a caption or "Watch:" line that survived the filters
  // must not open the story. Only the front is stripped, and at
  // least one paragraph always stays.
  while (
    paras.length > 1 &&
    (LEADING_JUNK.test(paras[0] ?? "") || LEADING_GATE.test(paras[0] ?? ""))
  ) {
    paras.shift();
  }
  return paras;
}

// The story's lead photo from its own page, for stories whose feed
// carried no image (most non-BBC wires): the page's og:image first,
// then twitter:image, then the first usable <img> inside the story
// body (the lead photo, not site chrome — logos, icons, avatars and
// tracking pixels are excluded). Relative URLs are resolved against
// the article URL. Returns null when the page carries no usable
// photo — the reader then shows no photo instead of a broken-image
// icon, and the story's image stays null.
function extractPageImage(html: string, articleUrl: string): string | null {
  const resolve = (src: string): string | null => {
    try {
      const abs = new URL(src, articleUrl).toString();
      return usableImageUrl(abs) ? abs : null;
    } catch {
      return null;
    }
  };
  for (const m of html.matchAll(
    /<meta[^>]+property=["']og:image["'][^>]*>/gi,
  )) {
    const content = attrValue(m[0], "content");
    if (content) {
      const url = resolve(decodeEntities(content));
      if (url) return upgradeImageUrl(url);
    }
  }
  for (const m of html.matchAll(
    /<meta[^>]+(?:name|property)=["']twitter:image["'][^>]*>/gi,
  )) {
    const content = attrValue(m[0], "content");
    if (content) {
      const url = resolve(decodeEntities(content));
      if (url) return upgradeImageUrl(url);
    }
  }
  const work = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
  const scopes: string[] = [];
  for (const m of work.matchAll(
    /<(?:div|section|article|main)[^>]*(?:itemprop="articleBody"|data-gu-name="body"|name="articleBody")[^>]*>([\s\S]*?)<\/(?:div|section|article|main)>/gi,
  )) {
    if (m[1]) scopes.push(m[1]);
  }
  for (const m of work.matchAll(
    /<(?:div|section|article|main)[^>]*(?:class|id)="([^"]*)"[^>]*>([\s\S]*?)<\/(?:div|section|article|main)>/gi,
  )) {
    if (m[2] && BODY_CONTAINER_MARKERS.test(m[1] ?? "")) scopes.push(m[2]);
  }
  for (const m of work.matchAll(/<article(?:\s[^>]*)?>([\s\S]*?)<\/article>/gi)) {
    if (m[1]) scopes.push(m[1]);
  }
  scopes.push(work);
  for (const scope of scopes) {
    for (const m of scope.matchAll(/<img[^>]+>/gi)) {
      const tag = m[0];
      const src =
        attrValue(tag, "src") ?? attrValue(tag, "data-src") ?? null;
      if (!src) continue;
      if (NON_LEAD_IMAGE.test(src)) continue;
      const url = resolve(decodeEntities(src));
      if (url) return upgradeImageUrl(url);
    }
  }
  return null;
}

// Story URLs come from feed data, which the portal does not control:
// a compromised or hostile feed could point an item at an internal
// address (cloud metadata, localhost services) and have the server
// fetch it. Only public http(s) URLs are fetched — literal private,
// loopback, link-local and reserved hosts are refused, and the final
// URL after redirects is checked again so a public page cannot bounce
// the fetch inside. (Hostname-based checks cannot defeat DNS
// rebinding on their own; refusing literal internal hosts plus the
// redirect re-check closes the practical paths.)
function isFetchableArticleUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return false;
  if (host === "localhost" || host.endsWith(".localhost")) return false;
  if (host === "::1" || host === "[::1]" || host === "0.0.0.0") return false;
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 169 && b === 254) return false;
    if (a >= 224) return false;
  }
  return true;
}

// Fetches one publisher page and extracts its story paragraphs plus
// its lead photo (og:image / first body image — see
// extractPageImage). Returns null whenever the page cannot be read or
// what comes back is not clearly the full story (too few paragraphs,
// or no longer than the wire summary the portal already has) — the
// caller then caches the failure and the reader shows the summary
// plus the source link. A page that reads but carries no usable
// photo still returns its paragraphs, with imageUrl null.
export async function fetchPublisherBody(
  article: ArticleRow,
): Promise<{ paragraphs: string[]; imageUrl: string | null } | null> {
  if (!isFetchableArticleUrl(article.url)) return null;
  // C6 (Batch C): Google News redirect URLs (Reuters/Samakal arrive
  // via Google News RSS) never expose the publisher over plain HTTP
  // — verified live: the 302 points back at news.google.com itself
  // and the returned page is a 600 KB JavaScript shell (title
  // "Google News", no article text, no publisher link anywhere in
  // the static HTML). The real link only appears after JavaScript
  // runs, which the server-side fetch cannot do. Fetching it can
  // never yield the story, so skip it outright — the reader falls
  // back to the wire summary plus the source link, as designed.
  if (/^https?:\/\/news\.google\.com\//i.test(article.url)) return null;
  const CHROME_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
  const FIREFOX_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0";
  const fetchOnce = async (ua: string) => {
    const res = await fetch(article.url, {
      headers: {
        "User-Agent": ua,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9,bn;q=0.8",
      },
      signal: AbortSignal.timeout(20000),
      redirect: "follow",
    });
    return res;
  };
  try {
    let res = await fetchOnce(CHROME_UA);
    // Some publishers refuse the first user-agent with 403/429 but
    // serve the same page to another ordinary browser: one retry
    // with a different desktop browser before giving up.
    if (res.status === 403 || res.status === 429) {
      try {
        res = await fetchOnce(FIREFOX_UA);
      } catch {
        return null;
      }
    }
    if (!res.ok) return null;
    if (res.url && res.url !== article.url && !isFetchableArticleUrl(res.url)) {
      return null;
    }
    const type = res.headers.get("content-type") ?? "";
    if (type && !type.includes("html")) return null;
    const html = await readBodyCapped(res, 4_000_000);
    if (html === null) return null;
    if (html.length < 2000) return null;
    const paras = extractBodyParagraphs(html, article.title);
    const total = paras.reduce((sum, p) => sum + p.length, 0);
    if (paras.length < BODY_MIN_PARAGRAPHS || total < BODY_MIN_CHARS) {
      return null;
    }
    if (article.description && total <= article.description.length) {
      return null;
    }
    return { paragraphs: paras, imageUrl: extractPageImage(html, article.url) };
  } catch {
    return null;
  }
}

type BodyRow = typeof schema.articleBodies.$inferSelect;

async function getBodyRow(
  ctx: Ctx,
  articleId: number,
  lang: string,
): Promise<BodyRow | null> {
  const db = ctx.db();
  const rows = await db
    .select()
    .from(schema.articleBodies)
    .where(
      and(
        eq(schema.articleBodies.articleId, articleId),
        eq(schema.articleBodies.lang, lang),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

function parseBodyParagraphs(row: BodyRow): string[] {
  try {
    const parsed: unknown = JSON.parse(row.paragraphs);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is string => typeof p === "string" && p.length > 0,
    );
  } catch {
    return [];
  }
}

async function storeBodyRow(
  ctx: Ctx,
  articleId: number,
  lang: string,
  paragraphs: string[],
  status: "ok" | "failed",
): Promise<void> {
  const db = ctx.db();
  const values = {
    articleId,
    lang,
    paragraphs: JSON.stringify(paragraphs),
    status,
    fetchedAt: new Date(),
  };
  try {
    await db
      .insert(schema.articleBodies)
      .values(values)
      .onConflictDoUpdate({
        target: [schema.articleBodies.articleId, schema.articleBodies.lang],
        set: {
          paragraphs: values.paragraphs,
          status: values.status,
          fetchedAt: values.fetchedAt,
        },
      });
  } catch (err) {
    // Body-cache write inside a read: never fail the reader on a
    // write-blocked DB; the fetched paragraphs are still returned.
    console.error(
      "article body cache write skipped:",
      err instanceof Error ? err.message.slice(0, 200) : err,
    );
  }
}

// Concurrent opens of the same story share one fetch / translation
// instead of each starting its own.
const bodyWorkInFlight = new Map<string, Promise<string[] | null>>();

function dedupeBodyWork(
  key: string,
  work: () => Promise<string[] | null>,
): Promise<string[] | null> {
  const existing = bodyWorkInFlight.get(key);
  if (existing) return existing;
  const promise = work().finally(() => {
    bodyWorkInFlight.delete(key);
  });
  bodyWorkInFlight.set(key, promise);
  return promise;
}

// The story's full text in its own language: the cached extraction
// when there is one, otherwise a fresh fetch of the publisher page
// (a cached failure is honoured for six hours before one retry).
async function ensureOriginalBody(
  ctx: Ctx,
  article: ArticleRow,
): Promise<string[] | null> {
  const row = await getBodyRow(ctx, article.id, article.language);
  if (row?.status === "ok") {
    const paras = parseBodyParagraphs(row);
    if (paras.length > 0) return paras;
  }
  if (
    row?.status === "failed" &&
    Date.now() - row.fetchedAt.getTime() < BODY_FAILURE_RETRY_MS
  ) {
    return null;
  }
  return dedupeBodyWork(`body:${article.id}`, async () => {
    const fetched = await fetchPublisherBody(article);
    const paras = fetched?.paragraphs ?? null;
    await storeBodyRow(
      ctx,
      article.id,
      article.language,
      paras ?? [],
      paras ? "ok" : "failed",
    );
    // A story whose feed carried no photo gets its lead photo from
    // the page it was just read from (og:image / first body image),
    // so the card, the reader and the briefing stop showing it
    // photo-less after one open. Only fills a missing photo — never
    // overwrites the feed's own image.
    if (paras && fetched?.imageUrl && !article.imageUrl) {
      try {
        await ctx
          .db()
          .update(schema.articles)
          .set({ imageUrl: fetched.imageUrl })
          .where(eq(schema.articles.id, article.id));
      } catch {
        // The backfill is a bonus, not the read: a failed update
        // must never fail the reader.
      }
    }
    return paras;
  });
}

// Translates an extracted body into the reader's language, paragraph
// by paragraph in bounded chunks, and caches it under that language.
// Returns null when any chunk comes back incomplete — a partial body
// is never cached or shown as if it were the whole story.
async function translateBodyAndCache(
  ctx: Ctx,
  article: ArticleRow,
  targetLang: string,
  paragraphs: string[],
): Promise<string[] | null> {
  const target = LANGUAGE_NAMES[targetLang] ?? "English";
  const chunks: string[][] = [];
  let current: string[] = [];
  let size = 0;
  for (const p of paragraphs) {
    if (current.length > 0 && size + p.length > 3500) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(p);
    size += p.length;
  }
  if (current.length > 0) chunks.push(current);
  const translated: string[] = [];
  for (const chunk of chunks) {
    const listing = chunk.map((p, i) => `[p ${i}]\n${p}`).join("\n\n");
    const result = await ctx.inference.complete(
      `Translate each paragraph of this news article into ${target}. ` +
        `Keep the meaning exact and the tone journalistic; keep person, ` +
        `place, organisation and publication names recognisable ` +
        `(transliterate them the way ${target} news media normally do). ` +
        `Translate every paragraph, keeping its index, and change ` +
        `nothing else.\n\n${listing}`,
      {
        schema: z.object({
          items: z.array(
            // z.coerce: like translateAndCache's id above, the model
            // may answer the index as a JSON string ("0").
            z.object({ index: z.coerce.number().int(), text: z.string() }),
          ),
        }),
      },
    );
    const byIndex = new Map(
      result.items.map((it) => [it.index, it.text.trim()]),
    );
    for (let i = 0; i < chunk.length; i++) {
      const text = byIndex.get(i);
      if (!text) return null;
      translated.push(text);
    }
  }
  await storeBodyRow(ctx, article.id, targetLang, translated, "ok");
  return translated;
}

const articleBodyResponse = z.object({
  status: z.enum(["ok", "unavailable"]),
  paragraphs: z.array(z.string()),
  // C7 (Batch C): the language the paragraphs are actually in. When
  // a translation could not be produced the body falls back to the
  // story's original words instead of emptying the reader — the
  // reader shows this, so a Bangla reader is never silently handed
  // an English body as if it were Bangla.
  bodyLanguage: z.string(),
  related: z.array(articleShape),
});

/* --------------------------------- weather -------------------------------- */

// Current conditions for the two cities the reader cares about, from the
// Open-Meteo forecast API (no key required). Cached in module state for
// 15 minutes so the strip costs at most a few fetches per hour per worker.
const WEATHER_CITIES = [
  { name: "Dhaka", latitude: 23.8103, longitude: 90.4125 },
  { name: "Khulna", latitude: 22.8456, longitude: 89.5403 },
] as const;

const WEATHER_TTL_MS = 15 * 60 * 1000;

type CityWeather = {
  city: string;
  temperatureC: number;
  condition: string;
  humidity: number;
  windKph: number;
  observedAt: string;
};

let weatherCache: { at: number; cities: CityWeather[] } | null = null;

// WMO weather codes (Open-Meteo `weather_code`) → short reader-facing label.
function weatherCondition(code: number): string {
  if (code === 0) return "Clear sky";
  if (code === 1) return "Mainly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Fog";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Rain showers";
  if (code === 85 || code === 86) return "Snow showers";
  if (code >= 95) return "Thunderstorm";
  return "—";
}

async function fetchWeather(): Promise<CityWeather[]> {
  if (weatherCache && Date.now() - weatherCache.at < WEATHER_TTL_MS) {
    return weatherCache.cities;
  }
  const results = await Promise.allSettled(
    WEATHER_CITIES.map(async (city) => {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${city.latitude}` +
        `&longitude=${city.longitude}` +
        `&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m` +
        `&timezone=Asia%2FDhaka`;
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(`Open-Meteo returned HTTP ${res.status}`);
      const data = (await res.json()) as {
        current?: {
          time?: string;
          temperature_2m?: number;
          weather_code?: number;
          relative_humidity_2m?: number;
          wind_speed_10m?: number;
        };
      };
      const current = data.current;
      if (
        !current ||
        typeof current.temperature_2m !== "number" ||
        typeof current.weather_code !== "number"
      ) {
        throw new Error("Open-Meteo response was missing current conditions");
      }
      const out: CityWeather = {
        city: city.name,
        temperatureC: Math.round(current.temperature_2m),
        condition: weatherCondition(current.weather_code),
        humidity: Math.round(current.relative_humidity_2m ?? 0),
        windKph: Math.round(current.wind_speed_10m ?? 0),
        observedAt: current.time ?? new Date().toISOString(),
      };
      return out;
    }),
  );
  const cities = results
    .filter(
      (r): r is PromiseFulfilledResult<CityWeather> => r.status === "fulfilled",
    )
    .map((r) => r.value);
  if (cities.length > 0) {
    weatherCache = { at: Date.now(), cities };
  }
  return cities;
}

/* ------------------------------ prayer times ------------------------------ */

// Today's five daily prayer times for Dhaka and Khulna from the Aladhan API
// (no key required), computed for the cities' coordinates with method 1
// (University of Islamic Sciences, Karachi — the convention used across
// Bangladesh) and school=1 (Hanafi), which is the juristic school followed
// in Bangladesh: it puts Dhaka Asr at 3:35 PM where the Shafi'i default
// would read ~2:51 PM. Each city's times are also converted to UTC for
// readers abroad. Cached in module state per Dhaka calendar day; the
// strip simply does not render when the service is unreachable.
const PRAYER_CITIES = [
  { name: "Dhaka", latitude: 23.8103, longitude: 90.4125 },
  { name: "Khulna", latitude: 22.8456, longitude: 89.5403 },
] as const;

type PrayerSet = {
  fajr: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
};

// Each city carries its times twice: in Dhaka time (Asia/Dhaka, UTC+6 —
// both cities keep Bangladesh time) and converted to UTC, the
// international reference, so readers abroad can place them at a glance.
type CityPrayers = PrayerSet & {
  city: string;
  utc: PrayerSet;
};

// "05:06" in Asia/Dhaka (UTC+6, no daylight saving) → the same instant
// in UTC, "23:06" the previous day.
function dhakaToUtc(hhmm: string): string {
  const [hRaw = "0", mRaw = "0"] = hhmm.split(":");
  const total = Number(hRaw) * 60 + Number(mRaw) - 6 * 60;
  if (Number.isNaN(total)) return hhmm;
  const wrapped = ((total % 1440) + 1440) % 1440;
  const hh = String(Math.floor(wrapped / 60)).padStart(2, "0");
  const mm = String(wrapped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

let prayerCache: { dayKey: string; cities: CityPrayers[]; hijriDate: string | null } | null =
  null;

function dhakaDayKey(now: Date): string {
  // en-CA gives YYYY-MM-DD; the API wants DD-MM-YYYY.
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const [y = "", m = "", d = ""] = ymd.split("-");
  return `${d}-${m}-${y}`;
}

async function fetchPrayerTimes(): Promise<{
  cities: CityPrayers[];
  hijriDate: string | null;
}> {
  const dayKey = dhakaDayKey(new Date());
  if (prayerCache && prayerCache.dayKey === dayKey) {
    return { cities: prayerCache.cities, hijriDate: prayerCache.hijriDate };
  }
  const results = await Promise.allSettled(
    PRAYER_CITIES.map(async (city) => {
      const url =
        `https://api.aladhan.com/v1/timings/${dayKey}` +
        `?latitude=${city.latitude}&longitude=${city.longitude}&method=1&school=1`;
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(`Aladhan returned HTTP ${res.status}`);
      const data = (await res.json()) as {
        data?: {
          timings?: Record<string, string>;
          date?: {
            hijri?: {
              date?: string;
              day?: string;
              month?: { en?: string };
              year?: string;
            };
          };
        };
      };
      const t = data.data?.timings;
      const clean = (v: string | undefined) => (v ?? "").split(" ")[0] ?? "";
      if (!t || !clean(t.Fajr) || !clean(t.Maghrib)) {
        throw new Error("Aladhan response was missing prayer timings");
      }
      // "24 Jumada al-Akhirah 1448" — day, month name, year (the client
      // appends "AH"); fall back to the API's DD-MM-YYYY string.
      const hijri = data.data?.date?.hijri;
      const hijriLabel =
        hijri?.day && hijri?.month?.en && hijri?.year
          ? `${hijri.day} ${hijri.month.en} ${hijri.year}`
          : (hijri?.date ?? null);
      const local: PrayerSet = {
        fajr: clean(t.Fajr),
        dhuhr: clean(t.Dhuhr),
        asr: clean(t.Asr),
        maghrib: clean(t.Maghrib),
        isha: clean(t.Isha),
      };
      const out: CityPrayers & { hijri: string | null } = {
        city: city.name,
        ...local,
        utc: {
          fajr: dhakaToUtc(local.fajr),
          dhuhr: dhakaToUtc(local.dhuhr),
          asr: dhakaToUtc(local.asr),
          maghrib: dhakaToUtc(local.maghrib),
          isha: dhakaToUtc(local.isha),
        },
        hijri: hijriLabel,
      };
      return out;
    }),
  );
  const fulfilled = results
    .filter(
      (r): r is PromiseFulfilledResult<CityPrayers & { hijri: string | null }> =>
        r.status === "fulfilled",
    )
    .map((r) => r.value);
  const cities: CityPrayers[] = fulfilled.map(({ hijri: _hijri, ...rest }) => rest);
  const hijriDate = fulfilled[0]?.hijri ?? null;
  if (cities.length > 0) {
    prayerCache = { dayKey, cities, hijriDate };
  }
  return { cities, hijriDate };
}

/* --------------------------------- markets -------------------------------- */

// The markets ticker: USD/BDT from ExchangeRate-API's free endpoint, the
// international gold spot price from gold-api.com, and the DSEX broad index
// read from the Dhaka Stock Exchange's own index page (its level and
// previous close are server-rendered there). Each figure is independent —
// a source that fails simply drops out of the ticker. Cached 15 minutes.
const MARKETS_TTL_MS = 15 * 60 * 1000;

type Markets = {
  usdBdt: number | null;
  goldUsdPerOz: number | null;
  dsexLevel: number | null;
  dsexChangePct: number | null;
  asOf: string;
};

let marketsCache: { at: number; data: Markets } | null = null;

async function fetchUsdBdt(): Promise<number> {
  const res = await fetch("https://open.er-api.com/v6/latest/USD", {
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`ExchangeRate-API returned HTTP ${res.status}`);
  const data = (await res.json()) as { rates?: { BDT?: number } };
  const rate = data.rates?.BDT;
  if (typeof rate !== "number" || rate <= 0) {
    throw new Error("ExchangeRate-API response was missing the BDT rate");
  }
  return rate;
}

async function fetchGoldUsd(): Promise<number> {
  const res = await fetch("https://api.gold-api.com/price/XAU", {
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`gold-api.com returned HTTP ${res.status}`);
  const data = (await res.json()) as { price?: number };
  if (typeof data.price !== "number" || data.price <= 0) {
    throw new Error("gold-api.com response was missing the gold price");
  }
  return data.price;
}

async function fetchDsex(): Promise<{ level: number; changePct: number | null }> {
  const res = await fetch("https://www.dse.com.bd/indices/DSEX", {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
      Accept: "text/html",
    },
    signal: AbortSignal.timeout(15000),
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`DSE returned HTTP ${res.status}`);
  const html = await readBodyCapped(res, 2_000_000);
  if (html === null) throw new Error("DSE page exceeded the size limit");
  const parseNum = (raw: string) => Number(raw.replace(/,/g, ""));
  const h1At = html.indexOf(">DSEX</h1>");
  const levelMatch =
    h1At >= 0
      ? html.slice(h1At, h1At + 900).match(/>([\d,]+\.\d+)</)
      : null;
  const level = levelMatch?.[1] ? parseNum(levelMatch[1]) : NaN;
  if (!Number.isFinite(level) || level <= 0) {
    throw new Error("DSE page did not carry a readable DSEX level");
  }
  const prevMatch = html.match(/Prev close<\/div><div[^>]*>([\d,]+\.\d+)</);
  const prev = prevMatch?.[1] ? parseNum(prevMatch[1]) : NaN;
  const changePct =
    Number.isFinite(prev) && prev > 0
      ? ((level - prev) / prev) * 100
      : null;
  return { level, changePct };
}

async function fetchMarkets(): Promise<Markets> {
  if (marketsCache && Date.now() - marketsCache.at < MARKETS_TTL_MS) {
    return marketsCache.data;
  }
  const [fx, gold, dse] = await Promise.allSettled([
    fetchUsdBdt(),
    fetchGoldUsd(),
    fetchDsex(),
  ]);
  const data: Markets = {
    usdBdt: fx.status === "fulfilled" ? fx.value : null,
    goldUsdPerOz: gold.status === "fulfilled" ? gold.value : null,
    dsexLevel: dse.status === "fulfilled" ? dse.value.level : null,
    dsexChangePct: dse.status === "fulfilled" ? dse.value.changePct : null,
    asOf: new Date().toISOString(),
  };
  if (data.usdBdt != null || data.goldUsdPerOz != null || data.dsexLevel != null) {
    marketsCache = { at: Date.now(), data };
  }
  return data;
}

/* ---------------------------- morning briefing ---------------------------- */

// The briefing's topic choices: the site's real sections, minus
// "front" (the front page itself is not a topic). A subscriber picks
// any of these in the newsletter box; an empty pick means all topics.
const BRIEFING_TOPICS = [
  "world",
  "bangladesh",
  "opinion",
  "business",
  "technology",
  "sports",
  "entertainment",
  "health",
  "science",
  "bangla",
] as const;
type BriefingTopic = (typeof BRIEFING_TOPICS)[number];

function normalizeTopics(value: unknown): BriefingTopic[] {
  if (!Array.isArray(value)) return [];
  const allowed = new Set<string>(BRIEFING_TOPICS);
  const picked: BriefingTopic[] = [];
  for (const item of value) {
    if (typeof item === "string" && allowed.has(item)) {
      const topic = item as BriefingTopic;
      if (!picked.includes(topic)) picked.push(topic);
    }
  }
  return picked;
}

function parseStoredTopics(stored: string | null): BriefingTopic[] {
  if (!stored) return [];
  try {
    return normalizeTopics(JSON.parse(stored));
  } catch {
    return [];
  }
}

// Every "Read the full story" link in the briefing goes to our own
// reader — never to the publisher's site. The link is the story's
// headline URL (/news/<headline-slug>-<id>), derived from the
// original headline so it never moves with translation.
const PORTAL_STORY_URL = (title: string, id: number) =>
  storyUrlFor(null, title, id);

// The briefing is dated by the Asia/Dhaka calendar: dateKey (YYYY-MM-DD)
// keys the once-a-day send log, label ("Friday, 4 December 2026") dates
// the email itself.
function dhakaToday(now: Date = new Date()): { key: string; label: string } {
  const key = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const label = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);
  return { key, label };
}

// Aladhan times arrive as "05:06" (24-hour); the email shows 12-hour form.
function to12Hour(hhmm: string): string {
  const [hRaw = "0", mRaw = "0"] = hhmm.split(":");
  const h = Number(hRaw);
  const m = Number(mRaw);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${suffix}`;
}

function composeBriefingBody(args: {
  dateLabel: string;
  stories: ArticleRow[];
  weather: CityWeather[];
  prayers: CityPrayers[];
}): string {
  const lines: string[] = [
    "THE MORNING BRIEFING",
    args.dateLabel,
    "",
    "Good morning. Here are the stories leading The Bangladesh Times today.",
    "",
  ];
  args.stories.forEach((story, i) => {
    lines.push(`${i + 1}. ${story.title} — ${story.source}`);
    if (story.description) {
      const summary =
        story.description.length > 240
          ? `${story.description.slice(0, 240).trimEnd()}…`
          : story.description;
      lines.push(summary);
    }
    if (story.imageUrl) {
      lines.push(`Photo: ${story.imageUrl}`);
    }
    lines.push(`Read: ${PORTAL_STORY_URL(story.title, story.id)}`);
    lines.push("");
  });

  const facts: string[] = [];
  for (const city of args.weather) {
    facts.push(
      `${city.city} ${city.temperatureC}°C, ${city.condition.toLowerCase()}`,
    );
  }
  const dhakaPrayers = args.prayers.find((c) => c.city === "Dhaka");
  if (dhakaPrayers) {
    facts.push(
      `Dhaka prayers — Fajr ${to12Hour(dhakaPrayers.fajr)}, Dhuhr ${to12Hour(dhakaPrayers.dhuhr)}, Asr ${to12Hour(dhakaPrayers.asr)}, Maghrib ${to12Hour(dhakaPrayers.maghrib)}, Isha ${to12Hour(dhakaPrayers.isha)}`,
    );
  }
  if (facts.length > 0) {
    lines.push("Today at a glance");
    lines.push(facts.join(" · "));
    lines.push("");
  }

  lines.push("—");
  lines.push(
    "You are receiving The Morning Briefing because you subscribed to The Bangladesh Times.",
  );
  lines.push(
    "To stop these emails, open The Bangladesh Times and use Unsubscribe in the newsletter box.",
  );
  lines.push(
    "To change which topics your briefing covers, open The Bangladesh Times and update your topics in the same newsletter box.",
  );
  return lines.join("\n");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// HTML twin of composeBriefingBody: the same stories, weather and
// prayer facts, headed by the site's own wordmark served from the
// live domain (https://thebangladeshtimes.asf.run/newsletter-logo.png)
// so recipients see The Bangladesh Times masthead at the top of the
// mail. The image is hosted, never attached: an attachment-only
// image shows only to the sender's own client, while a hosted image
// loads for every recipient whose client shows remote images.
// The plain-text body stays the fallback for clients that do not
// render HTML.
const NEWSLETTER_LOGO_URL =
  "https://thebangladeshtimes.asf.run/newsletter-logo.png";

function composeBriefingHtml(args: {
  dateLabel: string;
  stories: ArticleRow[];
  weather: CityWeather[];
  prayers: CityPrayers[];
}): string {
  const storyRows = args.stories
    .map((story, i) => {
      const summary =
        story.description && story.description.length > 240
          ? `${story.description.slice(0, 240).trimEnd()}…`
          : (story.description ?? "");
      return [
        `<p style="margin:0 0 16px 0;font-family:Georgia,serif;font-size:16px;line-height:1.5;color:#1a1a1a;">`,
        story.imageUrl
          ? `<a href="${PORTAL_STORY_URL(story.title, story.id)}"><img src="${escapeHtml(story.imageUrl)}" alt="" style="display:block;width:100%;max-width:560px;height:auto;border:0;margin:0 0 8px 0;"></a>`
          : "",
        `<strong>${i + 1}. ${escapeHtml(story.title)}</strong> — ${escapeHtml(story.source)}<br>`,
        summary ? `${escapeHtml(summary)}<br>` : "",
        `<a href="${PORTAL_STORY_URL(story.title, story.id)}" style="color:#095220;">Read the full story</a>`,
        `</p>`,
      ].join("");
    })
    .join("\n");

  const facts: string[] = [];
  for (const city of args.weather) {
    facts.push(
      `${city.city} ${city.temperatureC}°C, ${city.condition.toLowerCase()}`,
    );
  }
  const dhakaPrayers = args.prayers.find((c) => c.city === "Dhaka");
  if (dhakaPrayers) {
    facts.push(
      `Dhaka prayers — Fajr ${to12Hour(dhakaPrayers.fajr)}, Dhuhr ${to12Hour(dhakaPrayers.dhuhr)}, Asr ${to12Hour(dhakaPrayers.asr)}, Maghrib ${to12Hour(dhakaPrayers.maghrib)}, Isha ${to12Hour(dhakaPrayers.isha)}`,
    );
  }
  const factsHtml =
    facts.length > 0
      ? `<p style="margin:24px 0 0 0;font-family:Georgia,serif;font-size:14px;line-height:1.5;color:#555;"><strong>Today at a glance</strong><br>${escapeHtml(facts.join(" · "))}</p>`
      : "";

  return [
    `<div style="text-align:center;padding:24px 0 8px 0;">`,
    `<img src="${NEWSLETTER_LOGO_URL}" alt="The Bangladesh Times" width="260" style="display:block;margin:0 auto;max-width:260px;height:auto;border:0;">`,
    `<p style="margin:12px 0 0 0;font-family:Georgia,serif;font-size:13px;letter-spacing:3px;color:#095220;">THE MORNING BRIEFING</p>`,
    `<p style="margin:4px 0 0 0;font-family:Georgia,serif;font-size:13px;color:#777;">${escapeHtml(args.dateLabel)}</p>`,
    `</div>`,
    `<div style="max-width:600px;margin:0 auto;padding:0 20px 24px 20px;">`,
    `<p style="font-family:Georgia,serif;font-size:16px;line-height:1.5;color:#1a1a1a;">Good morning. Here are the stories leading The Bangladesh Times today.</p>`,
    storyRows,
    factsHtml,
    `<hr style="border:0;border-top:1px solid #ddd;margin:28px 0 12px 0;">`,
    `<p style="font-family:Georgia,serif;font-size:12px;line-height:1.5;color:#888;">You are receiving The Morning Briefing because you subscribed to The Bangladesh Times. To stop these emails, open The Bangladesh Times and use Unsubscribe in the newsletter box. To change which topics your briefing covers, update your topics in the same newsletter box.</p>`,
    `</div>`,
  ].join("\n");
}

/* --------------------------------- actions -------------------------------- */

// Concurrent refresh triggers are a real pattern here — the hourly
// cron, the on-open staleness check, the Live tab's 60-second poll and
// the reader's refresh button can all land in the same seconds. They
// share one in-flight refresh instead of each running the full
// 50-feed fetch + translation pass (and its inference spend) in
// parallel.
let refreshInFlight: Promise<{ added: number; failedFeeds: string[] }> | null =
  null;

function runRefreshOnce(
  ctx: Ctx,
): Promise<{ added: number; failedFeeds: string[] }> {
  if (!refreshInFlight) {
    refreshInFlight = doRefresh(ctx).finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}


// The briefing's stories for one topic group: the most-read of the
// last 24 hours inside those sections, topped up with the newest
// stories in those sections when the day has been quiet so the email
// is never thin. `sections` null means every topic. Returns [] when
// the cache holds nothing in those sections at all.
async function pickBriefingStories(
  db: ReturnType<Ctx["db"]>,
  sections: string[] | null,
): Promise<ArticleRow[]> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recent = sections
    ? and(
        gte(schema.articles.publishedAt, since),
        inArray(schema.articles.section, sections),
      )
    : gte(schema.articles.publishedAt, since);
  const top = await db
    .select()
    .from(schema.articles)
    .where(recent)
    .orderBy(desc(schema.articles.views), desc(schema.articles.publishedAt))
    .limit(8);
  let stories = top;
  if (stories.length < 5) {
    const seenIds = new Set(stories.map((s) => s.id));
    const newest = sections
      ? await db
          .select()
          .from(schema.articles)
          .where(inArray(schema.articles.section, sections))
          .orderBy(desc(schema.articles.publishedAt))
          .limit(12)
      : await db
          .select()
          .from(schema.articles)
          .orderBy(desc(schema.articles.publishedAt))
          .limit(12);
    stories = [
      ...stories,
      ...newest.filter((s) => !seenIds.has(s.id)),
    ].slice(0, 8);
  }
  // Stories hidden or archived by an admin override never go out
  // in the scheduled briefing either — the admin "Send now" copy
  // already filtered them, the scheduled pick did not.
  if (stories.length > 0) {
    const overrides = await db
      .select()
      .from(schema.articleOverrides)
      .where(
        inArray(
          schema.articleOverrides.articleId,
          stories.map((s) => s.id),
        ),
      );
    const blocked = new Set(
      overrides
        .filter((o) => o.hidden === 1 || o.archived === 1)
        .map((o) => o.articleId),
    );
    stories = stories.filter((s) => !blocked.has(s.id));
  }
  return stories;
}


// Verified commenter emails live in the `verified_emails` table
// (migration 0026, seeded with the founder's address), NOT in code:
// getStoryEngagement loads the approved set and flags a comment
// verified only when its stored email (case-insensitive) is on it.
// Only a Super Admin can approve/remove an address, from the admin
// panel's Verified emails page. Honest limit: guest comments have
// no login, so the list controls WHICH emails can ever carry the
// badge — it cannot prove the typist owns the address. Removing an
// address revokes its badge (and the owner's photo) at once.
async function loadVerifiedEmails(
  ctx: Ctx,
): Promise<Set<string>> {
  const db = ctx.db();
  const rows = await db
    .select({ email: schema.verifiedEmails.email })
    .from(schema.verifiedEmails);
  return new Set(
    rows.map((r) => r.email.trim().toLowerCase()).filter((e) => e),
  );
}

// The feed refresh itself, shared by the public refreshFeed action
// (cron, on-open staleness check, the reader's Refresh button) and
// the admin's forced refresh (adminRefreshFeed): in Normal mode
// only, the wires are fetched unless the cache is fresh and the
// call is not forced. Returns the same honest result shape both
// callers report: whether anything was fetched, how many stories
// were added, the cache size, the last fetch time, and which feeds
// failed. Scheduled originals whose time has come go live on this
// run too — publishDueOriginals runs before the mode gate below
// (that gate is about fetching outside news; a timed publish of the
// team's own story is not a fetch).
async function refreshFeedCore(
  ctx: Ctx,
  force: boolean,
): Promise<{
  refreshed: boolean;
  added: number;
  total: number;
  lastUpdated: string | null;
  failedFeeds: string[];
}> {
  const db = ctx.db();
  // Scheduled originals whose time has come go live on this run
  // too — the 15-minute cron is the auto-publish trigger. In a
  // paused mode publishDueOriginals itself no-ops (see its own
  // comment), so nothing goes live while the edition is frozen,
  // and the mode gate below still stops the feed fetch.
  await publishDueOriginals(ctx);
  // In maintenance, under-attack and freeze modes no new news is
  // fetched from any source — the cached edition stays as it is.
  const mode = await getSiteMode(ctx);
  const stateRows0 = await db
    .select()
    .from(schema.feedState)
    .where(eq(schema.feedState.id, 1))
    .limit(1);
  const last0 = stateRows0[0]?.lastFetchedAt ?? null;
  if (mode !== "normal") {
    return {
      refreshed: false,
      added: 0,
      total: await articleCount(ctx),
      lastUpdated: last0 ? last0.toISOString() : null,
      failedFeeds: [],
    };
  }
  const last = last0;
  const total = await articleCount(ctx);
  const stale = !last || Date.now() - last.getTime() > STALE_MS || total === 0;

  if (!force && !stale) {
    return {
      refreshed: false,
      added: 0,
      total,
      lastUpdated: last ? last.toISOString() : null,
      failedFeeds: [],
    };
  }

  const { added, failedFeeds } = await runRefreshOnce(ctx);
  ctx.invalidateQueries();
  return {
    refreshed: true,
    added,
    total: await articleCount(ctx),
    lastUpdated: await lastUpdatedIso(ctx),
    failedFeeds,
  };
}

/** Latest stories regardless of any time window — the fallback for
 *  windowed homepage lists (Top/Trending/Photos/Live) when the
 *  window is empty because news is frozen (e.g. DB write-blocked
 *  for days). The homepage must never look empty while the cache
 *  holds articles. */
async function latestFallback(
  ctx: Ctx,
  limit: number,
  hiddenIds: Set<number>,
  bookmarkedIds: Set<number>,
  opts: { byViews?: boolean; imageOnly?: boolean } = {},
): Promise<ArticleOut[]> {
  const db = ctx.db();
  const hidden = hiddenExclusion(hiddenIds);
  const conds = [
    ...(opts.imageOnly
      ? [sql`${schema.articles.imageUrl} IS NOT NULL`]
      : []),
    ...(hidden ? [hidden] : []),
  ];
  const rows = await db
    .select()
    .from(schema.articles)
    .where(conds.length > 0 ? and(...conds) : undefined)
    .orderBy(
      ...(opts.byViews
        ? [desc(schema.articles.views), desc(schema.articles.publishedAt)]
        : [desc(schema.articles.publishedAt)]),
    )
    .limit(limit);
  const { rows: origRows } = await originalsInWindow(ctx, {
    limit,
    byViews: opts.byViews,
    imageOnly: opts.imageOnly,
  });
  const rss = rows.map((r) => toArticle(r, bookmarkedIds));
  const orig = origRows.map((r) => toOriginalPublic(r));
  return opts.byViews
    ? mergeByViews(rss, orig, limit)
    : mergeByRecency(rss, orig, limit);
}

export const Actions = {
  siteBotChallenge: defineAction({
    description:
      "Issues one of the site's own bot/robot challenges (a small arithmetic question) for a public comment or contact message. Only used while the site is in Under Attack Mode — the challenge is single-use and expires after 10 minutes; only its hash is stored, never the answer.",
    request: z.object({}),
    response: z.object({
      token: z.string(),
      question: z.string(),
      expiresInSeconds: z.number(),
    }),
    async handler(ctx) {
      return issueBotChallenge(ctx, ctx.clientIp ?? null);
    },
  }),

  refreshFeed: defineAction({
    description:
      "Fetches the latest stories from all publisher RSS feeds into the cache; a no-op when the cache is under 30 minutes old unless forced. Because staleness is judged from the last successful fetch, a missed or failed scheduled run is retried automatically by the next call (the next hourly run, or the on-open check) instead of being lost.",
    request: z.object({ force: z.boolean().default(false) }),
    response: z.object({
      refreshed: z.boolean(),
      added: z.number(),
      total: z.number(),
      lastUpdated: z.string().nullable(),
      failedFeeds: z.array(z.string()),
    }),
    async handler(ctx, args) {
      try {
        return await refreshFeedCore(ctx, args.force);
      } catch (err) {
        // Public on-open refresh against a write-blocked DB must
        // report "not refreshed", never error the front page.
        console.error(
          "refreshFeed skipped:",
          err instanceof Error ? err.message.slice(0, 200) : err,
        );
        return {
          refreshed: false,
          added: 0,
          total: await articleCount(ctx).catch(() => 0),
          lastUpdated: await lastUpdatedIso(ctx).catch(() => null),
          failedFeeds: [],
        };
      }
    },
  }),

  adminRefreshFeed: defineAction({
    description:
      "The admin panel's forced feed refresh: the same refresh the 15-minute cron runs, but triggered now by a logged-in admin and always forced (never a no-op for a fresh cache). Requires an admin session token with the news.* permission — this is the admin's only forced-refresh route; the public refreshFeed stays unprivileged for readers. Reports the honest result: whether anything was fetched, how many stories were added, the cache size, the last fetch time, and which feeds failed. In Maintenance / Under Attack / Freeze mode nothing is fetched and refreshed is false.",
    request: z.object({ token: z.string().min(1, "Admin session token is required.") }),
    response: z.object({
      refreshed: z.boolean(),
      added: z.number(),
      total: z.number(),
      lastUpdated: z.string().nullable(),
      failedFeeds: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token, "news.*");
      const result = await refreshFeedCore(ctx, true);
      await auditLog(ctx, admin.id, "admin_refresh_feed", "feed", null, {
        refreshed: result.refreshed,
        added: result.added,
        total: result.total,
        failedFeeds: result.failedFeeds,
      });
      return result;
    },
  }),

  getFeedStatus: defineAction({
    description:
      "Reports the story cache's health for audits: how many stories are cached, how many carry an English and a Bangla translation, whether translations are configured on this deployment at all (translationConfigured / translationStatus — false / not_configured when OPENAI_API_KEY is not set, in which case stories are served in their original language and nothing is translated), and each RSS feed's last success time, last item count and most recent error.",
    request: z.object({}),
    response: z.object({
      totalArticles: z.number(),
      translatedEn: z.number(),
      translatedBn: z.number(),
      translationConfigured: z.boolean(),
      translationStatus: z.enum(["configured", "not_configured"]),
      lastUpdated: z.string().nullable(),
      feeds: z.array(
        z.object({
          source: z.string(),
          url: z.string(),
          lastSuccessAt: z.string().nullable(),
          lastError: z.string().nullable(),
          lastErrorAt: z.string().nullable(),
          lastCount: z.number(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db();
      const totalArticles = await articleCount(ctx);
      // Translation counts are count(*) scans over the translations
      // table (lang,article_id index added in migration 0029) and
      // this action is polled by the homepage + admin health page:
      // cache counts + feed rows for 5 minutes.
      const feedStatusData = await cachedRead("feed-status", 300_000, async () => {
        const enRows = await db
          .select({ n: sql<number>`count(*)` })
          .from(schema.articleTranslations)
          .where(eq(schema.articleTranslations.lang, "en"));
        const bnRows = await db
          .select({ n: sql<number>`count(*)` })
          .from(schema.articleTranslations)
          .where(eq(schema.articleTranslations.lang, "bn"));
        const statusRows = await db
          .select()
          .from(schema.feedStatus)
          .orderBy(schema.feedStatus.source);
        return {
          translatedEn: enRows[0]?.n ?? 0,
          translatedBn: bnRows[0]?.n ?? 0,
          statusRows,
        };
      });
      const { statusRows } = feedStatusData;
      return {
        totalArticles,
        translatedEn: feedStatusData.translatedEn,
        translatedBn: feedStatusData.translatedBn,
        translationConfigured: ctx.inference.configured,
        translationStatus: ctx.inference.configured
          ? ("configured" as const)
          : ("not_configured" as const),
        lastUpdated: await lastUpdatedIso(ctx),
        feeds: statusRows.map((r) => ({
          source: r.source,
          url: r.url,
          lastSuccessAt: r.lastSuccessAt
            ? r.lastSuccessAt.toISOString()
            : null,
          lastError: r.lastError,
          lastErrorAt: r.lastErrorAt ? r.lastErrorAt.toISOString() : null,
          lastCount: r.lastCount,
        })),
      };
    },
  }),

  listRecentSupporters: defineAction({
    description:
      "Returns the newest real supporters (SupportKori tips) for the small top-of-page toast — name and time only, never the amount, never the email. Only supporters from the last 7 days are returned, newest first; with no real supporters yet the list is empty and the toast stays hidden (no fake names are ever shown).",
    request: z.object({}),
    response: z.object({
      supporters: z.array(
        z.object({
          name: z.string(),
          supportedAt: z.string(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db();
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const rows = await db
        .select({
          name: schema.supporters.name,
          createdAt: schema.supporters.createdAt,
        })
        .from(schema.supporters)
        .where(gte(schema.supporters.createdAt, since))
        .orderBy(desc(schema.supporters.createdAt))
        .limit(10);
      return {
        supporters: rows.map((r) => ({
          name: r.name,
          supportedAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  getArticleById: defineAction({
    description:
      "Returns one cached story by its id, or null when it has left the cache. Used to open a story from a shared or indexed link (the ?story= URL) when the story is not part of any list currently on the page.",
    request: z.object({
      articleId: z.number().int().positive(),
      clientId: clientIdSchema.optional(),
    }),
    response: z.object({ article: articleShape.nullable() }),
    async handler(ctx, args): Promise<{ article: ArticleOut | null }> {
      const db = ctx.db();
      // An offset id names a portal original, not a wire story: the
      // offset space is the originals' stable public id (the RSS and
      // original tables both auto-increment from 1, so the raw ids
      // collide — the offset is what keeps them apart). A shared
      // ?story= link carrying one used to look the id up in the RSS
      // table and find nothing, so the story never opened.
      const origId = originalIdFromPublicId(args.articleId);
      if (origId !== null) {
        const row = await liveOriginalById(ctx, origId);
        if (!row) return { article: null };
        return { article: toOriginalPublic(row) };
      }
      const rows = await db
        .select()
        .from(schema.articles)
        .where(eq(schema.articles.id, args.articleId))
        .limit(1);
      const row = rows[0];
      if (!row) return { article: null };
      // A story the admin hid or archived must not open from a direct
      // ?story= link either — it is gone for readers, not just lists.
      const { hiddenIds } = await loadPublicOverrides(ctx);
      if (hiddenIds.has(row.id)) return { article: null };
      const bookmarkedIds = await bookmarkedIdSet(ctx, args.clientId);
      return { article: toArticle(row, bookmarkedIds) };
    },
  }),

  getSitemap: defineAction({
    description:
      "Generates the portal's XML sitemap on demand from the live story cache: the front page, the live blog, every section and the trust pages — each with hreflang alternates for the ten languages — plus every live story as headline URLs (/news/<headline-slug>-<id>) carrying Google News sitemap data (publisher, language, publication date, headline), plus every published original article as headline URLs. Because it is built from the cache at request time, new stories enter the sitemap as they arrive.",
    request: z.object({}),
    response: z.object({
      xml: z.string(),
      urlCount: z.number(),
      articleCount: z.number(),
      generatedAt: z.string(),
    }),
    async handler(ctx) {
      const db = ctx.db();
      const lastUpdated = await lastUpdatedIso(ctx);
      const viewLastmod = lastUpdated ?? new Date().toISOString();
      // Column-limited (only what the XML emits) and cached 15 min:
      // this action used to select every column of every article.
      const rows = await cachedRead("sitemap-action-articles", 900_000, () =>
        db
          .select({
            id: schema.articles.id,
            title: schema.articles.title,
            source: schema.articles.source,
            language: schema.articles.language,
            imageUrl: schema.articles.imageUrl,
            publishedAt: schema.articles.publishedAt,
          })
          .from(schema.articles)
          .orderBy(desc(schema.articles.publishedAt))
          .limit(50000),
      );

      // Admin-hidden/archived stories leave the sitemap too.
      const { hiddenIds } = await loadPublicOverrides(ctx);
      const liveRows = rows.filter((r) => !hiddenIds.has(r.id));

      const out: string[] = [];
      out.push('<?xml version="1.0" encoding="UTF-8"?>');
      out.push(
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
      );
      for (const view of SITEMAP_VIEWS) {
        out.push("  <url>");
        out.push(`    <loc>${xmlEscape(localizedUrl(view.path, "en"))}</loc>`);
        out.push(hreflangLinks(view.path));
        out.push(`    <lastmod>${viewLastmod}</lastmod>`);
        out.push(`    <changefreq>${view.changefreq}</changefreq>`);
        out.push(`    <priority>${view.priority}</priority>`);
        out.push("  </url>");
      }
      for (const row of liveRows) {
        const path = storyPathFor(null, row.title, row.id);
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
        out.push(
          `      <news:publication_date>${published}</news:publication_date>`,
        );
        out.push(`      <news:title>${xmlEscape(row.title)}</news:title>`);
        out.push("    </news:news>");
        if (row.imageUrl) {
          out.push("    <image:image>");
          out.push(
            `      <image:loc>${xmlEscape(row.imageUrl)}</image:loc>`,
          );
          out.push(
            `      <image:caption>${xmlEscape(row.title)}</image:caption>`,
          );
          out.push("    </image:image>");
        }
        out.push("  </url>");
      }
      // Published original articles: our own stories, as headline
      // URLs with their stored editorial slug. A scheduled original
      // only enters once its scheduled time passes.
      // Wrapped so a missing admin table can never break the sitemap.
      let originalCount = 0;
      try {
        // A scheduled original whose time has come goes live first,
        // so it enters the sitemap at/after its scheduled time.
        await publishDueOriginals(ctx);
        const now = new Date();
        const originals = await cachedRead(
          "sitemap-action-originals",
          900_000,
          () =>
            db
              .select({
                id: schema.originalArticles.id,
                slug: schema.originalArticles.slug,
                title: schema.originalArticles.title,
                seoTitle: schema.originalArticles.seoTitle,
                imageUrl: schema.originalArticles.imageUrl,
                scheduledAt: schema.originalArticles.scheduledAt,
                publishedAt: schema.originalArticles.publishedAt,
                createdAt: schema.originalArticles.createdAt,
              })
              .from(schema.originalArticles)
              .where(eq(schema.originalArticles.status, "published"))
              .orderBy(desc(schema.originalArticles.publishedAt)),
        );
        for (const orig of originals) {
          if (orig.scheduledAt && orig.scheduledAt > now) continue;
          originalCount += 1;
          const path = storyPathFor(
            orig.slug,
            orig.title,
            orig.id + ORIGINAL_ID_OFFSET,
          );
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
            out.push(
              `      <image:loc>${xmlEscape(orig.imageUrl)}</image:loc>`,
            );
            out.push(
              `      <image:caption>${xmlEscape(title)}</image:caption>`,
            );
            out.push("    </image:image>");
          }
          out.push("  </url>");
        }
      } catch {
        // Admin tables not applied yet: the sitemap still lists the
        // RSS stories above.
      }
      out.push("</urlset>");
      return {
        xml: out.join("\n"),
        urlCount: SITEMAP_VIEWS.length + liveRows.length + originalCount,
        articleCount: liveRows.length,
        generatedAt: new Date().toISOString(),
      };
    },
  }),

  getRobotsTxt: defineAction({
    description:
      "Returns the portal's robots.txt content: every crawler may index the whole portal; the personal Saved and Recently Read views, the legacy ?page= and ?story= query forms, and /api/ are disallowed; the sitemap is named. Kept beside getSitemap so the two files can never disagree.",
    request: z.object({}),
    response: z.object({ text: z.string() }),
    async handler(): Promise<{ text: string }> {
      const aiBots = [
        "GPTBot",
        "ChatGPT-User",
        "OAI-SearchBot",
        "ClaudeBot",
        "Claude-Web",
        "anthropic-ai",
        "PerplexityBot",
        "Google-Extended",
        "CCBot",
        "Applebot-Extended",
        "Meta-ExternalAgent",
        "Meta-ExternalFetcher",
        "DuckAssistBot",
        "cohere-ai",
        "YouBot",
        "MistralAI-User",
        "Perplexity-User",
      ];
      const lines = [
        "# robots.txt for The Bangladesh Times",
        "# Every crawler is welcome across the whole portal, including",
        "# AI crawlers and AI search assistants, named explicitly below.",
        "# What is disallowed, and why:",
        "# - /?section=saved and /?section=history are personal views",
        "#   with nothing to index.",
        "# - The legacy query forms /?page= and /?story= are disallowed",
        "#   because every trust page has a clean direct URL (/about,",
        "#   /faq, ...) and every story has a headline URL",
        "#   (/news/<slug>-<id>); those canonical forms are what search",
        "#   engines should index.",
        "# - /api/ is the portal's server endpoint, not content.",
        "# Plain-text facts about this site for AI assistants: /llms.txt",
        "",
      ];
      // F15: AI-crawler groups repeat the same disallows as the *
      // group — a named Allow:/ group otherwise overrides * and
      // lets those bots crawl /api/, saved/history and legacy URLs.
      const disallows = [
        "Disallow: /?section=saved",
        "Disallow: /?section=history",
        "Disallow: /?page=",
        "Disallow: /?story=",
        "Disallow: /api/",
        "Disallow: /actions",
      ];
      for (const bot of aiBots)
        lines.push(`User-agent: ${bot}`, "Allow: /", ...disallows, "");
      lines.push(
        "User-agent: *",
        "Allow: /",
        "Disallow: /?section=saved",
        "Disallow: /?section=history",
        "Disallow: /?page=",
        "Disallow: /?story=",
        "Disallow: /api/",
        "Disallow: /actions",
        "",
        `Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
        "",
      );
      const text = lines.join("\n");
      return { text };
    },
  }),

  listArticles: defineAction({
    description:
      "Lists cached articles for a section (or the whole front page), newest first, with bookmark flags and the cache's last-updated time. Optional source and topic narrow the list to one publisher or one story topic (the category filter).",
    request: z.object({
      section: z.enum(SECTIONS).default("front"),
      limit: z.number().int().positive().max(120).default(60),
      source: z.string().trim().min(1).max(120).optional(),
      topic: z.string().trim().min(1).max(120).optional(),
      clientId: clientIdSchema.optional(),
    }),
    response: listResponse,
    async handler(ctx, args) {
      const db = ctx.db();
      // Speed (Batch B2-5): these reads are independent Turso
      // round-trips, and sequential awaits stacked ~6 of them on the
      // homepage's critical path (listArticles measured 2.6–4.4s).
      // Batch them: bookmarks + overrides first (the list query needs
      // hiddenIds), then the list, the count, the originals and the
      // timestamp in one batch — same rows, same order, same total.
      const [bookmarkedIds, { hiddenIds, featuredIds }] =
        await Promise.all([
          bookmarkedIdSet(ctx, args.clientId),
          loadPublicOverrides(ctx),
        ]);
      const conditions: SQL[] = [];
      if (args.section !== "front") {
        conditions.push(eq(schema.articles.section, args.section));
      }
      if (args.source) {
        conditions.push(sourceMatches(args.source));
      }
      if (args.topic) {
        conditions.push(eq(schema.articles.topic, args.topic));
      }
      // Admin-hidden/archived RSS rows never reach readers.
      if (hiddenIds.size > 0) {
        conditions.push(
          notInArray(schema.articles.id, [...hiddenIds]),
        );
      }
      // With a source/topic filter active, `total` is the filtered
      // set's size; unfiltered it is the section count (C7, Batch C)
      // plus published originals. Both counts use the same query
      // shape, so one count query serves either branch.
      const countConditions: SQL[] =
        args.source || args.topic
          ? conditions
          : (() => {
              const cc: SQL[] = [];
              if (args.section !== "front") {
                cc.push(eq(schema.articles.section, args.section));
              }
              if (hiddenIds.size > 0) {
                cc.push(
                  notInArray(schema.articles.id, [...hiddenIds]),
                );
              }
              return cc;
            })();
      const [rows, countRows, origRows, lastUpdated] = await Promise.all([
        db
          .select()
          .from(schema.articles)
          .where(conditions.length > 0 ? and(...conditions) : undefined)
          .orderBy(desc(schema.articles.publishedAt))
          .limit(args.limit),
        // Section/filter total: count(*) scan, cached 5 min (the
        // headline rows above stay live; only the total may lag a
        // refresh). Key includes the hidden set so an admin hide
        // is reflected once the overrides cache rolls.
        cachedRead(
          `list-count:${args.section}:${args.source ?? ""}:${args.topic ?? ""}:${[...hiddenIds].sort((a, b) => a - b).join(",")}`,
          300_000,
          () =>
            db
              .select({ n: sql<number>`count(*)` })
              .from(schema.articles)
              .where(
                countConditions.length > 0
                  ? and(...countConditions)
                  : undefined,
              ),
        ),
        !args.source && !args.topic
          ? publishedOriginals(ctx, args.section)
          : Promise.resolve([] as (typeof schema.originalArticles.$inferSelect)[]),
        lastUpdatedIso(ctx),
      ]);
      const rss = rows.map((row) => toArticle(row, bookmarkedIds));
      // Published original articles, ordered in with the RSS rows by
      // published_at. Originals have no publisher source or topic, so
      // a source/topic filter leaves them out.
      const originals: ArticleOut[] = origRows.map((row) =>
        toOriginalPublic(row),
      );
      const origFeaturedIds = new Set(
        origRows.filter((r) => r.featured === 1).map((r) => r.id),
      );
      // Featured overrides (RSS) and featured originals sort first
      // within their section; everything else follows newest-first.
      const featuredOf = (a: ArticleOut): boolean => {
        if (a.id >= ORIGINAL_ID_OFFSET) {
          return origFeaturedIds.has(a.id - ORIGINAL_ID_OFFSET);
        }
        return featuredIds.has(a.id);
      };
      const merged = [...rss, ...originals].sort((a, b) => {
        const fa = featuredOf(a) ? 0 : 1;
        const fb = featuredOf(b) ? 0 : 1;
        if (fa !== fb) return fa - fb;
        if (a.publishedAt !== b.publishedAt) {
          return a.publishedAt < b.publishedAt ? 1 : -1;
        }
        return b.id - a.id;
      });
      const articles = merged.slice(0, args.limit);
      // With a source/topic filter active, `total` is the filtered
      // set's size — reporting the whole cache count there overstated
      // every filtered view. Unfiltered, it stays the edition size:
      // visible RSS rows plus published originals (C7, Batch C: the
      // count was the whole visible cache regardless of section).
      // The count query ran in the batch above; originals are already
      // section-scoped by publishedOriginals, so originals.length is
      // exact.
      const rssTotal = countRows[0]?.n ?? 0;
      const total =
        args.source || args.topic
          ? rssTotal
          : rssTotal + originals.length;
      return {
        articles,
        lastUpdated,
        total,
      };
    },
  }),

  searchArticles: defineAction({
    description:
      "Searches cached article headlines and summaries for a reader's query, optionally narrowed to one publisher and/or one story topic (the category filter).",
    request: z.object({
      query: z.string().trim().min(2).max(120),
      limit: z.number().int().positive().max(60).default(40),
      source: z.string().trim().min(1).max(120).optional(),
      topic: z.string().trim().min(1).max(120).optional(),
      clientId: clientIdSchema.optional(),
    }),
    response: listResponse,
    async handler(ctx, args) {
      const db = ctx.db();
      const bookmarkedIds = await bookmarkedIdSet(ctx, args.clientId);
      const pattern = `%${args.query.replace(/[%_]/g, "")}%`;
      const textMatch = or(
        like(schema.articles.title, pattern),
        like(schema.articles.description, pattern),
      );
      const conditions: SQL[] = [];
      if (textMatch) conditions.push(textMatch);
      if (args.source) {
        conditions.push(sourceMatches(args.source));
      }
      if (args.topic) {
        conditions.push(eq(schema.articles.topic, args.topic));
      }
      // Admin-hidden/archived RSS rows never reach readers — search
      // included, not just the front-page list.
      const { hiddenIds } = await loadPublicOverrides(ctx);
      const hidden = hiddenExclusion(hiddenIds);
      if (hidden) conditions.push(hidden);
      const rows = await db
        .select()
        .from(schema.articles)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(schema.articles.publishedAt))
        .limit(args.limit);
      // The true match count, not the page size: a search with more
      // matches than the page holds used to report the page size.
      const countRows = await cachedRead(
        `search-count:${args.query.toLowerCase()}:${args.source ?? ""}:${args.topic ?? ""}:${hiddenIds.size}`,
        120_000,
        () =>
          db
            .select({ n: sql<number>`count(*)` })
            .from(schema.articles)
            .where(conditions.length > 0 ? and(...conditions) : undefined),
      );
      const rssTotal = countRows[0]?.n ?? 0;
      // Portal originals match on title, summary and body, and rank
      // in with the wire stories by recency — the same ranking as
      // every other list. A source/topic filter leaves them out (they
      // carry no publisher source or topic), matching listArticles.
      let originals: ArticleOut[] = [];
      let origTotal = 0;
      if (!args.source && !args.topic) {
        await publishDueOriginals(ctx);
        const origPattern = `%${args.query.replace(/[%_]/g, "")}%`;
        const origMatch = or(
          like(schema.originalArticles.title, origPattern),
          like(schema.originalArticles.summary, origPattern),
          like(schema.originalArticles.body, origPattern),
        );
        const origConditions: SQL[] = [
          eq(schema.originalArticles.status, "published"),
        ];
        if (origMatch) origConditions.push(origMatch);
        const due = originalDueCondition();
        if (due) origConditions.push(due);
        try {
          const origRows = await db
            .select()
            .from(schema.originalArticles)
            .where(and(...origConditions))
            .orderBy(desc(schema.originalArticles.publishedAt))
            .limit(args.limit);
          originals = origRows.map((row) => toOriginalPublic(row));
          const origCountRows = await db
            .select({ n: sql<number>`count(*)` })
            .from(schema.originalArticles)
            .where(and(...origConditions));
          origTotal = origCountRows[0]?.n ?? 0;
        } catch (err) {
          if (!(err instanceof Error && /no such table/i.test(err.message))) {
            throw err;
          }
        }
      }
      const articles = [
        ...rows.map((row) => toArticle(row, bookmarkedIds)),
        ...originals,
      ]
        .sort((a, b) => {
          if (a.publishedAt !== b.publishedAt) {
            return a.publishedAt < b.publishedAt ? 1 : -1;
          }
          return b.id - a.id;
        })
        .slice(0, args.limit);
      return {
        articles,
        lastUpdated: await lastUpdatedIso(ctx),
        total: rssTotal + origTotal,
      };
    },
  }),

  toggleBookmark: defineAction({
    description:
      "Saves or unsaves one article in the reader's saved list. C4 (Batch C): saves are per-reader — the caller's clientId scopes the save, so one reader's bookmark never appears in another reader's list.",
    request: z.object({
      articleId: z.number().int().positive(),
      clientId: clientIdSchema,
    }),
    response: z.object({ bookmarked: z.boolean() }),
    async handler(ctx, args) {
      // Freeze/Maintenance stop writes even by direct API call —
      // the client hides the button, but the server is the guard.
      await requireWritableSite(ctx);
      const db = ctx.db();
      // Bookmarks reference RSS rows only (the bookmarks table's
      // article_id points at the articles table), so an original
      // cannot be saved — but that is a limit of saving, not a
      // missing story: say so plainly instead of the old "no longer
      // available" error.
      if (originalIdFromPublicId(args.articleId) !== null) {
        throw new Error(
          "Original stories can't be saved yet — saving works for wire stories only.",
        );
      }
      const existing = await db
        .select({ id: schema.bookmarks.id })
        .from(schema.bookmarks)
        .where(
          and(
            eq(schema.bookmarks.articleId, args.articleId),
            eq(schema.bookmarks.clientId, args.clientId),
          ),
        )
        .limit(1);
      if (existing[0]) {
        await db
          .delete(schema.bookmarks)
          .where(
            and(
              eq(schema.bookmarks.articleId, args.articleId),
              eq(schema.bookmarks.clientId, args.clientId),
            ),
          );
        ctx.invalidateQueries();
        return { bookmarked: false };
      }
      const article = await db
        .select({ id: schema.articles.id })
        .from(schema.articles)
        .where(eq(schema.articles.id, args.articleId))
        .limit(1);
      if (!article[0]) throw new Error("That story is no longer available.");
      await db
        .insert(schema.bookmarks)
        .values({ articleId: args.articleId, clientId: args.clientId })
        .onConflictDoNothing();
      ctx.invalidateQueries();
      return { bookmarked: true };
    },
  }),

  recordView: defineAction({
    description:
      "Counts one reader opening a story (feeding the Most Read ranking) and records it in the Recently Read history. C4 (Batch C): history is per-reader — the caller's clientId scopes the row.",
    request: z.object({
      articleId: z.number().int().positive(),
      clientId: clientIdSchema,
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      // A view is a write (read_history + view count): frozen and
      // maintenance editions do not record it, even by direct call.
      // Counting must never break reading: degrade silently.
      try {
        await requireWritableSite(ctx);
      } catch {
        return { ok: true };
      }
      const db = ctx.db();
      // C6: an original article's view counts on its own row (its
      // public id is offset by ORIGINAL_ID_OFFSET); read history is
      // RSS-only, so an original view is counted but not historied.
      const origId = originalIdFromPublicId(args.articleId);
      if (origId !== null) {
        try {
          await db
            .update(schema.originalArticles)
            .set({ views: sql`${schema.originalArticles.views} + 1` })
            .where(
              and(
                eq(schema.originalArticles.id, origId),
                eq(schema.originalArticles.status, "published"),
              ),
            );
        } catch {
          // Write-blocked DB: view simply not counted.
        }
        return { ok: true };
      }
      // A story can age out of the cache between the reader seeing it
      // and this call landing; writing history for a missing article
      // failed the whole batch (and lost the view count with it). A
      // view of a story that is gone is simply not recorded.
      const article = await db
        .select({ id: schema.articles.id })
        .from(schema.articles)
        .where(eq(schema.articles.id, args.articleId))
        .limit(1);
      if (!article[0]) return { ok: true };
      const now = new Date();
      const statements: BatchItem<"sqlite">[] = [
        db
          .update(schema.articles)
          .set({ views: sql`${schema.articles.views} + 1` })
          .where(eq(schema.articles.id, args.articleId)),
        db
          .insert(schema.readHistory)
          .values({
            articleId: args.articleId,
            clientId: args.clientId,
            readAt: now,
          })
          .onConflictDoUpdate({
            // C4 (Batch C): the conflict target is (client_id,
            // article_id) — the same story can now sit in many
            // readers' histories, and re-reading bumps only the
            // caller's row.
            target: [
              schema.readHistory.clientId,
              schema.readHistory.articleId,
            ],
            set: { readAt: now },
          }),
      ];
      const [first, ...rest] = statements;
      try {
        if (first) await db.batch([first, ...rest]);
      } catch {
        // Write-blocked DB: view/history simply not recorded.
      }
      return { ok: true };
    },
  }),

  listRecentlyRead: defineAction({
    description:
      "Lists the stories the reader has opened, most recently read first (the Recently Read history). C4 (Batch C): per-reader — only the caller's own history is returned.",
    request: z.object({
      limit: z.number().int().positive().max(60).default(30),
      clientId: clientIdSchema,
    }),
    response: listResponse,
    async handler(ctx, args) {
      const db = ctx.db();
      const bookmarkedIds = await bookmarkedIdSet(ctx, args.clientId);
      const { hiddenIds } = await loadPublicOverrides(ctx);
      const rows = await db
        .select({ article: schema.articles })
        .from(schema.readHistory)
        .innerJoin(
          schema.articles,
          eq(schema.readHistory.articleId, schema.articles.id),
        )
        .where(eq(schema.readHistory.clientId, args.clientId))
        .orderBy(desc(schema.readHistory.readAt))
        .limit(args.limit);
      const visible = rows.filter((r) => !hiddenIds.has(r.article.id));
      return {
        articles: visible.map((r) => toArticle(r.article, bookmarkedIds)),
        lastUpdated: await lastUpdatedIso(ctx),
        total: visible.length,
      };
    },
  }),

  clearReadHistory: defineAction({
    description:
      "Clears the reader's Recently Read history. C4 (Batch C): only the caller's own rows are deleted — before this, one reader's clear wiped every reader's history.",
    request: z.object({ clientId: clientIdSchema }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireWritableSite(ctx);
      const db = ctx.db();
      await db
        .delete(schema.readHistory)
        .where(eq(schema.readHistory.clientId, args.clientId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listTopStories: defineAction({
    description:
      "Lists the day's Top 5 digest: the most-read stories published in the last 24 hours, ranked by reads then recency.",
    request: z.object({
      limit: z.number().int().positive().max(10).default(5),
      clientId: clientIdSchema.optional(),
    }),
    response: listResponse,
    async handler(ctx, args) {
      const db = ctx.db();
      // Speed (Batch B2-5): batch the independent reads (see
      // listArticles) — same rows, same order.
      const [bookmarkedIds, { hiddenIds }] = await Promise.all([
        bookmarkedIdSet(ctx, args.clientId),
        loadPublicOverrides(ctx),
      ]);
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const hidden = hiddenExclusion(hiddenIds);
      const [rows, { rows: origRows }, lastUpdated] = await Promise.all([
        db
          .select()
          .from(schema.articles)
          .where(
            hidden
              ? and(gte(schema.articles.publishedAt, since), hidden)
              : gte(schema.articles.publishedAt, since),
          )
          .orderBy(desc(schema.articles.views), desc(schema.articles.publishedAt))
          .limit(args.limit),
        // Portal originals rank in with the wire stories by the same
        // rule — most views first, ties by recency — so a widely read
        // original makes the Top 5 like any wire story. (Original
        // views are counted by recordView; before that fix they stayed
        // at zero and originals could never rank here at all.)
        originalsInWindow(ctx, {
          since,
          limit: args.limit,
          byViews: true,
        }),
        lastUpdatedIso(ctx),
      ]);
      let articles = mergeByViews(
        rows.map((row) => toArticle(row, bookmarkedIds)),
        origRows.map((row) => toOriginalPublic(row)),
        args.limit,
      );
      if (articles.length === 0) {
        articles = await latestFallback(
          ctx,
          args.limit,
          hiddenIds,
          bookmarkedIds,
          { byViews: true },
        );
      }
      return {
        articles,
        lastUpdated,
        total: articles.length,
      };
    },
  }),

  listTrending: defineAction({
    description:
      "Lists the most-read stories of the last 48 hours, ranked by how many times readers opened them (ties broken by recency).",
    request: z.object({
      limit: z.number().int().positive().max(20).default(10),
      clientId: clientIdSchema.optional(),
    }),
    response: listResponse,
    async handler(ctx, args) {
      const db = ctx.db();
      // Speed (Batch B2-5): batch the independent reads (see
      // listArticles) — same rows, same order.
      const [bookmarkedIds, { hiddenIds }] = await Promise.all([
        bookmarkedIdSet(ctx, args.clientId),
        loadPublicOverrides(ctx),
      ]);
      const since = new Date(Date.now() - 48 * 60 * 60 * 1000);
      const hidden = hiddenExclusion(hiddenIds);
      const [rows, { rows: origRows }, lastUpdated] = await Promise.all([
        db
          .select()
          .from(schema.articles)
          .where(
            hidden
              ? and(gte(schema.articles.publishedAt, since), hidden)
              : gte(schema.articles.publishedAt, since),
          )
          .orderBy(desc(schema.articles.views), desc(schema.articles.publishedAt))
          .limit(args.limit),
        // Originals rank in by the same views-then-recency rule as the
        // wire stories (see listTopStories).
        originalsInWindow(ctx, {
          since,
          limit: args.limit,
          byViews: true,
        }),
        lastUpdatedIso(ctx),
      ]);
      let articles = mergeByViews(
        rows.map((row) => toArticle(row, bookmarkedIds)),
        origRows.map((row) => toOriginalPublic(row)),
        args.limit,
      );
      if (articles.length === 0) {
        articles = await latestFallback(
          ctx,
          args.limit,
          hiddenIds,
          bookmarkedIds,
          { byViews: true },
        );
      }
      return {
        articles,
        lastUpdated,
        total: articles.length,
      };
    },
  }),

  getWeather: defineAction({
    description:
      "Returns current weather for Dhaka and Khulna from Open-Meteo, cached for 15 minutes; an empty list when the service is unreachable.",
    request: z.object({}),
    response: z.object({
      cities: z.array(
        z.object({
          city: z.string(),
          temperatureC: z.number(),
          condition: z.string(),
          humidity: z.number(),
          windKph: z.number(),
          observedAt: z.string(),
        }),
      ),
    }),
    async handler() {
      return { cities: await fetchWeather() };
    },
  }),

  getPrayerTimes: defineAction({
    description:
      "Returns today's five prayer times (Fajr, Dhuhr, Asr, Maghrib, Isha) for Dhaka and Khulna from the Aladhan API — each city in Dhaka time and converted to UTC — cached per day; an empty list when the service is unreachable.",
    request: z.object({}),
    response: z.object({
      cities: z.array(
        z.object({
          city: z.string(),
          fajr: z.string(),
          dhuhr: z.string(),
          asr: z.string(),
          maghrib: z.string(),
          isha: z.string(),
          utc: z.object({
            fajr: z.string(),
            dhuhr: z.string(),
            asr: z.string(),
            maghrib: z.string(),
            isha: z.string(),
          }),
        }),
      ),
      hijriDate: z.string().nullable(),
    }),
    async handler() {
      return await fetchPrayerTimes();
    },
  }),

  getMarkets: defineAction({
    description:
      "Returns the markets ticker figures — the USD/BDT exchange rate, the international gold price per troy ounce, and the Dhaka Stock Exchange DSEX index level with its change against the previous close — each null when its source is unreachable.",
    request: z.object({}),
    response: z.object({
      usdBdt: z.number().nullable(),
      goldUsdPerOz: z.number().nullable(),
      dsexLevel: z.number().nullable(),
      dsexChangePct: z.number().nullable(),
      asOf: z.string(),
    }),
    async handler() {
      return await fetchMarkets();
    },
  }),

  listPhotos: defineAction({
    description:
      "Lists the Photo of the Day gallery: the most-read photo stories of the last 48 hours that carry a picture, ranked by reads then recency.",
    request: z.object({
      limit: z.number().int().positive().max(30).default(18),
      clientId: clientIdSchema.optional(),
    }),
    response: listResponse,
    async handler(ctx, args) {
      const db = ctx.db();
      const bookmarkedIds = await bookmarkedIdSet(ctx, args.clientId);
      const since = new Date(Date.now() - 48 * 60 * 60 * 1000);
      const { hiddenIds } = await loadPublicOverrides(ctx);
      const hidden = hiddenExclusion(hiddenIds);
      const rows = await db
        .select()
        .from(schema.articles)
        .where(
          and(
            gte(schema.articles.publishedAt, since),
            sql`${schema.articles.imageUrl} IS NOT NULL`,
            ...(hidden ? [hidden] : []),
          ),
        )
        .orderBy(desc(schema.articles.views), desc(schema.articles.publishedAt))
        .limit(args.limit);
      // Originals carrying a picture rank in by the same
      // views-then-recency rule.
      const { rows: origRows } = await originalsInWindow(ctx, {
        since,
        limit: args.limit,
        byViews: true,
        imageOnly: true,
      });
      let articles = mergeByViews(
        rows.map((row) => toArticle(row, bookmarkedIds)),
        origRows.map((row) => toOriginalPublic(row)),
        args.limit,
      );
      if (articles.length === 0) {
        articles = await latestFallback(
          ctx,
          args.limit,
          hiddenIds,
          bookmarkedIds,
          { byViews: true, imageOnly: true },
        );
      }
      return {
        articles,
        lastUpdated: await lastUpdatedIso(ctx),
        total: articles.length,
      };
    },
  }),

  listArticlesByDate: defineAction({
    description:
      "Lists the stories published on one Asia/Dhaka calendar date (the Archive). The archive keeps the newest 50,000 cached stories with no fixed day limit, so it reaches back as far as the accumulated cache does.",
    request: z.object({
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
      limit: z.number().int().positive().max(120).default(80),
      clientId: clientIdSchema.optional(),
    }),
    response: listResponse,
    async handler(ctx, args) {
      const db = ctx.db();
      const bookmarkedIds = await bookmarkedIdSet(ctx, args.clientId);
      // Dhaka is UTC+6 year-round (no daylight saving).
      const start = new Date(`${args.date}T00:00:00+06:00`);
      if (Number.isNaN(start.getTime())) {
        throw new Error("That date could not be read.");
      }
      // The regex admits impossible dates (2026-02-31), which Date
      // silently rolls into the next month — the archive then showed a
      // different day than the reader picked. Round-trip the parsed
      // instant back to a Dhaka calendar date and refuse a mismatch.
      const roundTrip = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Dhaka",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(start);
      if (roundTrip !== args.date) {
        throw new Error("That date could not be read.");
      }
      const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
      const { hiddenIds } = await loadPublicOverrides(ctx);
      const hidden = hiddenExclusion(hiddenIds);
      const dayWindow = and(
        gte(schema.articles.publishedAt, start),
        lt(schema.articles.publishedAt, end),
        ...(hidden ? [hidden] : []),
      );
      const rows = await db
        .select()
        .from(schema.articles)
        .where(dayWindow)
        .orderBy(desc(schema.articles.publishedAt))
        .limit(args.limit);
      // The true count for the day, not the page size: the archive's
      // intro line reads "{count} stories published", and on a busy
      // day the page cap used to make it understate the day.
      const countRows = await cachedRead(
        `archive-count:${args.date}:${hiddenIds.size}`,
        600_000,
        () =>
          db
            .select({ n: sql<number>`count(*)` })
            .from(schema.articles)
            .where(dayWindow),
      );
      // Originals published that Dhaka day belong in the archive
      // too, newest first with the wire stories.
      const { rows: origRows, total: origTotal } = await originalsInWindow(
        ctx,
        { since: start, until: end, limit: args.limit },
      );
      const articles = mergeByRecency(
        rows.map((row) => toArticle(row, bookmarkedIds)),
        origRows.map((row) => toOriginalPublic(row)),
        args.limit,
      );
      return {
        articles,
        lastUpdated: await lastUpdatedIso(ctx),
        total: (countRows[0]?.n ?? rows.length) + origTotal,
      };
    },
  }),

  listLiveUpdates: defineAction({
    description:
      "Lists the live blog stream: every story published in the last 12 hours across all wires, newest first, so the page reads as one rolling timeline of updates. The total is the true count of stories inside the 12-hour window, so the client can page ('show older updates') until nothing in the window is hidden. C7 (Batch C): the cap was 240 while a busy 12-hour window holds ~1,400 stories, so the oldest updates could never be reached — the cap is now 1,500.",
    request: z.object({
      limit: z.number().int().positive().max(1500).default(60),
      clientId: clientIdSchema.optional(),
    }),
    response: listResponse,
    async handler(ctx, args) {
      const db = ctx.db();
      const bookmarkedIds = await bookmarkedIdSet(ctx, args.clientId);
      const since = new Date(Date.now() - 12 * 60 * 60 * 1000);
      const { hiddenIds } = await loadPublicOverrides(ctx);
      const hidden = hiddenExclusion(hiddenIds);
      const windowCond = hidden
        ? and(gte(schema.articles.publishedAt, since), hidden)
        : gte(schema.articles.publishedAt, since);
      const countRows = await cachedRead(
        `live-count:${hiddenIds.size}`,
        60_000,
        () =>
          db
            .select({ n: sql<number>`count(*)` })
            .from(schema.articles)
            .where(windowCond),
      );
      const rows = await db
        .select()
        .from(schema.articles)
        .where(windowCond)
        .orderBy(desc(schema.articles.publishedAt))
        .limit(args.limit);
      // Originals published in the window join the rolling timeline
      // newest-first with the wire stories.
      const { rows: origRows, total: origTotal } = await originalsInWindow(
        ctx,
        { since, limit: args.limit },
      );
      let articles = mergeByRecency(
        rows.map((row) => toArticle(row, bookmarkedIds)),
        origRows.map((row) => toOriginalPublic(row)),
        args.limit,
      );
      let total = (countRows[0]?.n ?? 0) + origTotal;
      if (articles.length === 0) {
        // Frozen news (no stories in 12h): show the latest cached
        // stories instead of an empty live blog.
        articles = await latestFallback(
          ctx,
          args.limit,
          hiddenIds,
          bookmarkedIds,
        );
        total = articles.length;
      }
      return {
        articles,
        lastUpdated: await lastUpdatedIso(ctx),
        total,
      };
    },
  }),

  listFilterOptions: defineAction({
    description:
      "Lists the category-filter choices for a section (or the whole edition, or a search result set when a query is given): the publishers present and the most common story topics, each with its story count. Counts reflect the current result set — publisher counts are computed with the topic filter applied, and topic counts with the publisher filter applied, so the numbers always match what the reader would see.",
    request: z.object({
      section: z.enum(SECTIONS).default("front"),
      lang: z
        .enum(["en", "bn", "hi", "ur", "ar", "es", "fr", "de", "ru", "zh"])
        .optional(),
      query: z.string().trim().min(2).max(120).optional(),
      source: z.string().trim().min(1).max(120).optional(),
      topic: z.string().trim().min(1).max(120).optional(),
    }),
    response: z.object({
      sources: z.array(z.object({ name: z.string(), count: z.number() })),
      topics: z.array(
        z.object({ name: z.string(), label: z.string(), count: z.number() }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db();
      // Base conditions shared by both dimensions: the section (front =
      // the whole edition) and, for search, the query's text match.
      // Admin-hidden stories are excluded here too, so the filter
      // counts match what the reader actually sees.
      const baseConditions: SQL[] = [];
      const { hiddenIds } = await loadPublicOverrides(ctx);
      const hidden = hiddenExclusion(hiddenIds);
      if (hidden) baseConditions.push(hidden);
      if (args.section !== "front") {
        baseConditions.push(eq(schema.articles.section, args.section));
      }
      if (args.query) {
        const pattern = `%${args.query.replace(/[%_]/g, "")}%`;
        const textMatch = or(
          like(schema.articles.title, pattern),
          like(schema.articles.description, pattern),
        );
        if (textMatch) baseConditions.push(textMatch);
      }
      // Counts are aggregated in SQL: the cache holds up to 50,000
      // stories, and the previous implementation loaded every matching
      // row into memory twice per call just to count sources and
      // topics by hand.
      const countsFor = async (
        column: typeof schema.articles.source | typeof schema.articles.topic,
        extra: SQL[],
      ) =>
        db
          .select({ name: column, n: sql<number>`count(*)` })
          .from(schema.articles)
          .where(
            [...baseConditions, ...extra].length > 0
              ? and(...[...baseConditions, ...extra])
              : undefined,
          )
          .groupBy(column);
      // Each dimension's counts are computed after the OTHER filter is
      // applied, so the chips and the dropdown describe the result set
      // the reader is actually looking at.
      // Both aggregates group-by scan the whole (section) set —
      // the single most expensive public read. Cache 10 minutes;
      // filter chips may lag a refresh, headlines never do.
      const { sourceAgg, topicAgg } = await cachedRead(
        `filter-options:${args.section}:${args.query ?? ""}:${args.source ?? ""}:${args.topic ?? ""}:${hiddenIds.size}`,
        600_000,
        async () => ({
          sourceAgg: await countsFor(
            schema.articles.source,
            args.topic ? [eq(schema.articles.topic, args.topic)] : [],
          ),
          topicAgg: await countsFor(schema.articles.topic, [
            ...(args.source ? [sourceMatches(args.source)] : []),
            sql`${schema.articles.topic} IS NOT NULL`,
          ]),
        }),
      );
      // Merge casing variants of one publisher ("SAMAKAL" / "Samakal")
      // into a single filter entry: counts summed, the most common
      // casing kept as the label. Without this the filter listed the
      // same paper twice and each entry missed the other's stories.
      const mergedSources = new Map<
        string,
        { name: string; best: number; count: number }
      >();
      for (const row of sourceAgg) {
        if (!row.name) continue;
        const key = row.name.toLowerCase();
        const cur = mergedSources.get(key);
        if (!cur) {
          mergedSources.set(key, { name: row.name, best: row.n, count: row.n });
        } else {
          cur.count += row.n;
          if (row.n > cur.best) {
            cur.best = row.n;
            cur.name = row.name;
          }
        }
      }
      const sourceCounts = new Map<string, number>(
        [...mergedSources.values()].map((v) => [v.name, v.count]),
      );
      const topicCounts = new Map<string, number>();
      for (const row of topicAgg) {
        // Some feeds tag items with internal bookkeeping labels (Al
        // Jazeera's "Show Types", "internal-open-access-…") — those are
        // feed plumbing, not reader topics, so they never become filters.
        if (
          row.name &&
          !/^internal-/i.test(row.name) &&
          row.name.toLowerCase() !== "show types"
        ) {
          topicCounts.set(row.name, row.n);
        }
      }
      const byCountThenName = (
        a: { name: string; count: number },
        b: { name: string; count: number },
      ) => b.count - a.count || a.name.localeCompare(b.name);
      const topicList = [...topicCounts.entries()]
        .map(([name, count]) => ({ name, count }))
        .filter((t) => t.count >= 2)
        .sort(byCountThenName)
        .slice(0, 12);
      // When the reader's language is known, label each topic with its
      // cached translation (from any story carrying that topic) so the
      // filter reads in the chosen language too; the filter value stays
      // the original topic string.
      const labels = new Map<string, string>();
      if (args.lang && topicList.length > 0) {
        const txRows = await db
          .select({
            original: schema.articles.topic,
            translated: schema.articleTranslations.topic,
          })
          .from(schema.articleTranslations)
          .innerJoin(
            schema.articles,
            eq(schema.articleTranslations.articleId, schema.articles.id),
          )
          .where(
            and(
              eq(schema.articleTranslations.lang, args.lang),
              inArray(
                schema.articles.topic,
                topicList.map((t) => t.name),
              ),
            ),
          );
        for (const r of txRows) {
          if (r.original && r.translated && !labels.has(r.original)) {
            labels.set(r.original, r.translated);
          }
        }
        // Topics no translated story carries yet: translate one carrier
        // story per topic on demand (cached like every translation, so
        // this costs once per topic) rather than letting the filter
        // fall back to the original-language label.
        const unlabeled = topicList.filter((t) => !labels.has(t.name));
        if (unlabeled.length > 0 && args.lang) {
          try {
            const carriers: ArticleRow[] = [];
            for (const t of unlabeled) {
              const carrier = await db
                .select()
                .from(schema.articles)
                .where(eq(schema.articles.topic, t.name))
                .limit(1);
              if (carrier[0]) carriers.push(carrier[0]);
            }
            if (carriers.length > 0) {
              const fresh = await translateAndCache(ctx, args.lang, carriers);
              const freshById = new Map(fresh.map((f) => [f.id, f]));
              for (const c of carriers) {
                const entry = freshById.get(c.id);
                if (c.topic && entry?.topic) labels.set(c.topic, entry.topic);
              }
            }
          } catch (err) {
            console.error(
              "listFilterOptions topic label translation failed:",
              err,
            );
          }
        }
      }
      return {
        sources: [...sourceCounts.entries()]
          .map(([name, count]) => ({ name, count }))
          .sort(byCountThenName),
        topics: topicList
          .map((t) => ({
            name: t.name,
            label: labels.get(t.name) ?? t.name,
            count: t.count,
          }))
          // Never print a Bangla-script label outside the Bangla
          // edition: a topic whose label is still untranslated stays
          // out of the filter until a translation lands.
          .filter(
            (t) =>
              !args.lang ||
              args.lang === "bn" ||
              !/[\u0980-\u09FF]/.test(t.label),
          ),
      };
    },
  }),

  getNewsletterStatus: defineAction({
    description:
      "Reports the newsletter's state for the signup box: how many readers are subscribed and when the last Morning Briefing email went out (and to how many).",
    request: z.object({}),
    response: z.object({
      subscriberCount: z.number(),
      lastBriefingAt: z.string().nullable(),
      lastBriefingRecipients: z.number(),
    }),
    async handler(ctx) {
      const db = ctx.db();
      const { countRows, sends } = await cachedRead(
        "newsletter-status",
        300_000,
        async () => ({
          countRows: await db
            .select({ n: sql<number>`count(*)` })
            .from(schema.newsletterSubscribers),
          sends: await db
            .select()
            .from(schema.briefingSends)
            .orderBy(desc(schema.briefingSends.sentAt))
            .limit(1),
        }),
      );
      const last = sends[0];
      return {
        subscriberCount: countRows[0]?.n ?? 0,
        lastBriefingAt: last ? last.sentAt.toISOString() : null,
        lastBriefingRecipients: last ? last.recipients : 0,
      };
    },
  }),

  sendMorningBriefing: defineAction({
    description:
      "Emails The Morning Briefing — the day's most-read stories — to every newsletter subscriber from info@thebangladeshtimes.asf.run via Resend. Each subscriber gets only the topics they picked (empty choice means every topic). Runs on the daily 7:00 AM Asia/Dhaka schedule. C2 (Batch C): it is cron-only — the public signup box no longer triggers it, and over HTTP (api/actions.ts) only a request carrying the cron secret may invoke it; a manual send is an admin-panel action instead. A no-op when today's briefing already went out or when nobody is subscribed. H14: honours the admin briefing setting — when briefing_enabled is 0 in admin_settings the scheduled send is skipped and reports status disabled instead of sending.",
    request: z.object({}),
    response: z.object({
      status: z.enum(["sent", "already_sent", "no_subscribers", "disabled"]),
      recipients: z.number(),
      stories: z.number(),
      dateKey: z.string(),
    }),
    privileged: ["sendBriefingEmail"],
    async handler(ctx) {
      const db = ctx.db();
      const { key: dateKey, label: dateLabel } = dhakaToday();

      // H14: the scheduled send honours the admin setting. A missing
      // setting (or a missing admin_settings table) means enabled —
      // the daily 07:00 briefing must keep going out by default.
      let briefingDisabled = false;
      try {
        briefingDisabled =
          (await getSetting(ctx, "briefing_enabled")) === "0";
      } catch {
        briefingDisabled = false;
      }
      if (briefingDisabled) {
        return {
          status: "disabled" as const,
          recipients: 0,
          stories: 0,
          dateKey,
        };
      }

      const already = await db
        .select()
        .from(schema.briefingSends)
        .where(eq(schema.briefingSends.dateKey, dateKey))
        .limit(1);
      if (already[0] && already[0].recipients > 0) {
        return {
          status: "already_sent" as const,
          recipients: already[0].recipients,
          stories: 0,
          dateKey,
        };
      }
      if (already[0]) {
        // A row with zero recipients is a claim left by a send that
        // started but never finished recording (see the claim step
        // below). A fresh claim means another send is in flight right
        // now — report it as today's send rather than doubling it. A
        // stale claim (15+ minutes) belongs to a send that died
        // mid-flight; clear it so today can still go out.
        const claimAge = Date.now() - already[0].sentAt.getTime();
        if (claimAge < 15 * 60 * 1000) {
          return {
            status: "already_sent" as const,
            recipients: 0,
            stories: 0,
            dateKey,
          };
        }
        await db
          .delete(schema.briefingSends)
          .where(eq(schema.briefingSends.dateKey, dateKey));
      }

      const subscriberRows = await db
        .select({
          email: schema.newsletterSubscribers.email,
          topics: schema.newsletterSubscribers.topics,
        })
        .from(schema.newsletterSubscribers)
        .orderBy(schema.newsletterSubscribers.id);
      if (subscriberRows.length === 0) {
        return {
          status: "no_subscribers" as const,
          recipients: 0,
          stories: 0,
          dateKey,
        };
      }

      // Group subscribers by their topic choice: one email per group,
      // each with only that group's topics. An empty choice (or a
      // stored NULL from before topics existed) means every topic.
      const groups = new Map<string, { topics: string[] | null; emails: string[] }>();
      for (const row of subscriberRows) {
        const picked = parseStoredTopics(row.topics);
        const key = picked.length === 0 ? "" : picked.join(",");
        const group = groups.get(key) ?? {
          topics: picked.length === 0 ? null : picked,
          emails: [],
        };
        group.emails.push(row.email);
        groups.set(key, group);
      }

      const [weather, prayers] = await Promise.all([
        fetchWeather().catch(() => [] as CityWeather[]),
        fetchPrayerTimes().catch(
          () => ({ cities: [] as CityPrayers[], hijriDate: null }),
        ),
      ]);

      // One composed mail per group; a group with no stories in its
      // topics at all is skipped (an empty briefing helps nobody).
      const mailings: { emails: string[]; body: string; htmlBody: string; storyCount: number }[] = [];
      for (const group of groups.values()) {
        const stories = await pickBriefingStories(db, group.topics);
        if (stories.length === 0) continue;
        mailings.push({
          emails: group.emails,
          body: composeBriefingBody({
            dateLabel,
            stories,
            weather,
            prayers: prayers.cities,
          }),
          htmlBody: composeBriefingHtml({
            dateLabel,
            stories,
            weather,
            prayers: prayers.cities,
          }),
          storyCount: stories.length,
        });
      }
      if (mailings.length === 0) {
        throw new Error(
          "There are no stories in the cache to send yet — refresh the feed first.",
        );
      }
      const totalStories = mailings.reduce((n, m) => n + m.storyCount, 0);

      // Claim the day BEFORE sending: the sends-log row goes in first
      // (recipients 0 = "in flight"), atomically — if this insert
      // loses a race with a concurrent call (the cron and the signup
      // box's send-now landing together), that call owns today and
      // this one stands down, so no subscriber ever gets two copies.
      const claimed = await db
        .insert(schema.briefingSends)
        .values({ dateKey, recipients: 0, sentAt: new Date() })
        .onConflictDoNothing()
        .returning({ id: schema.briefingSends.id });
      if (claimed.length === 0) {
        const winner = await db
          .select()
          .from(schema.briefingSends)
          .where(eq(schema.briefingSends.dateKey, dateKey))
          .limit(1);
        return {
          status: "already_sent" as const,
          recipients: winner[0]?.recipients ?? 0,
          stories: 0,
          dateKey,
        };
      }

      // The mail handler accepts at most 500 recipients per send, so
      // a list larger than that goes out in chunks — previously the
      // whole list went in one call, and past 500 subscribers the
      // briefing would simply have failed every day. Each topic group
      // goes out as its own mail, chunked the same way.
      let sentTotal = 0;
      let sendError: string | null = null;
      for (const mailing of mailings) {
        if (sendError !== null) break;
        for (let i = 0; i < mailing.emails.length; i += 500) {
          const chunk = mailing.emails.slice(i, i + 500);
          const result = await ctx.executePrivileged(
            "sendBriefingEmail",
            {
              recipients: chunk,
              subject: `The Morning Briefing — ${dateLabel}`,
              body: mailing.body,
              htmlBody: mailing.htmlBody,
            },
          );
          if (!result.ok) {
            sendError =
              result.error ??
              "The briefing email could not be sent. Please try again later.";
            break;
          }
          sentTotal += result.sentCount;
        }
      }
      if (sendError !== null) {
        if (sentTotal > 0) {
          // Some subscribers already have today's briefing: record
          // the partial send so a retry can never mail them twice,
          // and report what actually went out.
          await db
            .update(schema.briefingSends)
            .set({ recipients: sentTotal, sentAt: new Date() })
            .where(eq(schema.briefingSends.dateKey, dateKey));
          ctx.invalidateQueries();
          return {
            status: "sent" as const,
            recipients: sentTotal,
            stories: totalStories,
            dateKey,
          };
        }
        // Nothing went out: release the claim so a later call (or
        // tomorrow's run) can try again.
        await db
          .delete(schema.briefingSends)
          .where(eq(schema.briefingSends.dateKey, dateKey));
        throw new Error(sendError);
      }
      await db
        .update(schema.briefingSends)
        .set({ recipients: sentTotal, sentAt: new Date() })
        .where(eq(schema.briefingSends.dateKey, dateKey));
      ctx.invalidateQueries();
      return {
        status: "sent" as const,
        recipients: sentTotal,
        stories: totalStories,
        dateKey,
      };
    },
  }),

  subscribeNewsletter: defineAction({
    description:
      "Adds a reader's email to the newsletter list, with their chosen briefing topics (empty means every topic); reports whether the address was already on it. Subscribing again with new topics updates the stored choice.",
    request: z.object({
      email: z
        .string()
        .trim()
        .min(3, "Please enter your email address.")
        .max(254)
        .email("Please enter a valid email address."),
      topics: z.array(z.string()).max(10).default([]),
    }),
    response: z.object({
      ok: z.literal(true),
      alreadySubscribed: z.boolean(),
      topics: z.array(z.string()),
    }),
    async handler(
      ctx,
      args,
    ): Promise<{ ok: true; alreadySubscribed: boolean; topics: string[] }> {
      await requireWritableSite(ctx);
      checkNewsletterRate(ctx, args.email);
      const db = ctx.db();
      const email = args.email.toLowerCase();
      const topics = normalizeTopics(args.topics);
      const existing = await db
        .select({ id: schema.newsletterSubscribers.id })
        .from(schema.newsletterSubscribers)
        .where(eq(schema.newsletterSubscribers.email, email))
        .limit(1);
      if (existing[0]) {
        // Re-subscribing is how a reader changes their topics: keep
        // the stored choice unless a new one came with the request.
        if (args.topics.length > 0) {
          await db
            .update(schema.newsletterSubscribers)
            .set({ topics: JSON.stringify(topics) })
            .where(eq(schema.newsletterSubscribers.email, email));
        }
        const stored = await db
          .select({ topics: schema.newsletterSubscribers.topics })
          .from(schema.newsletterSubscribers)
          .where(eq(schema.newsletterSubscribers.email, email))
          .limit(1);
        return {
          ok: true,
          alreadySubscribed: true,
          topics: parseStoredTopics(stored[0]?.topics ?? null),
        };
      }
      await db.insert(schema.newsletterSubscribers).values({
        email,
        topics: topics.length > 0 ? JSON.stringify(topics) : null,
      });
      return { ok: true, alreadySubscribed: false, topics };
    },
  }),

  getNewsletterPreferences: defineAction({
    description:
      "Reports whether an email is on the newsletter list and which briefing topics it chose (an empty list means every topic).",
    request: z.object({
      email: z
        .string()
        .trim()
        .min(3, "Please enter your email address.")
        .max(254)
        .email("Please enter a valid email address."),
    }),
    response: z.object({
      subscribed: z.boolean(),
      topics: z.array(z.string()),
    }),
    async handler(ctx, args) {
      checkNewsletterRate(ctx, args.email);
      const db = ctx.db();
      const email = args.email.toLowerCase();
      const rows = await db
        .select({ topics: schema.newsletterSubscribers.topics })
        .from(schema.newsletterSubscribers)
        .where(eq(schema.newsletterSubscribers.email, email))
        .limit(1);
      if (!rows[0]) return { subscribed: false, topics: [] as string[] };
      return {
        subscribed: true,
        topics: parseStoredTopics(rows[0].topics),
      };
    },
  }),

  updateNewsletterTopics: defineAction({
    description:
      "Changes which topics a subscriber's Morning Briefing covers (empty means every topic). The address must already be on the list.",
    request: z.object({
      email: z
        .string()
        .trim()
        .min(3, "Please enter your email address.")
        .max(254)
        .email("Please enter a valid email address."),
      topics: z.array(z.string()).max(10).default([]),
    }),
    response: z.object({
      ok: z.literal(true),
      updated: z.boolean(),
      topics: z.array(z.string()),
    }),
    async handler(
      ctx,
      args,
    ): Promise<{ ok: true; updated: boolean; topics: string[] }> {
      await requireWritableSite(ctx);
      checkNewsletterRate(ctx, args.email);
      const db = ctx.db();
      const email = args.email.toLowerCase();
      const topics = normalizeTopics(args.topics);
      const existing = await db
        .select({ id: schema.newsletterSubscribers.id })
        .from(schema.newsletterSubscribers)
        .where(eq(schema.newsletterSubscribers.email, email))
        .limit(1);
      if (!existing[0]) {
        return { ok: true as const, updated: false, topics: [] as string[] };
      }
      await db
        .update(schema.newsletterSubscribers)
        .set({ topics: topics.length > 0 ? JSON.stringify(topics) : null })
        .where(eq(schema.newsletterSubscribers.email, email));
      return { ok: true as const, updated: true, topics };
    },
  }),

  unsubscribeNewsletter: defineAction({
    description: "Removes a reader's email from the newsletter list.",
    request: z.object({
      email: z
        .string()
        .trim()
        .min(3, "Please enter your email address.")
        .max(254)
        .email("Please enter a valid email address."),
    }),
    response: z.object({ ok: z.literal(true), removed: z.boolean() }),
    async handler(ctx, args): Promise<{ ok: true; removed: boolean }> {
      checkNewsletterRate(ctx, args.email);
      const db = ctx.db();
      const email = args.email.toLowerCase();
      const existing = await db
        .select({ id: schema.newsletterSubscribers.id })
        .from(schema.newsletterSubscribers)
        .where(eq(schema.newsletterSubscribers.email, email))
        .limit(1);
      if (!existing[0]) return { ok: true, removed: false };
      await db
        .delete(schema.newsletterSubscribers)
        .where(eq(schema.newsletterSubscribers.email, email));
      return { ok: true, removed: true };
    },
  }),

  /* ------------------------- push subscriptions ------------------------- */
  //
  // Browser push notifications (Web Push / VAPID). A reader who taps
  // "Allow notifications" registers their browser's push subscription
  // (endpoint + p256dh/auth keys) in push_subscriptions; the admin
  // Push page then delivers to those endpoints with the VAPID keys
  // (server/src/webpush.ts). The public key is public by design — it
  // is what the browser needs to create the subscription — so
  // getPushVapidKey returns it; when the keys are not set it honestly
  // reports configured: false and the subscribe button stays hidden.
  // Subscriptions are stored per endpoint (upsert), carry no name or
  // email, and are deleted when the push service answers 404/410.

  getPushVapidKey: defineAction({
    description:
      "Returns the VAPID public key the browser needs to subscribe to push notifications, or configured: false when the keys are not set on the server.",
    request: z.object({}),
    response: z.object({
      configured: z.boolean(),
      publicKey: z.string().nullable(),
    }),
    async handler() {
      const publicKey = process.env.VAPID_PUBLIC_KEY ?? "";
      if (!publicKey) return { configured: false, publicKey: null };
      return { configured: true, publicKey };
    },
  }),

  savePushSubscription: defineAction({
    description:
      "Saves (or refreshes) one browser's push subscription so the admin can send it breaking-news pushes. Same endpoint twice updates the stored keys instead of duplicating the row.",
    request: z.object({
      endpoint: z.string().trim().min(1).max(2000).url(),
      p256dh: z
        .string()
        .trim()
        .min(1)
        .max(200)
        .regex(/^[A-Za-z0-9_-]+$/, "p256dh must be base64url."),
      auth: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .regex(/^[A-Za-z0-9_-]+$/, "auth must be base64url."),
    }),
    response: z.object({ ok: z.literal(true), subscribed: z.boolean() }),
    async handler(
      ctx,
      args,
    ): Promise<{ ok: true; subscribed: boolean }> {
      await requireWritableSite(ctx);
      const db = ctx.db();
      const existing = await db
        .select({ id: schema.pushSubscriptions.id })
        .from(schema.pushSubscriptions)
        .where(eq(schema.pushSubscriptions.endpoint, args.endpoint))
        .limit(1);
      if (existing[0]) {
        await db
          .update(schema.pushSubscriptions)
          .set({
            p256dh: args.p256dh,
            auth: args.auth,
            userAgent: ctx.userAgent ?? null,
            lastSeenAt: new Date(),
          })
          .where(eq(schema.pushSubscriptions.id, existing[0].id));
      } else {
        await db.insert(schema.pushSubscriptions).values({
          endpoint: args.endpoint,
          p256dh: args.p256dh,
          auth: args.auth,
          userAgent: ctx.userAgent ?? null,
        });
      }
      return { ok: true, subscribed: true };
    },
  }),

  removePushSubscription: defineAction({
    description:
      "Removes one browser's push subscription (reader turned notifications off).",
    request: z.object({
      endpoint: z.string().trim().min(1).max(2000).url(),
    }),
    response: z.object({ ok: z.literal(true), removed: z.boolean() }),
    async handler(ctx, args): Promise<{ ok: true; removed: boolean }> {
      const db = ctx.db();
      const existing = await db
        .select({ id: schema.pushSubscriptions.id })
        .from(schema.pushSubscriptions)
        .where(eq(schema.pushSubscriptions.endpoint, args.endpoint))
        .limit(1);
      if (!existing[0]) return { ok: true, removed: false };
      await db
        .delete(schema.pushSubscriptions)
        .where(eq(schema.pushSubscriptions.id, existing[0].id));
      return { ok: true, removed: true };
    },
  }),

  /* ------------------------- house ads (public) ------------------------- */
  //
  // The admin panel's Ads page saves house ads (Admin → Ads) into the
  // ads table — and until now that was where they stopped: no public
  // action ever read them, so an ad the owner added never appeared on
  // the site. These three actions close that loop. Only the owner's
  // own house ads are ever served: no third-party ad network, no
  // Monetag, no tracking beyond the ad's own impression/click
  // counters. An ad renders only while it is enabled and inside its
  // schedule (startsAt/endsAt); disabling or deleting it in the panel
  // removes it from the public site on the next fetch.
  //
  // Slots (both namings the panel uses): homepage-top, homepage-middle
  // / between-sections, article-top / story-top, article-bottom /
  // story-middle, sidebar, footer. Unknown slot values are served
  // back unchanged — the client renders only slots it knows.

  listActiveAds: defineAction({
    description:
      "Lists the house ads that are live right now for the public site: enabled, and inside their start/end schedule. No token needed — only what readers may see is returned (no internal counters).",
    request: z.object({}),
    response: z.object({
      ads: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          slot: z.string(),
          code: z.string(),
          imageUrl: z.string().nullable(),
          targetUrl: z.string().nullable(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db();
      let rows: (typeof schema.ads.$inferSelect)[];
      try {
        rows = await db.select().from(schema.ads).orderBy(asc(schema.ads.id));
      } catch (err) {
        if (err instanceof Error && /no such table/i.test(err.message)) {
          return { ads: [] };
        }
        throw err;
      }
      const now = Date.now();
      const live = rows.filter((r) => {
        if (r.active !== 1) return false;
        if (r.startsAt && r.startsAt.getTime() > now) return false;
        if (r.endsAt && r.endsAt.getTime() < now) return false;
        return true;
      });
      return {
        ads: live.map((r) => ({
          id: r.id,
          name: r.name,
          slot: r.slot,
          // H17 — defence in depth: even a malicious row written
          // before sanitising existed is cleaned here, at serve time,
          // before it can reach a reader's browser. Unsafe link /
          // image URLs are dropped the same way.
          code: sanitizeAdHtml(r.code ?? ""),
          imageUrl: safeAdUrl(r.imageUrl),
          targetUrl: safeAdUrl(r.targetUrl),
        })),
      };
    },
  }),

  recordAdImpression: defineAction({
    description:
      "Counts one real render of a live house ad (the public site calls it once per ad per visit). Increments only — it never reads or returns any ad data.",
    request: z.object({ adId: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      try {
        const db = ctx.db();
        await db
          .update(schema.ads)
          .set({ impressions: sql`${schema.ads.impressions} + 1` })
          .where(eq(schema.ads.id, args.adId));
      } catch {
        // Counter write must never error the reader's page.
      }
      return { ok: true };
    },
  }),

  recordAdClick: defineAction({
    description:
      "Counts one reader click on a live house ad. Increments only — it never reads or returns any ad data.",
    request: z.object({ adId: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      try {
        const db = ctx.db();
        await db
          .update(schema.ads)
          .set({ clicks: sql`${schema.ads.clicks} + 1` })
          .where(eq(schema.ads.id, args.adId));
      } catch {
        // Counter write must never error the reader's page.
      }
      return { ok: true };
    },
  }),

  listBreaking: defineAction({
    description:
      "Lists the stories the admin marked as breaking (article_overrides breaking flag for wire stories, the breaking flag on published originals), newest first, plus the homepage's chosen breaking story first when one is set (homepage.breaking_article_id — a wire story id or an original's real id). The breaking banner reads this first and falls back to the freshest wires when nothing is flagged — so a breaking flag set in the panel actually leads the banner.",
    request: z.object({
      limit: z.number().int().positive().max(10).default(10),
      clientId: clientIdSchema.optional(),
    }),
    response: listResponse,
    async handler(ctx, args) {
      const db = ctx.db();
      // Speed (Batch B2-5): batch the independent reads (see
      // listArticles) — same rows, same order. The publish trigger
      // still runs before the originals select below.
      const pinnedSetting = getSetting(
        ctx,
        "homepage.breaking_article_id",
      ).catch(() => null);
      const [bookmarkedIds, { hiddenIds, breakingIds }, pinnedRaw] =
        await Promise.all([
          bookmarkedIdSet(ctx, args.clientId),
          loadPublicOverrides(ctx),
          pinnedSetting,
        ]);
      // The homepage's chosen breaking story, if one is set. The id
      // is a real id: a wire story's id, or an original's real id.
      let pinnedId: number | null = null;
      const n = pinnedRaw ? Number(pinnedRaw) : NaN;
      if (Number.isInteger(n) && n > 0) pinnedId = n;
      const ids = new Set<number>(breakingIds);
      if (pinnedId !== null) ids.add(pinnedId);
      const wanted = [...ids].filter((id) => !hiddenIds.has(id));
      const rows =
        wanted.length > 0
          ? await db
              .select()
              .from(schema.articles)
              .where(inArray(schema.articles.id, wanted))
              .orderBy(desc(schema.articles.publishedAt))
          : [];
      const byId = new Map(rows.map((r) => [r.id, r]));
      // Originals flagged breaking in the panel carry their own
      // breaking flag (original_articles.breaking), so they belong
      // in the banner with the same ranking as wire stories — and
      // the pinned story may itself be an original.
      await publishDueOriginals(ctx);
      let origRows: (typeof schema.originalArticles.$inferSelect)[] = [];
      try {
        const due = originalDueCondition();
        const conds: SQL[] = [
          eq(schema.originalArticles.status, "published"),
          eq(schema.originalArticles.breaking, 1),
        ];
        if (due) conds.push(due);
        origRows = await db
          .select()
          .from(schema.originalArticles)
          .where(and(...conds))
          .orderBy(desc(schema.originalArticles.publishedAt));
      } catch (err) {
        if (!(err instanceof Error && /no such table/i.test(err.message))) {
          throw err;
        }
      }
      const [pinnedOrig, lastUpdated] = await Promise.all([
        pinnedId !== null && !byId.has(pinnedId)
          ? liveOriginalById(ctx, pinnedId)
          : Promise.resolve(null),
        lastUpdatedIso(ctx),
      ]);
      if (rows.length === 0 && origRows.length === 0 && !pinnedOrig) {
        return { articles: [], lastUpdated, total: 0 };
      }
      const ordered: ArticleOut[] = [];
      // Pinned story first, then the rest newest first.
      const pinnedRss = pinnedId !== null ? byId.get(pinnedId) : undefined;
      if (pinnedRss) ordered.push(toArticle(pinnedRss, bookmarkedIds));
      if (pinnedOrig) ordered.push(toOriginalPublic(pinnedOrig));
      const rest = mergeByRecency(
        rows
          .filter((r) => r.id !== pinnedId)
          .map((row) => toArticle(row, bookmarkedIds)),
        origRows
          .filter((r) => r.id !== pinnedId)
          .map((row) => toOriginalPublic(row)),
        args.limit,
      );
      ordered.push(...rest);
      const slice = ordered.slice(0, args.limit);
      return {
        articles: slice,
        lastUpdated,
        total: slice.length,
      };
    },
  }),

  translateArticles: defineAction({
    description:
      "Returns headline and summary translations for a batch of stories in one interface language, for readers who switched the portal's language. Translations are produced once by the model and cached in article_translations, so repeat reads are free; stories already in the requested language come back untranslated and are simply absent from the result.",
    request: z.object({
      lang: z.enum(["en", "bn", "hi", "ur", "ar", "es", "fr", "de", "ru", "zh"]),
      ids: z.array(z.number().int().positive()).min(1).max(40),
    }),
    response: z.object({
      translations: z.array(
        z.object({
          id: z.number(),
          title: z.string(),
          description: z.string(),
          topic: z.string().nullable(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db();
      const ids = [...new Set(args.ids)];
      const rows = await db
        .select()
        .from(schema.articles)
        .where(inArray(schema.articles.id, ids));
      const wanted = rows.filter((r) => r.language !== args.lang);
      if (wanted.length === 0) return { translations: [] };

      // No translation provider on this deployment: return the
      // (empty) honest answer instead of throwing — the reader
      // shows these stories in their original words (see the
      // client's translationConfigured gate) rather than failing
      // the language switch, and nothing here is a fake
      // translation.
      if (!ctx.inference.configured) return { translations: [] };

      const cached = await db
        .select()
        .from(schema.articleTranslations)
        .where(
          and(
            inArray(
              schema.articleTranslations.articleId,
              wanted.map((r) => r.id),
            ),
            eq(schema.articleTranslations.lang, args.lang),
          ),
        );
      const byId = new Map(
        cached.map((c) => [
          c.articleId,
          {
            id: c.articleId,
            title: c.title,
            description: c.description,
            topic: c.topic,
          },
        ]),
      );
      const missing = wanted.filter((r) => !byId.has(r.id));
      if (missing.length === 0) {
        return { translations: [...byId.values()] };
      }

      const fresh = await translateAndCache(ctx, args.lang, missing);
      return { translations: [...byId.values(), ...fresh] };
    },
  }),

  getArticleBody: defineAction({
    description:
      "Returns the full text of one story for the reader view: the article's own paragraphs fetched from the publisher's page (cached after the first fetch, and translated into the reader's language on demand), or status \"unavailable\" when the page cannot be read — the reader then shows the wire summary plus the link to the story at its source. In a non-English language a body that could not be translated falls back to the original paragraphs instead of \"unavailable\"; when translations are not configured on this deployment at all, the original paragraphs are shown in every language including English, so a missing key never empties the reader. The response names bodyLanguage — the language the paragraphs are actually in — so the reader can say when the original words are shown instead of a translation. Also returns related stories: more from the same publisher first, then the same topic, then the same section.",
    request: z.object({
      articleId: z.number().int().positive(),
      lang: z.enum(["en", "bn", "hi", "ur", "ar", "es", "fr", "de", "ru", "zh"]),
      clientId: clientIdSchema.optional(),
    }),
    response: articleBodyResponse,
    async handler(
      ctx,
      args,
    ): Promise<z.infer<typeof articleBodyResponse>> {
      const db = ctx.db();
      // C6: an original article's public id is offset by
      // ORIGINAL_ID_OFFSET and its body lives in original_articles —
      // the RSS lookup below can never find it. Serve the stored body
      // directly (split on blank lines), with related originals and
      // RSS stories from the same section.
      const origId = originalIdFromPublicId(args.articleId);
      if (origId !== null) {
        const origRows = await db
          .select()
          .from(schema.originalArticles)
          .where(
            and(
              eq(schema.originalArticles.id, origId),
              eq(schema.originalArticles.status, "published"),
            ),
          )
          .limit(1);
        const orig = origRows[0];
        if (!orig) throw new Error("That story is no longer available.");
        const paragraphs = orig.body
          .split(/\n\s*\n/)
          .map((p) => p.trim())
          .filter((p) => p.length > 0);
        const bookmarkedIds = await bookmarkedIdSet(ctx, args.clientId);
        const related: ArticleOut[] = [];
        for (const other of await publishedOriginals(ctx, orig.section)) {
          if (other.id === orig.id || related.length >= 4) continue;
          related.push(toOriginalPublic(other));
        }
        if (related.length < 4) {
          const rssRows = await db
            .select()
            .from(schema.articles)
            .where(eq(schema.articles.section, orig.section))
            .orderBy(desc(schema.articles.publishedAt))
            .limit(4);
          for (const row of rssRows) {
            if (related.length >= 4) break;
            related.push(toArticle(row, bookmarkedIds));
          }
        }
        return {
          status: paragraphs.length > 0 ? "ok" : "unavailable",
          paragraphs,
          // An original's body is stored in its own language and is
          // served as-is in every edition — the reader says so.
          bodyLanguage: orig.language,
          related,
        };
      }
      const rows = await db
        .select()
        .from(schema.articles)
        .where(eq(schema.articles.id, args.articleId))
        .limit(1);
      const article = rows[0];
      if (!article) throw new Error("That story is no longer available.");

      // Related coverage from the cache itself: the same publisher
      // first, then the same topic, then the same section — newest
      // first, never the story itself.
      const bookmarkedIds = await bookmarkedIdSet(ctx, args.clientId);
      const related: ArticleRow[] = [];
      const relatedSeen = new Set<number>([article.id]);
      const addRelated = (pool: ArticleRow[]) => {
        for (const row of pool) {
          if (related.length >= 4) return;
          if (relatedSeen.has(row.id)) continue;
          relatedSeen.add(row.id);
          related.push(row);
        }
      };
      addRelated(
        await db
          .select()
          .from(schema.articles)
          .where(
            and(
              ne(schema.articles.id, article.id),
              eq(schema.articles.source, article.source),
            ),
          )
          .orderBy(desc(schema.articles.publishedAt))
          .limit(4),
      );
      if (related.length < 4 && article.topic) {
        addRelated(
          await db
            .select()
            .from(schema.articles)
            .where(
              and(
                ne(schema.articles.id, article.id),
                eq(schema.articles.topic, article.topic),
              ),
            )
            .orderBy(desc(schema.articles.publishedAt))
            .limit(4),
        );
      }
      if (related.length < 4) {
        addRelated(
          await db
            .select()
            .from(schema.articles)
            .where(
              and(
                ne(schema.articles.id, article.id),
                eq(schema.articles.section, article.section),
              ),
            )
            .orderBy(desc(schema.articles.publishedAt))
            .limit(4),
        );
      }

      let paragraphs: string[] | null = null;
      // The language the returned paragraphs are actually in: the
      // requested language while they come from a translation, the
      // story's own language whenever the original words are served
      // instead (see the fallbacks below).
      let bodyLanguage: string = args.lang;
      if (args.lang === article.language) {
        paragraphs = await ensureOriginalBody(ctx, article);
      } else {
        const cached = await getBodyRow(ctx, article.id, args.lang);
        if (cached?.status === "ok") {
          const paras = parseBodyParagraphs(cached);
          if (paras.length > 0) paragraphs = paras;
        }
        // A translation that failed recently is not retried on every
        // open: the failure is cached like a failed page fetch and
        // honoured for the same six hours, so one untranslatable story
        // cannot bill a full body translation to every reader who
        // opens it.
        const recentFailure =
          cached?.status === "failed" &&
          Date.now() - cached.fetchedAt.getTime() < BODY_FAILURE_RETRY_MS;
        if (!paragraphs && !recentFailure) {
          const original = await ensureOriginalBody(ctx, article);
          if (original) {
            let translationNotConfigured = false;
            try {
              paragraphs = await dedupeBodyWork(
                `body:${article.id}:${args.lang}`,
                () => translateBodyAndCache(ctx, article, args.lang, original),
              );
            } catch (err) {
              // Translations are not configured on this deployment
              // at all (no key): the story still reads, in its
              // original words, in every language including English
              // — hiding it would leave the reader with nothing
              // when no translation can ever arrive. A merely
              // failed translation stays unavailable so the next
              // open retries it.
              if (err instanceof TranslationUnavailableError) {
                translationNotConfigured = true;
                paragraphs = original;
                bodyLanguage = article.language;
              } else {
                paragraphs = null;
              }
            }
            if (!paragraphs && !translationNotConfigured) {
              // A merely failed translation is cached as failed so
              // the next open retries it after the six-hour window.
              // A missing key is not cached: the failure belongs to
              // the deployment, not the story, and caching it would
              // delay translation for six hours after the key lands.
              await storeBodyRow(ctx, article.id, args.lang, [], "failed");
            }
          }
        }
        // Fallback (non-English only): a body that could not be
        // translated still reads in its original words — switching
        // language must never empty the reader. English keeps the
        // strict rule: an untranslated Bangla body stays
        // "unavailable" and the reader shows the English summary.
        // The reader is told the body is in the original language
        // (bodyLanguage), so the fallback is never silent.
        if (!paragraphs && args.lang !== "en") {
          paragraphs = await ensureOriginalBody(ctx, article);
          if (paragraphs) bodyLanguage = article.language;
        }
      }

      return {
        status: paragraphs && paragraphs.length > 0 ? "ok" : "unavailable",
        paragraphs: paragraphs ?? [],
        bodyLanguage,
        related: related.map((row) => toArticle(row, bookmarkedIds)),
      };
    },
  }),

  listBookmarks: defineAction({
    description:
      "Lists the reader's saved articles, most recently saved first. C4 (Batch C): per-reader — only the caller's own saves are returned.",
    request: z.object({ clientId: clientIdSchema }),
    response: listResponse,
    async handler(ctx, args) {
      const db = ctx.db();
      const rows = await db
        .select({ article: schema.articles })
        .from(schema.bookmarks)
        .innerJoin(schema.articles, eq(schema.bookmarks.articleId, schema.articles.id))
        .where(eq(schema.bookmarks.clientId, args.clientId))
        .orderBy(desc(schema.bookmarks.createdAt));
      const { hiddenIds } = await loadPublicOverrides(ctx);
      const visible = rows.filter((r) => !hiddenIds.has(r.article.id));
      const ids = new Set(visible.map((r) => r.article.id));
      return {
        articles: visible.map((r) => toArticle(r.article, ids)),
        lastUpdated: await lastUpdatedIso(ctx),
        total: visible.length,
      };
    },
  }),

  submitContactMessage: defineAction({
    description:
      "Stores a message sent through the Contact page form (name, email, subject, message) so the portal's team can read it and reply to the sender's address.",
    request: z.object({
      name: z
        .string()
        .trim()
        .min(1, "Please enter your name.")
        .max(120, "Please keep your name under 120 characters."),
      email: z
        .string()
        .trim()
        .min(3, "Please enter your email address.")
        .max(254)
        .email("Please enter a valid email address."),
      subject: z
        .string()
        .trim()
        .min(1, "Please enter a subject.")
        .max(200, "Please keep the subject under 200 characters."),
      message: z
        .string()
        .trim()
        .min(10, "Please write a message of at least 10 characters.")
        .max(5000, "Please keep your message under 5,000 characters."),
      // Under Attack Mode only: the site's own bot challenge
      // (siteBotChallenge). Ignored in Normal mode.
      botChallengeToken: z.string().optional(),
      botChallengeAnswer: z.string().optional(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const mode = await requireWritableSite(ctx);
      await requireBotCheckIfUnderAttack(ctx, mode, args);
      const db = ctx.db();
      // The form is public and unauthenticated: without a throttle a
      // single script could grow the messages table without bound.
      // A burst past any plausible human rate is refused; the team's
      // real messages are unaffected.
      const recent = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.contactMessages)
        .where(
          gte(
            schema.contactMessages.createdAt,
            new Date(Date.now() - 10 * 60 * 1000),
          ),
        );
      if ((recent[0]?.n ?? 0) >= 30) {
        throw new Error(
          "Too many messages have arrived in the last few minutes — please try again shortly.",
        );
      }
      await db.insert(schema.contactMessages).values({
        name: args.name,
        email: args.email.toLowerCase(),
        subject: args.subject,
        message: args.message,
      });
      return { ok: true };
    },
  }),

  /* --------------------- comments & reactions --------------------- */

  // Guest comments and reactions. There is no login on the portal, so
  // a commenter is identified only by the browser-generated client_id
  // (kept in localStorage) plus the name/email they type once, which
  // the browser remembers for next time. The email is stored so the
  // commenter can be recognised, but it is NEVER returned by any
  // action — only the display name is shown. One reaction per client
  // per story or comment; tapping the same reaction again removes it,
  // tapping another changes it. Counts come from the tables, never
  // invented.
  //
  // Owner verification is admin-approved-email only: a comment
  // whose stored email is in the `verified_emails` table is flagged
  // verified server-side, so the client cannot fake it by editing
  // local state — and any email NOT on the approved list gets no
  // badge and no owner photo, even if it looks official. Limit:
  // guest comments have no login, so the list cannot prove the
  // typist owns the address; it only controls which addresses can
  // ever carry the badge.
  getStoryEngagement: defineAction({
    description:
      "Returns one story's reactions and its guest comments: the four reaction counts (Like, Love, Care, Angry), the requesting browser's own reaction, and every comment with its author name, text, reply link, reaction counts, the browser's own comment reaction, and whether the comment is from the verified owner. Emails and client ids are never returned.",
    request: z.object({
      articleId: z.number().int().positive(),
      clientId: z.string().trim().min(8).max(128).optional(),
    }),
    response: z.object({
      storyReactions: z.object({
        like: z.number(),
        love: z.number(),
        care: z.number(),
        angry: z.number(),
        total: z.number(),
      }),
      myStoryReaction: z
        .enum(["like", "love", "care", "angry"])
        .nullable(),
      totalComments: z.number(),
      comments: z.array(
        z.object({
          id: z.number(),
          parentId: z.number().nullable(),
          authorName: z.string(),
          isVerified: z.boolean(),
          replyToName: z.string().nullable(),
          body: z.string(),
          createdAt: z.string(),
          reactions: z.object({
            like: z.number(),
            love: z.number(),
            care: z.number(),
            angry: z.number(),
            total: z.number(),
          }),
          myReaction: z
            .enum(["like", "love", "care", "angry"])
            .nullable(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db();
      // C6: a published original (offset public id) has reactions and
      // comments just like an RSS story.
      if (!(await storyExists(ctx, args.articleId)))
        throw new Error("That story is no longer available.");

      const empty = { like: 0, love: 0, care: 0, angry: 0, total: 0 };
      const count = (
        rows: { reaction: string }[],
      ): typeof empty => {
        const out = { ...empty };
        for (const r of rows) {
          if (r.reaction === "like") out.like++;
          else if (r.reaction === "love") out.love++;
          else if (r.reaction === "care") out.care++;
          else if (r.reaction === "angry") out.angry++;
          out.total++;
        }
        return out;
      };

      const storyRows = await db
        .select({ reaction: schema.storyReactions.reaction })
        .from(schema.storyReactions)
        .where(eq(schema.storyReactions.articleId, args.articleId));
      let myStoryReaction: "like" | "love" | "care" | "angry" | null =
        null;
      if (args.clientId) {
        const mine = await db
          .select({ reaction: schema.storyReactions.reaction })
          .from(schema.storyReactions)
          .where(
            and(
              eq(schema.storyReactions.articleId, args.articleId),
              eq(schema.storyReactions.clientId, args.clientId),
            ),
          )
          .limit(1);
        myStoryReaction = mine[0]?.reaction ?? null;
      }

      const commentRows = await db
        .select()
        .from(schema.storyComments)
        .where(
          and(
            eq(schema.storyComments.articleId, args.articleId),
            // Moderation: only visible comments render publicly. Hidden
            // comments stay in the DB for the admin panel to review.
            eq(schema.storyComments.status, "visible"),
          ),
        )
        .orderBy(schema.storyComments.createdAt)
        .limit(500);
      const commentIds = commentRows.map((c) => c.id);
      const reactionRows =
        commentIds.length > 0
          ? await db
              .select({
                commentId: schema.commentReactions.commentId,
                reaction: schema.commentReactions.reaction,
                clientId: schema.commentReactions.clientId,
              })
              .from(schema.commentReactions)
              .where(inArray(schema.commentReactions.commentId, commentIds))
          : [];
      const byName = new Map(commentRows.map((c) => [c.id, c.authorName]));
      // Admin-approved verified emails only (verified_emails table).
      const verifiedEmails = await loadVerifiedEmails(ctx);
      const isVerifiedEmail = (
        email: string | null | undefined,
      ): boolean =>
        typeof email === "string" &&
        verifiedEmails.has(email.trim().toLowerCase());
      const comments = commentRows.map((c) => {
        const mine = reactionRows.filter((r) => r.commentId === c.id);
        return {
          id: c.id,
          parentId: c.parentId,
          authorName: c.authorName,
          isVerified: isVerifiedEmail(c.authorEmail),
          replyToName: c.parentId ? (byName.get(c.parentId) ?? null) : null,
          body: c.body,
          createdAt: c.createdAt.toISOString(),
          reactions: count(mine),
          myReaction:
            args.clientId
              ? (mine.find((r) => r.clientId === args.clientId)
                  ?.reaction ?? null)
              : null,
        };
      });
      return {
        storyReactions: count(storyRows),
        myStoryReaction,
        totalComments: commentRows.length,
        comments,
      };
    },
  }),

  postComment: defineAction({
    description:
      "Posts a guest comment (or a reply, when parentId names another comment on the same story). The commenter gives a display name once and an email only if they want to; the email is stored only to identify the commenter and is never shown. Throttled per browser so one script cannot flood a story.",
    request: z.object({
      articleId: z.number().int().positive(),
      parentId: z.number().int().positive().optional(),
      authorName: z.string().trim().min(1).max(50),
      authorEmail: z
        .string()
        .trim()
        .max(254)
        .email("Please enter a valid email address.")
        .optional()
        .or(z.literal("")),
      body: z.string().trim().min(1).max(1000),
      clientId: z.string().trim().min(8).max(128),
      // Under Attack Mode only: the site's own bot challenge
      // (siteBotChallenge). Ignored in Normal mode.
      botChallengeToken: z.string().optional(),
      botChallengeAnswer: z.string().optional(),
    }),
    response: z.object({
      comment: z.object({
        id: z.number(),
        parentId: z.number().nullable(),
        authorName: z.string(),
        replyToName: z.string().nullable(),
        body: z.string(),
        createdAt: z.string(),
      }),
    }),
    async handler(ctx, args) {
      const mode = await requireWritableSite(ctx);
      await requireBotCheckIfUnderAttack(ctx, mode, args);
      const db = ctx.db();
      // C6: a published original (offset public id) accepts comments.
      if (!(await storyExists(ctx, args.articleId)))
        throw new Error("That story is no longer available.");
      let replyToName: string | null = null;
      if (args.parentId) {
        const parent = await db
          .select()
          .from(schema.storyComments)
          .where(eq(schema.storyComments.id, args.parentId))
          .limit(1);
        if (!parent[0] || parent[0].articleId !== args.articleId) {
          throw new Error("The comment you are replying to is gone.");
        }
        replyToName = parent[0].authorName;
      }
      const recent = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.storyComments)
        .where(
          and(
            eq(schema.storyComments.clientId, args.clientId),
            gte(
              schema.storyComments.createdAt,
              new Date(Date.now() - 10 * 60 * 1000),
            ),
          ),
        );
      if ((recent[0]?.n ?? 0) >= 10) {
        throw new Error(
          "You have posted too many comments in the last few minutes — please wait a little.",
        );
      }
      const inserted = await db
        .insert(schema.storyComments)
        .values({
          articleId: args.articleId,
          parentId: args.parentId ?? null,
          authorName: args.authorName,
          authorEmail: args.authorEmail
            ? args.authorEmail.toLowerCase()
            : null,
          body: args.body,
          clientId: args.clientId,
        })
        .returning();
      const row = inserted[0];
      if (!row) throw new Error("Your comment could not be saved.");
      ctx.invalidateQueries();
      return {
        comment: {
          id: row.id,
          parentId: row.parentId,
          authorName: row.authorName,
          replyToName,
          body: row.body,
          createdAt: row.createdAt.toISOString(),
        },
      };
    },
  }),

  setStoryReaction: defineAction({
    description:
      "Sets the browser's reaction (Like, Love, Care or Angry) on a story, changes it, or removes it when the same reaction is sent again. Returns the true counts from the database.",
    request: z.object({
      articleId: z.number().int().positive(),
      reaction: z.enum(["like", "love", "care", "angry"]).nullable(),
      clientId: z.string().trim().min(8).max(128),
    }),
    response: z.object({
      reactions: z.object({
        like: z.number(),
        love: z.number(),
        care: z.number(),
        angry: z.number(),
        total: z.number(),
      }),
      myReaction: z.enum(["like", "love", "care", "angry"]).nullable(),
    }),
    async handler(ctx, args) {
      await requireWritableSite(ctx);
      const db = ctx.db();
      // C6: a published original (offset public id) accepts reactions.
      if (!(await storyExists(ctx, args.articleId)))
        throw new Error("That story is no longer available.");
      const existing = await db
        .select()
        .from(schema.storyReactions)
        .where(
          and(
            eq(schema.storyReactions.articleId, args.articleId),
            eq(schema.storyReactions.clientId, args.clientId),
          ),
        )
        .limit(1);
      if (!args.reaction || existing[0]?.reaction === args.reaction) {
        if (existing[0]) {
          await db
            .delete(schema.storyReactions)
            .where(eq(schema.storyReactions.id, existing[0].id));
        }
      } else if (existing[0]) {
        await db
          .update(schema.storyReactions)
          .set({ reaction: args.reaction, updatedAt: new Date() })
          .where(eq(schema.storyReactions.id, existing[0].id));
      } else {
        await db.insert(schema.storyReactions).values({
          articleId: args.articleId,
          clientId: args.clientId,
          reaction: args.reaction,
        });
      }
      const rows = await db
        .select({ reaction: schema.storyReactions.reaction })
        .from(schema.storyReactions)
        .where(eq(schema.storyReactions.articleId, args.articleId));
      const reactions = { like: 0, love: 0, care: 0, angry: 0, total: 0 };
      for (const r of rows) {
        if (r.reaction === "like") reactions.like++;
        else if (r.reaction === "love") reactions.love++;
        else if (r.reaction === "care") reactions.care++;
        else if (r.reaction === "angry") reactions.angry++;
        reactions.total++;
      }
      ctx.invalidateQueries();
      return {
        reactions,
        myReaction:
          args.reaction && existing[0]?.reaction === args.reaction
            ? null
            : args.reaction,
      };
    },
  }),

  setCommentReaction: defineAction({
    description:
      "Sets the browser's reaction (Like, Love, Care or Angry) on one comment, changes it, or removes it when the same reaction is sent again. Returns the true counts from the database.",
    request: z.object({
      commentId: z.number().int().positive(),
      reaction: z.enum(["like", "love", "care", "angry"]).nullable(),
      clientId: z.string().trim().min(8).max(128),
    }),
    response: z.object({
      reactions: z.object({
        like: z.number(),
        love: z.number(),
        care: z.number(),
        angry: z.number(),
        total: z.number(),
      }),
      myReaction: z.enum(["like", "love", "care", "angry"]).nullable(),
    }),
    async handler(ctx, args) {
      await requireWritableSite(ctx);
      const db = ctx.db();
      const comment = await db
        .select({ id: schema.storyComments.id })
        .from(schema.storyComments)
        .where(eq(schema.storyComments.id, args.commentId))
        .limit(1);
      if (!comment[0]) throw new Error("That comment is no longer available.");
      const existing = await db
        .select()
        .from(schema.commentReactions)
        .where(
          and(
            eq(schema.commentReactions.commentId, args.commentId),
            eq(schema.commentReactions.clientId, args.clientId),
          ),
        )
        .limit(1);
      if (!args.reaction || existing[0]?.reaction === args.reaction) {
        if (existing[0]) {
          await db
            .delete(schema.commentReactions)
            .where(eq(schema.commentReactions.id, existing[0].id));
        }
      } else if (existing[0]) {
        await db
          .update(schema.commentReactions)
          .set({ reaction: args.reaction, updatedAt: new Date() })
          .where(eq(schema.commentReactions.id, existing[0].id));
      } else {
        await db.insert(schema.commentReactions).values({
          commentId: args.commentId,
          clientId: args.clientId,
          reaction: args.reaction,
        });
      }
      const rows = await db
        .select({ reaction: schema.commentReactions.reaction })
        .from(schema.commentReactions)
        .where(eq(schema.commentReactions.commentId, args.commentId));
      const reactions = { like: 0, love: 0, care: 0, angry: 0, total: 0 };
      for (const r of rows) {
        if (r.reaction === "like") reactions.like++;
        else if (r.reaction === "love") reactions.love++;
        else if (r.reaction === "care") reactions.care++;
        else if (r.reaction === "angry") reactions.angry++;
        reactions.total++;
      }
      ctx.invalidateQueries();
      return {
        reactions,
        myReaction:
          args.reaction && existing[0]?.reaction === args.reaction
            ? null
            : args.reaction,
      };
    },
  }),

  deleteComment: defineAction({
    description:
      "Deletes one of the browser's own comments (and any replies to it) — only the browser that posted it can delete it.",
    request: z.object({
      commentId: z.number().int().positive(),
      clientId: z.string().trim().min(8).max(128),
    }),
    response: z.object({ ok: z.literal(true), deleted: z.number() }),
    async handler(ctx, args): Promise<{ ok: true; deleted: number }> {
      await requireWritableSite(ctx);
      const db = ctx.db();
      const comment = await db
        .select()
        .from(schema.storyComments)
        .where(eq(schema.storyComments.id, args.commentId))
        .limit(1);
      if (!comment[0] || comment[0].clientId !== args.clientId) {
        throw new Error("You can only delete your own comments.");
      }
      // Collect the comment and every reply under it, however deep.
      const ids = new Set<number>([args.commentId]);
      let frontier = [args.commentId];
      while (frontier.length > 0) {
        const children = await db
          .select({ id: schema.storyComments.id })
          .from(schema.storyComments)
          .where(inArray(schema.storyComments.parentId, frontier));
        frontier = children
          .map((c) => c.id)
          .filter((id) => !ids.has(id));
        for (const id of frontier) ids.add(id);
      }
      const idList = [...ids];
      await db
        .delete(schema.commentReactions)
        .where(inArray(schema.commentReactions.commentId, idList));
      await db
        .delete(schema.storyComments)
        .where(inArray(schema.storyComments.id, idList));
      ctx.invalidateQueries();
      return { ok: true, deleted: idList.length };
    },
  }),

  // Admin panel actions (server/src/admin-actions.ts merges the four
  // sector-A modules: auth, news, content, ops). getSiteSettings —
  // the one new public action — comes through the same merge (ops
  // module); the public App reads it on load for maintenance mode.
  ...adminActions,
};
