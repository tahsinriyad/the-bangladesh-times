// SEO plumbing for The Bangladesh Times.
//
// The portal's canonical home is https://thebangladeshtimes.asf.run —
// the domain the reader chose for the site. index.html carries the
// static head for the front page (canonical, Open Graph, Twitter card,
// hreflang, NewsMediaOrganization + WebSite JSON-LD); this module keeps
// the head correct as the reader moves: every section, trust page,
// search and opened story gets its own title, description, canonical
// URL, Open Graph/Twitter tags and hreflang set, and an opened story
// also gets a NewsArticle JSON-LD block crediting its publisher.
//
// URLs are real and deep-linkable: the front page is the bare origin,
// a section is ?section=<key>, a trust page is a clean path (/about,
// /faq, /privacy, /contact, /terms, /disclaimer, /cookies — the old
// ?page=<key> form still opens the same page, see App.tsx), a search
// ?q=<terms>, an opened story /news/<headline-slug>-<id> (the legacy
// ?story=<id> link still opens the same story), and a non-default language
// adds &lang=<code>. App reads the same parameters on load, so every
// URL the head advertises is a URL that opens that exact view.
// A trust page's clean path and a story's /news/<slug>-<id> path share
// one scheme: a page lives at /<key>, a story under /news/ — a story
// slug can never collide with a trust-page path.

import { LANG_CODES, type LangCode } from "./i18n";
import {
  publicIdFromStoryParam as headlinePublicId,
  storyIdFromPath as headlineStoryId,
  storyPath as headlineStoryPath,
  storyPathFor as headlineStoryPathFor,
  storyUrl as headlineStoryUrl,
  storyUrlFor as headlineStoryUrlFor,
} from "../../server/src/story-url";

export const SITE_ORIGIN = "https://thebangladeshtimes.asf.run";
export const SITE_NAME = "The Bangladesh Times";

/** A story's headline share URL (see server/src/story-url.ts). */
export const storyUrl = headlineStoryUrl;
/** A story's headline path (/news/<headline-slug>-<id>). */
export const storyPath = headlineStoryPath;
/** Headline URL/path using the stored slug when one exists. */
export const storyUrlFor = headlineStoryUrlFor;
export const storyPathFor = headlineStoryPathFor;
/** The public id named by a /news/<slug>-<id> path, or null. */
export const storyIdFromPath = headlineStoryId;
/** The public id named by a legacy ?story= value, or null. */
export const publicIdFromStoryParam = headlinePublicId;

/** The trust pages that have clean direct URLs (/about, /faq, …). */
export const TRUST_PAGES: readonly string[] = [
  "about",
  "faq",
  "privacy",
  "contact",
  "terms",
  "disclaimer",
  "cookies",
  "sitemap",
];

/** True when the page key is a trust page with a clean URL. The
 *  internal "seo" debug view keeps its legacy ?page=seo form. */
export function isTrustPage(page: string | undefined): boolean {
  return !!page && TRUST_PAGES.includes(page);
}

/** The clean local path for a trust page, e.g. "/about". */
export function trustPagePath(page: string): string {
  return `/${page}`;
}

export type UrlParams = {
  section?: string;
  page?: string;
  story?: number;
  /** The story's ORIGINAL headline: when set, the story's URL is
   *  its headline URL (/news/<slug>-<id>) instead of ?story=<id>.
   *  The slug never comes from a translation — the URL is stable. */
  storyTitle?: string;
  /** The story's stored slug (null when the row predates slugs):
   *  it wins over the title, so a corrected headline never moves
   *  the URL. */
  storySlug?: string | null;
  q?: string;
  lang?: LangCode;
};

function queryString(params: UrlParams): string {
  const qs = new URLSearchParams();
  if (params.section && params.section !== "front") {
    qs.set("section", params.section);
  }
  // A trust page lives in the path now, not the query — only the
  // non-trust "seo" view still carries ?page=.
  if (params.page && !isTrustPage(params.page)) qs.set("page", params.page);
  // A story with a headline URL carries its id in the path, never
  // in the query — ?story= survives only for legacy links that have
  // no headline to slugify.
  if (params.story != null && !params.storyTitle) {
    qs.set("story", String(params.story));
  }
  if (params.q) qs.set("q", params.q);
  if (params.lang && params.lang !== "en") qs.set("lang", params.lang);
  const s = qs.toString();
  return s ? `?${s}` : "";
}

