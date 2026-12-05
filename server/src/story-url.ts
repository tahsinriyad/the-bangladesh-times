// Shared headline-URL helpers for The Bangladesh Times.
//
// ONE source of truth for every story URL on the site: the client
// share button and canonical tags, the server sitemap and briefing
// emails, and the crawler prerender all build a story's URL from
// these functions, so a story has exactly one public address.
//
// A story's URL is its headline, slugified, with the numeric public
// id at the end:
//
//   https://thebangladeshtimes.asf.run/news/five-killed-in-explosion-at-russias-main-nuclear-research-centre-123
//
// The id at the end is what makes the URL resolve: duplicate
// headlines never collide, and the slug text itself is cosmetic —
// /news/anything-123 opens story 123. The id is the story's PUBLIC
// id: the RSS row id, or the original article's offset id (real id +
// ORIGINAL_ID_OFFSET), so originals use the same shape.
//
// The slug comes from the story's ORIGINAL headline and never
// changes with translation: a translated headline must not move the
// URL. RSS rows store their first slug (see the refresh upsert in
// server/src/actions.ts — the stored slug wins over later title
// corrections); when no stored slug exists yet the slug is derived
// from the current title, so a story always has a headline URL from
// the moment it is stored.
//
// Bangla headlines keep their Bengali letters (the same rule the
// admin slugify for originals already uses): the slug is valid in a
// URL as UTF-8, and browsers percent-encode it when the link is
// shared. Latin accents are stripped (é → e). A headline that
// cannot slugify at all (only punctuation, only emoji) falls back
// to `story-<id>`, never an empty or broken slug.

/** The portal's canonical origin. Every story URL is absolute. */
export const STORY_ORIGIN = "https://thebangladeshtimes.asf.run";

/** Public-id offset for original articles (see server/src/actions.ts).
 *  The RSS and original tables both auto-increment from 1, so public
 *  original ids are offset by this much to keep the two id spaces apart. */
export const ORIGINAL_ID_OFFSET = 1_000_000_000;

/** The URL-safe base slug for a headline, without the id suffix.
 *  Lowercase, runs of non-letters/non-digits become one hyphen,
 *  leading/trailing hyphens trimmed, capped so URLs stay sane. */
export function slugifyHeadline(title: string): string {
  const base = title
    // Strip Latin accents (é → e). Bengali vowel signs live outside
    // the U+0300–U+036F combining range, so Bangla letters survive.
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-")
    .slice(0, 100)
    .replace(/-+$/g, "");
  return base;
}

/** The full slug for a story: `<headline-slug>-<publicId>`, or
 *  `story-<publicId>` when the headline cannot slugify. */
export function storySlug(title: string, publicId: number): string {
  return storySlugFor(null, title, publicId);
}

/** The full slug when a stored slug exists: the stored slug wins
 *  over the current title, so a publisher correcting a headline
 *  never moves the story's URL. Without a stored slug the slug is
 *  derived from the title, exactly as storySlug does. */
export function storySlugFor(
  storedSlug: string | null | undefined,
  title: string,
  publicId: number,
): string {
  const stored = (storedSlug ?? "").trim();
  const base = stored || slugifyHeadline(title);
  return base ? `${base}-${publicId}` : `story-${publicId}`;
}

/** The story's path: `/news/<headline-slug>-<publicId>`. */
export function storyPath(title: string, publicId: number): string {
  return `/news/${storySlug(title, publicId)}`;
}

/** The story's path when a stored slug exists (preferred). */
export function storyPathFor(
  storedSlug: string | null | undefined,
  title: string,
  publicId: number,
): string {
  return `/news/${storySlugFor(storedSlug, title, publicId)}`;
}

/** The story's absolute share URL. A non-English interface language
 *  rides as ?lang=, exactly like the old ?story= links did. */
export function storyUrl(
  title: string,
  publicId: number,
  lang?: string,
): string {
  const url = `${STORY_ORIGIN}${storyPath(title, publicId)}`;
  return lang && lang !== "en" ? `${url}?lang=${lang}` : url;
}

/** The story's absolute share URL when a stored slug exists. */
export function storyUrlFor(
  storedSlug: string | null | undefined,
  title: string,
  publicId: number,
  lang?: string,
): string {
  const url = `${STORY_ORIGIN}${storyPathFor(storedSlug, title, publicId)}`;
  return lang && lang !== "en" ? `${url}?lang=${lang}` : url;
}

/** The public id named by a `/news/<slug>-<id>` path, or null when
 *  the path is not a story URL. Only the trailing number matters —
 *  the slug text is cosmetic, so an old headline URL still opens
 *  the right story after a title correction. C8 (Batch C): a bare
 *  id (`/news/47256`) also resolves, and a trailing slash no longer
 *  breaks the parse — both used to drop the reader onto the front
 *  page instead of the story. */
export function storyIdFromPath(pathname: string): number | null {
  const match = pathname.match(/^\/news\/(?:.+?-)?(\d+)\/?$/);
  if (!match?.[1]) return null;
  const id = Number(match[1]);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** The public id named by a legacy `?story=` value: a plain id, or
 *  `original-<id>` (real original id → offset public id). */
export function publicIdFromStoryParam(raw: string | null): number | null {
  if (!raw) return null;
  if (raw.startsWith("original-")) {
    const id = Number(raw.slice("original-".length));
    return Number.isInteger(id) && id > 0 ? id + ORIGINAL_ID_OFFSET : null;
  }
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** The real original-article id for a public (offset) story id,
 *  or null when the id names an RSS story. */
export function originalIdFromPublicId(publicId: number): number | null {
  return publicId >= ORIGINAL_ID_OFFSET
    ? publicId - ORIGINAL_ID_OFFSET
    : null;
}