/** The canonical absolute URL for a view (or a story) of the portal. */
export function siteUrl(params: UrlParams): string {
  if (params.story != null && params.storyTitle) {
    return headlineStoryUrlFor(
      params.storySlug ?? null,
      params.storyTitle,
      params.story,
      params.lang,
    );
  }
  if (params.page && isTrustPage(params.page)) {
    return `${SITE_ORIGIN}${trustPagePath(params.page)}${queryString(params)}`;
  }
  return `${SITE_ORIGIN}/${queryString(params)}`;
}

/** The same URL as a local path, for history.replaceState. The path
 *  is derived from the view, never carried over from whatever the
 *  reader was on before — opening a story lands on its headline
 *  URL (/news/<slug>-<id>), opening a trust page lands on its clean
 *  path. A story whose headline is not loaded yet keeps the path it
 *  arrived on (/news/... or /) until its headline is known. */
export function localUrl(params: UrlParams): string {
  if (params.story != null && params.storyTitle) {
    return `${headlineStoryPathFor(params.storySlug ?? null, params.storyTitle, params.story)}${queryString(params)}`;
  }
  if (params.page && isTrustPage(params.page)) {
    return `${trustPagePath(params.page)}${queryString(params)}`;
  }
  if (params.story != null) {
    const path =
      typeof window !== "undefined" ? window.location.pathname : "/";
    return `${path}${queryString(params)}`;
  }
  return `/${queryString(params)}`;
}

/* --------------------------- per-view metadata --------------------------- */

export type SeoView = { title: string; description: string };

const HOME_DESCRIPTION =
  "Latest Bangladesh and world news — politics, business, sports, technology and breaking news, refreshed every 15 minutes, in ten languages.";

export const SEO_VIEWS: Record<string, SeoView> = {
  front: {
    title: "The Bangladesh Times - News",
    description: HOME_DESCRIPTION,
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
  search: {
    title: "Search the News",
    description:
      "Search the headlines and summaries gathered by The Bangladesh Times from 24 named publishers (50 configured feeds), in English and Bangla.",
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
    description: "The terms of use for reading and using The Bangladesh Times.",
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
      "The sitemap for The Bangladesh Times: every news section, every trust page and the machine-readable sitemap files.",
  },
  seo: {
    title: "Sitemap & robots.txt",
    description:
      "The Bangladesh Times sitemap and robots.txt, generated from the live story cache so search engines always index the newest edition.",
  },
};

/* ------------------------------ head manager ----------------------------- */

function setMeta(
  attr: "name" | "property",
  key: string,
  content: string | null,
): void {
  const selector = `meta[${attr}="${key}"]`;
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (content == null) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function setCanonical(href: string): void {
  let el = document.head.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  );
  if (!el) {
    el = document.createElement("link");
    el.rel = "canonical";
    document.head.appendChild(el);
  }
  el.href = href;
}

function setHreflangs(params: UrlParams): void {
  document.head
    .querySelectorAll('link[rel="alternate"][hreflang]')
    .forEach((el) => el.remove());
  for (const code of LANG_CODES) {
    const link = document.createElement("link");
    link.rel = "alternate";
    link.hreflang = code;
    link.href = siteUrl({ ...params, lang: code });
    document.head.appendChild(link);
  }
  const fallback = document.createElement("link");
  fallback.rel = "alternate";
  fallback.hreflang = "x-default";
  fallback.href = siteUrl({ ...params, lang: undefined });
  document.head.appendChild(fallback);
}

export type PageMeta = {
  title: string;
  description: string;
  params: UrlParams;
  ogType?: string;
  image?: string | null;
  publishedAt?: string;
  sectionLabel?: string;
};

/** Applies a full head state: title, description, canonical, hreflang
 *  alternates, and the Open Graph / Twitter cards that mirror them. */
export function applyPageMeta(meta: PageMeta): void {
  const canonical = siteUrl(meta.params);
  // Views and stories without their own photo fall back to the TBT
  // monogram, so every page has a share image and a large card.
  const image = meta.image ?? `${SITE_ORIGIN}/og-image.png`;
  document.title = meta.title;
  setMeta("name", "description", meta.description);
  setCanonical(canonical);
  setHreflangs(meta.params);
  setMeta("property", "og:type", meta.ogType ?? "website");
  setMeta("property", "og:site_name", SITE_NAME);
  setMeta("property", "og:title", meta.title);
  setMeta("property", "og:description", meta.description);
  setMeta("property", "og:url", canonical);
  setMeta("property", "og:image", image);
  setMeta("name", "twitter:card", "summary_large_image");
  setMeta("name", "twitter:title", meta.title);
  setMeta("name", "twitter:description", meta.description);
  setMeta("name", "twitter:image", image);
  setMeta("property", "article:published_time", meta.publishedAt ?? null);
  setMeta("property", "article:section", meta.sectionLabel ?? null);
}

/* -------------------------------- JSON-LD -------------------------------- */

export function setJsonLd(id: string, data: unknown): void {
  let el = document.head.querySelector<HTMLScriptElement>(
    `script[type="application/ld+json"][data-jsonld="${id}"]`,
  );
  if (!el) {
    el = document.createElement("script");
    el.type = "application/ld+json";
    el.dataset.jsonld = id;
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

export function removeJsonLd(id: string): void {
  document.head
    .querySelector(`script[type="application/ld+json"][data-jsonld="${id}"]`)
    ?.remove();
}

export type SeoArticle = {
  id: number;
  url: string;
  title: string;
  description: string;
  source: string;
  section: string;
  language: string;
  author: string | null;
  imageUrl: string | null;
  topic: string | null;
  publishedAt: string;
  // The story's stored headline slug (null for RSS rows): it wins
  // over the title, so the NewsArticle URL matches the sitemap and
  // the share button.
  slug?: string | null;
  // Real last-modified time of the stored copy (articles.updated_at /
  // original_articles.updated_at), carried by the list API. Absent
  // on older cached payloads — then dateModified is omitted, never
  // copied from publishedAt.
  updatedAt?: string | null;
};

/** NewsArticle structured data for one opened story — the
 *  client-side fallback; the prerender endpoint serves the same
 *  block in raw HTML for crawlers. Author rule: the portal's own
 *  originals are Tahsinullah Riyad's (Founder & Editor — confirmed
 *  by him 2026-12-05); wire stories are the originating publisher's.
 *  The site is free and open, so isAccessibleForFree is always true
 *  and no paywall fields are ever emitted. */
export function articleJsonLd(article: SeoArticle): Record<string, unknown> {
  const isOriginal = article.source === SITE_NAME;
  const publisherOrg = {
    "@type": "Organization",
    name: article.source,
  };
  const data: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.title,
    description: article.description,
    datePublished: article.publishedAt,
    inLanguage: article.language,
    articleSection: article.topic ?? article.section,
    mainEntityOfPage: siteUrl({
      story: article.id,
      storyTitle: article.title,
      storySlug: article.slug ?? null,
    }),
    isAccessibleForFree: true,
    // Author rule (see above) — never the wire journalist's byline
    // presented as the portal's own, never the owner on wire stories.
    author: isOriginal
      ? {
          "@type": "Person",
          name: "Tahsinullah Riyad",
          jobTitle: "Founder & Editor",
        }
      : publisherOrg,
    creator: publisherOrg,
    publisher: {
      "@type": "NewsMediaOrganization",
      "@id": `${SITE_ORIGIN}/#organization`,
      name: SITE_NAME,
      url: `${SITE_ORIGIN}/`,
      sameAs: ["https://www.facebook.com/thebangladeshtimesglobal"],
      logo: {
        "@type": "ImageObject",
        url: `${SITE_ORIGIN}/favicon.png`,
        width: 512,
        height: 512,
      },
    },
  };
  // dateModified is the story's real updated value — never a copy
  // of datePublished. Omit it entirely when no updated value is
  // stored, rather than faking one.
  if (article.updatedAt) data.dateModified = article.updatedAt;
  // isBasedOn points at the original report — only wire stories
  // have one; an original IS the portal's own reporting.
  if (!isOriginal) data.isBasedOn = article.url;
  if (article.imageUrl) {
    const image = /^https?:\/\//i.test(article.imageUrl)
      ? article.imageUrl
      : article.imageUrl.startsWith("/")
        ? `${SITE_ORIGIN}${article.imageUrl}`
        : article.imageUrl;
    data.image = [image];
  }
  return data;
}
