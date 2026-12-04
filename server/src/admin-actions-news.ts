// Admin news actions for The Bangladesh Times (Sector A backend).
//
// Exported as `newsAdminActions` for the coordinator to merge into
// `Actions` (server/src/actions.ts). Same definePortalAction / zod
// pattern as the public actions.
//
// RSS stories are READ-ONLY: full create/edit/draft/schedule/approve
// apply ONLY to `original_articles`. Originals live in their own table,
// so a feed refresh can never overwrite an editor's work. RSS stories
// can only be flagged (hidden / featured / breaking / archived) through
// `article_overrides`, assigned to a team member, or given internal
// notes — the rows in `articles` are never edited.
//
// Auth contract (server/src/admin-auth.ts — verified against the real
// file): requireAdmin(ctx, token, permission?) resolves the session
// token and returns { user, sessionId } (user is AdminUserPublic:
// id/email/username/name/role/...); it throws on a bad/expired token,
// a suspended user, or a missing permission. auditLog(ctx, userId,
// action, entity?, entityId?, details?, ip?) writes one row to
// admin_audit_logs. Permission keys used here — "news.read" for read
// actions, "news.write" for every mutating action — match the
// "news.*" role patterns (reporter and up) via permissionMatches.
//
// Soft delete: the task asked for `deleted_at`, but the schema
// (server/src/schema.ts, owned by the schema worker) has NO
// `deleted_at` column on `original_articles` — its soft delete is
// `status = 'trashed'`. adminDeleteOriginal / adminRestoreOriginal
// therefore use the `trashed` status, and trashed originals are
// excluded from list results unless explicitly filtered for.

import { z } from "zod";
import {
  definePortalAction as defineAction,
  type PortalActionDef,
  type PortalCtx as Ctx,
} from "./portal-context.js";
import { requireAdmin, requireNotFrozen, auditLog } from "./admin-auth.js";
import {
  and,
  desc,
  eq,
  inArray,
  like,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import * as schema from "./schema.js";

/* ---------------------------------- types --------------------------------- */

type Db = ReturnType<Ctx["db"]>;

const PAGE_SIZE = 20;

const tokenRequest = { token: z.string().min(1) };

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}

function pageNumber(page: number | undefined): number {
  const p = page ?? 1;
  return Number.isFinite(p) && p >= 1 ? Math.floor(p) : 1;
}

/** URL-safe slug, keeping Bengali letters so Bangla titles slug cleanly. */
function slugify(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-");
}

/** First free slug: `slug`, then `slug-2`, `slug-3`, ... */
async function uniqueSlug(
  db: Db,
  base: string,
  excludeId?: number,
): Promise<string> {
  let slug = base;
  let n = 2;
  for (;;) {
    const rows = await db
      .select({ id: schema.originalArticles.id })
      .from(schema.originalArticles)
      .where(eq(schema.originalArticles.slug, slug))
      .limit(1);
    const clash = rows[0];
    if (!clash || (excludeId !== undefined && clash.id === excludeId)) {
      return slug;
    }
    slug = `${base}-${n}`;
    n += 1;
  }
}

async function assertTagIdsExist(
  db: Db,
  tagIds: number[],
): Promise<void> {
  if (tagIds.length === 0) return;
  const rows = await db
    .select({ id: schema.tags.id })
    .from(schema.tags)
    .where(inArray(schema.tags.id, tagIds));
  const found = new Set(rows.map((r) => r.id));
  const missing = tagIds.filter((id) => !found.has(id));
  if (missing.length > 0) {
    throw new Error(`Unknown tag id(s): ${missing.join(", ")}`);
  }
}

async function setArticleTags(
  db: Db,
  articleId: number,
  tagIds: number[],
): Promise<void> {
  await db
    .delete(schema.originalArticleTags)
    .where(eq(schema.originalArticleTags.articleId, articleId));
  if (tagIds.length === 0) return;
  await db.insert(schema.originalArticleTags).values(
    tagIds.map((tagId) => ({ articleId, tagId })),
  );
}

async function getArticleTags(
  db: Db,
  articleId: number,
): Promise<{ id: number; name: string; slug: string }[]> {
  const rows = await db
    .select({
      id: schema.tags.id,
      name: schema.tags.name,
      slug: schema.tags.slug,
    })
    .from(schema.originalArticleTags)
    .innerJoin(
      schema.tags,
      eq(schema.originalArticleTags.tagId, schema.tags.id),
    )
    .where(eq(schema.originalArticleTags.articleId, articleId))
    .orderBy(schema.tags.name);
  return rows;
}

/** Snapshot the article's current state into article_revisions. */
async function saveRevision(
  db: Db,
  article: typeof schema.originalArticles.$inferSelect,
  changedBy: number,
  note: string,
): Promise<void> {
  await db.insert(schema.articleRevisions).values({
    articleId: article.id,
    title: article.title,
    summary: article.summary,
    body: article.body,
    note,
    changedBy,
  });
}

async function getOriginalOrThrow(
  db: Db,
  id: number,
): Promise<typeof schema.originalArticles.$inferSelect> {
  const rows = await db
    .select()
    .from(schema.originalArticles)
    .where(eq(schema.originalArticles.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) throw new Error(`Original article not found: ${id}`);
  return row;
}

async function getRssOrThrow(
  db: Db,
  id: number,
): Promise<typeof schema.articles.$inferSelect> {
  const rows = await db
    .select()
    .from(schema.articles)
    .where(eq(schema.articles.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) throw new Error(`RSS article not found: ${id}`);
  return row;
}

/* ------------------------------ shared shapes ----------------------------- */

const flagsShape = z.object({
  hidden: z.boolean(),
  featured: z.boolean(),
  breaking: z.boolean(),
  archived: z.boolean(),
});
type Flags = z.infer<typeof flagsShape>;

const NO_FLAGS: Flags = {
  hidden: false,
  featured: false,
  breaking: false,
  archived: false,
};

/** One row of the admin article list — RSS and originals unified.
 *  The flag booleans are top-level (the NewsList page reads
 *  row.featured / row.hidden / ...) as well as nested under `flags`. */
const adminArticleListItem = z.object({
  id: z.number(),
  kind: z.enum(["rss", "original"]),
  title: z.string(),
  summary: z.string(),
  section: z.string(),
  language: z.string(),
  /** Original status, or derived for RSS: archived > hidden > published. */
  status: z.string(),
  /** RSS author, or the original's author name. */
  author: z.string().nullable(),
  /** RSS source name; null for originals. */
  source: z.string().nullable(),
  /** RSS story URL; null for originals. */
  url: z.string().nullable(),
  /** Original slug; null for RSS. */
  slug: z.string().nullable(),
  imageUrl: z.string().nullable(),
  views: z.number(),
  publishedAt: z.string().nullable(),
  createdAt: z.string().nullable(),
  flags: flagsShape,
  featured: z.boolean(),
  breaking: z.boolean(),
  hidden: z.boolean(),
  archived: z.boolean(),
});
type AdminArticleListItem = z.infer<typeof adminArticleListItem>;

const adminArticleDetail = adminArticleListItem.extend({
  body: z.string().nullable(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
  scheduledAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
  linkedId: z.number().nullable(),
  linkedTitle: z.string().nullable(),
  tags: z.array(
    z.object({ id: z.number(), name: z.string(), slug: z.string() }),
  ),
  notesCount: z.number(),
  assignmentsCount: z.number(),
  // Bilingual editor fields: the row's own language plus its linked
  // counterpart's (null when no counterpart exists in that language).
  titleEn: z.string().nullable(),
  titleBn: z.string().nullable(),
  bodyEn: z.string().nullable(),
  bodyBn: z.string().nullable(),
  // Aliases the NewsEditor reads.
  featuredImage: z.string().nullable(),
});

const originalStatusEnum = z.enum([
  "draft",
  "pending",
  "published",
  "scheduled",
  "archived",
  "trashed",
]);
type OriginalStatus = z.infer<typeof originalStatusEnum>;

const originalInput = {
  // The editor sends titleEn/titleBn instead of a single title; at
  // least one title must resolve (see resolveBilingual below), so
  // `title` is optional here and required by the handler.
  title: z.string().min(1).max(500).optional(),
  slug: z.string().min(1).max(200).optional(),
  summary: z.string().max(2000).default(""),
  body: z.string().default(""),
  section: z.string().min(1).max(100),
  language: z.enum(["en", "bn"]).default("en"),
  status: originalStatusEnum.default("draft"),
  authorName: z.string().max(200).optional(),
  // Aliases the NewsEditor sends.
  author: z.string().max(200).optional(),
  titleEn: z.string().max(500).optional(),
  titleBn: z.string().max(500).optional(),
  bodyEn: z.string().optional(),
  bodyBn: z.string().optional(),
  featured: z.boolean().optional(),
  breaking: z.boolean().optional(),
  imageUrl: z.string().url().nullable().optional(),
  seoTitle: z.string().max(200).nullable().optional(),
  seoDescription: z.string().max(500).nullable().optional(),
  linkedId: z.number().int().positive().nullable().optional(),
  scheduledAt: z.string().datetime().nullable().optional(),
  tagIds: z.array(z.number().int().positive()).optional(),
};

/** The bilingual title/body pair of one original row plus its linked
 *  counterpart, split per language for the NewsEditor. */
type LinkedBilingual = {
  title: string;
  body: string;
  language: string;
} | null;

function bilingualOf(
  row: typeof schema.originalArticles.$inferSelect,
  linked: LinkedBilingual,
): {
  titleEn: string | null;
  titleBn: string | null;
  bodyEn: string | null;
  bodyBn: string | null;
} {
  const en = row.language === "en" ? row : linked?.language === "en" ? linked : null;
  const bn = row.language === "bn" ? row : linked?.language === "bn" ? linked : null;
  return {
    titleEn: en ? en.title : null,
    titleBn: bn ? bn.title : null,
    bodyEn: en ? en.body : null,
    bodyBn: bn ? bn.body : null,
  };
}

function flagsOfOriginal(
  row: typeof schema.originalArticles.$inferSelect,
): Flags {
  return {
    hidden: false,
    featured: row.featured === 1,
    breaking: row.breaking === 1,
    archived: row.status === "archived",
  };
}

/**
 * Resolves the editor's bilingual fields to the row's own title/body
 * plus the other language's title/body (for the linked counterpart).
 * `title`/`body` (single-language callers) win over the per-language
 * fields when both are given.
 */
function resolveBilingual(args: {
  title?: string;
  body?: string;
  titleEn?: string;
  titleBn?: string;
  bodyEn?: string;
  bodyBn?: string;
  language: "en" | "bn";
}): {
  title: string;
  body: string;
  other: { title: string; body: string } | null;
} {
  const lang = args.language;
  const primaryTitle =
    args.title ??
    (lang === "en" ? args.titleEn : args.titleBn) ??
    "";
  const primaryBody =
    args.body && args.body.length > 0
      ? args.body
      : (lang === "en" ? args.bodyEn : args.bodyBn) ?? "";
  const otherTitle = lang === "en" ? args.titleBn : args.titleEn;
  const otherBody = lang === "en" ? args.bodyBn : args.bodyEn;
  const other =
    (otherTitle !== undefined && otherTitle.trim().length > 0) ||
    (otherBody !== undefined && otherBody.trim().length > 0)
      ? {
          title: (otherTitle ?? "").trim(),
          body: otherBody ?? "",
        }
      : null;
  return { title: primaryTitle.trim(), body: primaryBody, other };
}

function toOriginalOut(
  row: typeof schema.originalArticles.$inferSelect,
  tags: { id: number; name: string; slug: string }[],
  linked: LinkedBilingual,
  notesCount: number,
  assignmentsCount: number,
): z.infer<typeof adminArticleDetail> {
  const flags = flagsOfOriginal(row);
  const bilingual = bilingualOf(row, linked);
  return {
    id: row.id,
    kind: "original",
    title: row.title,
    summary: row.summary,
    section: row.section,
    language: row.language,
    status: row.status,
    author: row.authorName,
    source: null,
    url: null,
    slug: row.slug,
    imageUrl: row.imageUrl,
    views: row.views,
    publishedAt: iso(row.publishedAt),
    createdAt: iso(row.createdAt),
    flags,
    featured: flags.featured,
    breaking: flags.breaking,
    hidden: flags.hidden,
    archived: flags.archived,
    body: row.body,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    scheduledAt: iso(row.scheduledAt),
    updatedAt: iso(row.updatedAt),
    linkedId: row.linkedId,
    linkedTitle: linked ? linked.title : null,
    tags,
    notesCount,
    assignmentsCount,
    ...bilingual,
    featuredImage: row.imageUrl,
  };
}

function toOriginalListItem(
  row: typeof schema.originalArticles.$inferSelect,
): AdminArticleListItem {
  const flags = flagsOfOriginal(row);
  return {
    id: row.id,
    kind: "original",
    title: row.title,
    summary: row.summary,
    section: row.section,
    language: row.language,
    status: row.status,
    author: row.authorName,
    source: null,
    url: null,
    slug: row.slug,
    imageUrl: row.imageUrl,
    views: row.views,
    publishedAt: iso(row.publishedAt),
    createdAt: iso(row.createdAt),
    flags,
    featured: flags.featured,
    breaking: flags.breaking,
    hidden: flags.hidden,
    archived: flags.archived,
  };
}

function toRssListItem(
  row: typeof schema.articles.$inferSelect,
  flags: Flags,
): AdminArticleListItem {
  return {
    id: row.id,
    kind: "rss",
    title: row.title,
    summary: row.description,
    section: row.section,
    language: row.language,
    status: flags.archived ? "archived" : flags.hidden ? "hidden" : "published",
    author: row.author,
    source: row.source,
    url: row.url,
    slug: null,
    imageUrl: row.imageUrl,
    views: row.views,
    publishedAt: iso(row.publishedAt),
    createdAt: iso(row.fetchedAt),
    flags,
    featured: flags.featured,
    breaking: flags.breaking,
    hidden: flags.hidden,
    archived: flags.archived,
  };
}

/* --------------------------- RSS flag filtering --------------------------- */

// Status values the list filter accepts. Original-only statuses
// (draft/pending/scheduled/trashed) match no RSS row; RSS-only
// statuses (hidden/featured/breaking/visible) match no original;
// "published" means published originals + visible RSS rows;
// "archived" matches both sides; "all" matches everything.
const listStatusEnum = z.enum([
  "all",
  "draft",
  "pending",
  "published",
  "scheduled",
  "archived",
  "trashed",
  "hidden",
  "featured",
  "breaking",
  "visible",
]);
type ListStatus = z.infer<typeof listStatusEnum>;

async function loadOverrideMaps(db: Db): Promise<{
  byId: Map<number, Flags>;
  hiddenIds: Set<number>;
  featuredIds: Set<number>;
  breakingIds: Set<number>;
  archivedIds: Set<number>;
}> {
  const rows = await db.select().from(schema.articleOverrides);
  const byId = new Map<number, Flags>();
  const hiddenIds = new Set<number>();
  const featuredIds = new Set<number>();
  const breakingIds = new Set<number>();
  const archivedIds = new Set<number>();
  for (const r of rows) {
    const flags: Flags = {
      hidden: r.hidden === 1,
      featured: r.featured === 1,
      breaking: r.breaking === 1,
      archived: r.archived === 1,
    };
    byId.set(r.articleId, flags);
    if (flags.hidden) hiddenIds.add(r.articleId);
    if (flags.featured) featuredIds.add(r.articleId);
    if (flags.breaking) breakingIds.add(r.articleId);
    if (flags.archived) archivedIds.add(r.articleId);
  }
  return { byId, hiddenIds, featuredIds, breakingIds, archivedIds };
}

/** RSS-side condition for a list status, or "none" when it can match
 *  no RSS row, or null when it imposes no flag condition. */
function rssStatusCondition(
  status: ListStatus | undefined,
  maps: Awaited<ReturnType<typeof loadOverrideMaps>>,
): SQL | "none" | null {
  if (!status || status === "all") return null;
  switch (status) {
    case "hidden":
      return maps.hiddenIds.size > 0
        ? inArray(schema.articles.id, [...maps.hiddenIds])
        : "none";
    case "featured":
      return maps.featuredIds.size > 0
        ? inArray(schema.articles.id, [...maps.featuredIds])
        : "none";
    case "breaking":
      return maps.breakingIds.size > 0
        ? inArray(schema.articles.id, [...maps.breakingIds])
        : "none";
    case "archived":
      return maps.archivedIds.size > 0
        ? inArray(schema.articles.id, [...maps.archivedIds])
        : "none";
    case "published":
    case "visible": {
      const excluded = new Set([...maps.hiddenIds, ...maps.archivedIds]);
      return excluded.size > 0
        ? notInArray(schema.articles.id, [...excluded])
        : null;
    }
    default:
      // draft / pending / scheduled / trashed: no RSS row has these.
      return "none";
  }
}

/** Original-side condition for a list status, or "none" when it can
 *  match no original, or null for the default (all except trashed). */
function originalStatusCondition(
  status: ListStatus | undefined,
): SQL | "none" | null {
  if (!status || status === "all") return null;
  switch (status) {
    case "hidden":
    case "featured":
    case "breaking":
    case "visible":
      return "none";
    case "published":
    case "draft":
    case "pending":
    case "scheduled":
    case "archived":
    case "trashed":
      return eq(schema.originalArticles.status, status);
    default:
      return null;
  }
}

/* ------------------------------ list queries ------------------------------ */

type ListFilters = {
  search?: string;
  section?: string;
  status?: ListStatus;
};

async function queryRss(
  db: Db,
  filters: ListFilters,
  maps: Awaited<ReturnType<typeof loadOverrideMaps>>,
  limit: number,
  offset: number,
): Promise<{ items: AdminArticleListItem[]; total: number }> {
  const conds: SQL[] = [];
  const statusCond = rssStatusCondition(filters.status, maps);
  if (statusCond === "none") return { items: [], total: 0 };
  if (statusCond) conds.push(statusCond);
  if (filters.section) {
    conds.push(eq(schema.articles.section, filters.section));
  }
  if (filters.search) {
    const q = `%${filters.search}%`;
    conds.push(
      or(
        like(schema.articles.title, q),
        like(schema.articles.description, q),
      ) as SQL,
    );
  }
  const where = conds.length > 0 ? and(...conds) : undefined;
  const rows = await db
    .select()
    .from(schema.articles)
    .where(where)
    .orderBy(desc(schema.articles.publishedAt))
    .limit(limit)
    .offset(offset);
  const countRows = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.articles)
    .where(where);
  return {
    items: rows.map((r) =>
      toRssListItem(r, maps.byId.get(r.id) ?? NO_FLAGS),
    ),
    total: countRows[0]?.n ?? 0,
  };
}

async function queryOriginals(
  db: Db,
  filters: ListFilters,
  limit: number,
  offset: number,
): Promise<{ items: AdminArticleListItem[]; total: number }> {
  const conds: SQL[] = [];
  const statusCond = originalStatusCondition(filters.status);
  if (statusCond === "none") return { items: [], total: 0 };
  if (statusCond) {
    conds.push(statusCond);
  } else if (!filters.status || filters.status === "published") {
    // Default view (and the "published" view) hides trashed originals;
    // pass status=trashed or status=all to see them.
    if (!filters.status) conds.push(ne(schema.originalArticles.status, "trashed"));
  }
  if (filters.section) {
    conds.push(eq(schema.originalArticles.section, filters.section));
  }
  if (filters.search) {
    const q = `%${filters.search}%`;
    conds.push(
      or(
        like(schema.originalArticles.title, q),
        like(schema.originalArticles.summary, q),
      ) as SQL,
    );
  }
  const where = conds.length > 0 ? and(...conds) : undefined;
  const rows = await db
    .select()
    .from(schema.originalArticles)
    .where(where)
    .orderBy(desc(schema.originalArticles.createdAt))
    .limit(limit)
    .offset(offset);
  const countRows = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.originalArticles)
    .where(where);
  return {
    items: rows.map(toOriginalListItem),
    total: countRows[0]?.n ?? 0,
  };
}

/* --------------------------- create/update shared -------------------------- */

function resolvePublishFields(input: {
  status: OriginalStatus;
  scheduledAt?: string | null;
  publishedAt?: Date | null;
}): { status: OriginalStatus; scheduledAt: Date | null; publishedAt: Date | null } {
  const now = new Date();
  if (input.status === "scheduled") {
    if (!input.scheduledAt) {
      throw new Error("scheduledAt is required when status is 'scheduled'");
    }
    const when = new Date(input.scheduledAt);
    if (Number.isNaN(when.getTime())) {
      throw new Error(`Invalid scheduledAt: ${input.scheduledAt}`);
    }
    if (when.getTime() <= now.getTime()) {
      throw new Error("scheduledAt must be in the future");
    }
    return { status: "scheduled", scheduledAt: when, publishedAt: null };
  }
  if (input.status === "published") {
    return {
      status: "published",
      scheduledAt: null,
      publishedAt: input.publishedAt ?? now,
    };
  }
  return {
    status: input.status,
    scheduledAt:
      input.status === "draft" || input.status === "pending"
        ? null
        : input.scheduledAt
          ? new Date(input.scheduledAt)
          : null,
    publishedAt: input.publishedAt ?? null,
  };
}

/**
 * Keeps the spec's linked bilingual pair in sync. When the editor saves
 * the other language's title/body, the counterpart row gets them: the
 * row already linked (when targetLinkedId is a number) is updated, or a
 * new counterpart row is created and linked both ways (when the primary
 * has no link). Returns the counterpart id, or null when there was
 * nothing to sync. When the other language is empty, the existing link
 * is left alone — clearing a translation is the Bilingual page's job
 * (unlink), not the editor's.
 */
async function syncBilingualCounterpart(
  db: Db,
  primary: typeof schema.originalArticles.$inferSelect,
  other: { title: string; body: string } | null,
  targetLinkedId: number | null,
): Promise<number | null> {
  if (!other) return null;
  const otherLanguage: "en" | "bn" =
    primary.language === "en" ? "bn" : "en";
  if (targetLinkedId !== null) {
    const linkedRows = await db
      .select()
      .from(schema.originalArticles)
      .where(eq(schema.originalArticles.id, targetLinkedId))
      .limit(1);
    const linked = linkedRows[0];
    if (!linked) return null;
    await db
      .update(schema.originalArticles)
      .set({
        title: other.title || linked.title,
        body: other.body || linked.body,
        linkedId: linked.linkedId ?? primary.id,
        updatedAt: new Date(),
      })
      .where(eq(schema.originalArticles.id, linked.id));
    return linked.id;
  }
  const baseSlug = slugify(other.title || primary.title);
  const slug = await uniqueSlug(db, baseSlug || `story-${primary.id}`);
  const now = new Date();
  const inserted = await db
    .insert(schema.originalArticles)
    .values({
      title: other.title || primary.title,
      slug,
      summary: primary.summary,
      body: other.body,
      section: primary.section,
      language: otherLanguage,
      status: primary.status,
      authorId: primary.authorId,
      authorName: primary.authorName,
      imageUrl: primary.imageUrl,
      seoTitle: null,
      seoDescription: null,
      linkedId: primary.id,
      scheduledAt: primary.scheduledAt,
      publishedAt: primary.publishedAt,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  const counterpart = inserted[0];
  if (!counterpart) return null;
  await db
    .update(schema.originalArticles)
    .set({ linkedId: counterpart.id, updatedAt: new Date() })
    .where(eq(schema.originalArticles.id, primary.id));
  return counterpart.id;
}

/** Loads one original's linked row for the bilingual fields (or null). */
async function loadLinkedRow(
  db: Db,
  linkedId: number | null,
): Promise<LinkedBilingual> {
  if (linkedId === null) return null;
  const rows = await db
    .select()
    .from(schema.originalArticles)
    .where(eq(schema.originalArticles.id, linkedId))
    .limit(1);
  const row = rows[0];
  return row
    ? { title: row.title, body: row.body, language: row.language }
    : null;
}

/* --------------------------------- actions -------------------------------- */

export const newsAdminActions: Record<string, PortalActionDef> = {
  adminListArticles: defineAction({
    description:
      "Lists articles for the admin news desk: RSS wire stories (read-only, with their override flags) and/or the team's own original articles. kind=all merges both sides newest-first. status filters per side (draft/pending/scheduled/trashed are original-only; hidden/featured/breaking/visible are RSS-only; published = published originals + visible RSS; archived matches both). Without a status filter, trashed originals are hidden.",
    request: z.object({
      ...tokenRequest,
      kind: z.enum(["all", "rss", "original"]).default("all"),
      status: listStatusEnum.optional(),
      search: z.string().max(200).optional(),
      section: z.string().max(100).optional(),
      page: z.number().int().min(1).default(1),
    }),
    response: z.object({
      articles: z.array(adminArticleListItem),
      total: z.number(),
      page: z.number(),
      pageSize: z.number(),
      totalPages: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "news.read");
      const db = ctx.db();
      const page = pageNumber(args.page);
      const filters: ListFilters = {
        search: args.search?.trim() || undefined,
        section: args.section?.trim() || undefined,
        status: args.status,
      };
      const maps = await loadOverrideMaps(db);
      if (args.kind === "rss") {
        const { items, total } = await queryRss(
          db,
          filters,
          maps,
          PAGE_SIZE,
          (page - 1) * PAGE_SIZE,
        );
        return {
          articles: items,
          total,
          page,
          pageSize: PAGE_SIZE,
          totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
        };
      }
      if (args.kind === "original") {
        const { items, total } = await queryOriginals(
          db,
          filters,
          PAGE_SIZE,
          (page - 1) * PAGE_SIZE,
        );
        return {
          articles: items,
          total,
          page,
          pageSize: PAGE_SIZE,
          totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
        };
      }
      // kind=all: a merged page can only draw from the first
      // page*PAGE_SIZE rows of each side, so fetch that many per side.
      const perSide = page * PAGE_SIZE;
      const [rss, originals] = await Promise.all([
        queryRss(db, filters, maps, perSide, 0),
        queryOriginals(db, filters, perSide, 0),
      ]);
      const merged = [...rss.items, ...originals.items].sort((a, b) => {
        const da = a.publishedAt ?? a.createdAt ?? "";
        const dbb = b.publishedAt ?? b.createdAt ?? "";
        if (da !== dbb) return dbb.localeCompare(da);
        return b.id - a.id;
      });
      const total = rss.total + originals.total;
      return {
        articles: merged.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
        total,
        page,
        pageSize: PAGE_SIZE,
        totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      };
    },
  }),

  adminGetArticle: defineAction({
    description:
      "Returns one article for the admin editor. kind=rss returns the wire story (read-only) with its override flags and note/assignment counts; kind=original returns the full original article with its tags, linked bilingual counterpart, and counts.",
    request: z.object({
      ...tokenRequest,
      // The NewsEditor calls without kind; originals are the default
      // (RSS stories are only ever opened read-only from the list).
      kind: z.enum(["rss", "original"]).default("original"),
      id: z.number().int().positive(),
    }),
    response: z.object({ article: adminArticleDetail }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "news.read");
      const db = ctx.db();
      if (args.kind === "rss") {
        const row = await getRssOrThrow(db, args.id);
        const overrideRows = await db
          .select()
          .from(schema.articleOverrides)
          .where(eq(schema.articleOverrides.articleId, args.id))
          .limit(1);
        const o = overrideRows[0];
        const flags: Flags = o
          ? {
              hidden: o.hidden === 1,
              featured: o.featured === 1,
              breaking: o.breaking === 1,
              archived: o.archived === 1,
            }
          : NO_FLAGS;
        const [noteRows, assignRows] = await Promise.all([
          db
            .select({ n: sql<number>`count(*)` })
            .from(schema.storyNotes)
            .where(eq(schema.storyNotes.articleId, args.id)),
          db
            .select({ n: sql<number>`count(*)` })
            .from(schema.storyAssignments)
            .where(eq(schema.storyAssignments.articleId, args.id)),
        ]);
        const item = toRssListItem(row, flags);
        return {
          article: {
            ...item,
            body: null,
            seoTitle: null,
            seoDescription: null,
            scheduledAt: null,
            updatedAt: null,
            linkedId: null,
            linkedTitle: null,
            tags: [],
            notesCount: noteRows[0]?.n ?? 0,
            assignmentsCount: assignRows[0]?.n ?? 0,
            titleEn: null,
            titleBn: null,
            bodyEn: null,
            bodyBn: null,
            featuredImage: row.imageUrl,
          },
        };
      }
      const row = await getOriginalOrThrow(db, args.id);
      const [tags, linked, noteRows, assignRows] = await Promise.all([
        getArticleTags(db, row.id),
        loadLinkedRow(db, row.linkedId),
        db
          .select({ n: sql<number>`count(*)` })
          .from(schema.storyNotes)
          .where(eq(schema.storyNotes.articleId, args.id)),
        db
          .select({ n: sql<number>`count(*)` })
          .from(schema.storyAssignments)
          .where(eq(schema.storyAssignments.articleId, args.id)),
      ]);
      return {
        article: toOriginalOut(
          row,
          tags,
          linked,
          noteRows[0]?.n ?? 0,
          assignRows[0]?.n ?? 0,
        ),
      };
    },
  }),

  adminCreateOriginal: defineAction({
    description:
      "Creates an original article (the team's own story — never an RSS row). Slug is auto-generated from the title when omitted and made unique. status=published stamps publishedAt now; status=scheduled requires a future scheduledAt. Saves a first revision snapshot and an audit log row.",
    request: z.object({ ...tokenRequest, ...originalInput }),
    response: z.object({ article: adminArticleDetail }),
    async handler(ctx, args) {
      const { user: admin } = await requireAdmin(
        ctx,
        args.token,
        "news.write",
      );
      // Publishing goes live immediately: refused while frozen.
      // Drafts and scheduled stories may still be created — a
      // scheduled story cannot go live while frozen (see
      // publishDueOriginals).
      if (args.status === "published") await requireNotFrozen(ctx);
      const db = ctx.db();
      if (args.linkedId !== undefined && args.linkedId !== null) {
        await getOriginalOrThrow(db, args.linkedId);
      }
      if (args.tagIds) await assertTagIdsExist(db, args.tagIds);
      const bilingual = resolveBilingual(args);
      if (!bilingual.title) {
        throw new Error("A title is required (title, titleEn or titleBn)");
      }
      const baseSlug = args.slug
        ? slugify(args.slug)
        : slugify(bilingual.title);
      if (!baseSlug) {
        throw new Error("Could not derive a slug from the title");
      }
      const slug = await uniqueSlug(db, baseSlug);
      const publish = resolvePublishFields({
        status: args.status,
        scheduledAt: args.scheduledAt ?? null,
        publishedAt: null,
      });
      const now = new Date();
      const inserted = await db
        .insert(schema.originalArticles)
        .values({
          title: bilingual.title,
          slug,
          summary: args.summary,
          body: bilingual.body,
          section: args.section,
          language: args.language,
          status: publish.status,
          authorId: admin.id,
          authorName: args.authorName ?? args.author ?? admin.name,
          featured: args.featured ? 1 : 0,
          breaking: args.breaking ? 1 : 0,
          imageUrl: args.imageUrl ?? null,
          seoTitle: args.seoTitle ?? null,
          seoDescription: args.seoDescription ?? null,
          linkedId: args.linkedId ?? null,
          scheduledAt: publish.scheduledAt,
          publishedAt: publish.publishedAt,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      const row = inserted[0];
      if (!row) throw new Error("Failed to create original article");
      if (args.tagIds) await setArticleTags(db, row.id, args.tagIds);
      await saveRevision(db, row, admin.id, "Created");
      await auditLog(ctx, admin.id, "adminCreateOriginal", "original_article", row.id, {
        title: row.title,
        status: row.status,
        section: row.section,
      });
      const tags = args.tagIds ? await getArticleTags(db, row.id) : [];
      const counterpartId = await syncBilingualCounterpart(
        db,
        row,
        bilingual.other,
        row.linkedId,
      );
      const finalRow =
        counterpartId !== null && row.linkedId === null
          ? { ...row, linkedId: counterpartId }
          : row;
      const linked = await loadLinkedRow(db, finalRow.linkedId);
      return {
        article: toOriginalOut(finalRow, tags, linked, 0, 0),
      };
    },
  }),

  adminUpdateOriginal: defineAction({
    description:
      "Updates an original article (RSS stories can never be edited here). Only the fields given are changed. Moving to published stamps publishedAt when unset; moving to scheduled requires a scheduledAt (existing or given). A trashed article must be restored first. Saves a revision snapshot of the new state and an audit log row.",
    request: z.object({
      ...tokenRequest,
      id: z.number().int().positive(),
      title: originalInput.title.optional(),
      slug: originalInput.slug,
      summary: originalInput.summary.optional(),
      body: originalInput.body.optional(),
      section: originalInput.section.optional(),
      language: originalInput.language.optional(),
      status: originalStatusEnum.optional(),
      authorName: originalInput.authorName,
      author: originalInput.author,
      titleEn: originalInput.titleEn,
      titleBn: originalInput.titleBn,
      bodyEn: originalInput.bodyEn,
      bodyBn: originalInput.bodyBn,
      featured: originalInput.featured,
      breaking: originalInput.breaking,
      imageUrl: originalInput.imageUrl,
      seoTitle: originalInput.seoTitle,
      seoDescription: originalInput.seoDescription,
      linkedId: originalInput.linkedId,
      scheduledAt: originalInput.scheduledAt,
      tagIds: originalInput.tagIds,
    }),
    response: z.object({ article: adminArticleDetail }),
    async handler(ctx, args) {
      const { user: admin } = await requireAdmin(
        ctx,
        args.token,
        "news.write",
      );
      const db = ctx.db();
      const row = await getOriginalOrThrow(db, args.id);
      if (row.status === "trashed") {
        throw new Error(
          "Article is trashed — restore it before editing",
        );
      }
      if (args.linkedId !== undefined && args.linkedId !== null) {
        if (args.linkedId === args.id) {
          throw new Error("An article cannot link to itself");
        }
        await getOriginalOrThrow(db, args.linkedId);
      }
      if (args.tagIds) await assertTagIdsExist(db, args.tagIds);
      const nextLanguage = args.language ?? row.language;
      const bilingual = resolveBilingual({
        title: args.title,
        body: args.body,
        titleEn: args.titleEn,
        titleBn: args.titleBn,
        bodyEn: args.bodyEn,
        bodyBn: args.bodyBn,
        language: nextLanguage as "en" | "bn",
      });
      // When the editor sends bilingual titles, the resolved primary
      // title/body replace the row's; when it sends neither, keep the
      // row's own values (resolveBilingual falls back to them via the
      // title/body args only when given, so fill from the row here).
      const nextTitle =
        args.title !== undefined || args.titleEn !== undefined || args.titleBn !== undefined
          ? bilingual.title || row.title
          : row.title;
      const nextBody =
        args.body !== undefined || args.bodyEn !== undefined || args.bodyBn !== undefined
          ? bilingual.body
          : row.body;
      const nextStatus = args.status ?? row.status;
      // Moving INTO published goes live immediately: refused while
      // frozen. Editing an already-published story, or a draft /
      // scheduled edit, stays allowed.
      if (args.status === "published" && row.status !== "published") {
        await requireNotFrozen(ctx);
      }
      const nextScheduledAt =
        args.scheduledAt !== undefined
          ? args.scheduledAt
          : row.scheduledAt
            ? row.scheduledAt.toISOString()
            : null;
      const publish = resolvePublishFields({
        status: nextStatus,
        scheduledAt: nextScheduledAt,
        publishedAt: row.publishedAt,
      });
      let slug = row.slug;
      if (args.slug !== undefined) {
        const base = slugify(args.slug);
        if (!base) throw new Error("Slug must not be empty");
        slug = await uniqueSlug(db, base, row.id);
      }
      const changed: string[] = [];
      for (const key of [
        "title",
        "titleEn",
        "titleBn",
        "summary",
        "body",
        "bodyEn",
        "bodyBn",
        "section",
        "language",
        "status",
        "authorName",
        "author",
        "featured",
        "breaking",
        "imageUrl",
        "seoTitle",
        "seoDescription",
        "linkedId",
        "scheduledAt",
        "tagIds",
      ] as const) {
        if (args[key] !== undefined) changed.push(key);
      }
      if (args.slug !== undefined) changed.push("slug");
      const updated = await db
        .update(schema.originalArticles)
        .set({
          title: nextTitle,
          slug,
          summary: args.summary ?? row.summary,
          body: nextBody,
          section: args.section ?? row.section,
          language: nextLanguage,
          status: publish.status,
          // Trashing from the editor remembers where the article came
          // from, so a later restore returns it there. (A trashed row
          // cannot reach here — the handler throws for trashed rows
          // above — so row.status is never "trashed" at this point.)
          previousStatus:
            publish.status === "trashed"
              ? row.status
              : row.previousStatus,
          authorName: args.authorName ?? args.author ?? row.authorName,
          featured: args.featured !== undefined ? (args.featured ? 1 : 0) : row.featured,
          breaking: args.breaking !== undefined ? (args.breaking ? 1 : 0) : row.breaking,
          imageUrl:
            args.imageUrl !== undefined ? args.imageUrl : row.imageUrl,
          seoTitle:
            args.seoTitle !== undefined ? args.seoTitle : row.seoTitle,
          seoDescription:
            args.seoDescription !== undefined
              ? args.seoDescription
              : row.seoDescription,
          linkedId:
            args.linkedId !== undefined ? args.linkedId : row.linkedId,
          scheduledAt: publish.scheduledAt,
          publishedAt: publish.publishedAt,
          updatedAt: new Date(),
        })
        .where(eq(schema.originalArticles.id, args.id))
        .returning();
      const next = updated[0];
      if (!next) throw new Error("Failed to update original article");
      if (args.tagIds) await setArticleTags(db, next.id, args.tagIds);
      await saveRevision(
        db,
        next,
        admin.id,
        changed.length > 0 ? `Updated: ${changed.join(", ")}` : "Updated",
      );
      await auditLog(ctx, admin.id, "adminUpdateOriginal", "original_article", next.id, {
        title: next.title,
        status: next.status,
        changed,
      });
      const tags = await getArticleTags(db, next.id);
      const counterpartId = await syncBilingualCounterpart(
        db,
        next,
        bilingual.other,
        args.linkedId !== undefined ? args.linkedId : next.linkedId,
      );
      const finalNext =
        counterpartId !== null && next.linkedId === null
          ? { ...next, linkedId: counterpartId }
          : next;
      const linked = await loadLinkedRow(db, finalNext.linkedId);
      const [noteRows, assignRows] = await Promise.all([
        db
          .select({ n: sql<number>`count(*)` })
          .from(schema.storyNotes)
          .where(eq(schema.storyNotes.articleId, next.id)),
        db
          .select({ n: sql<number>`count(*)` })
          .from(schema.storyAssignments)
          .where(eq(schema.storyAssignments.articleId, next.id)),
      ]);
      return {
        article: toOriginalOut(
          finalNext,
          tags,
          linked,
          noteRows[0]?.n ?? 0,
          assignRows[0]?.n ?? 0,
        ),
      };
    },
  }),

  adminDeleteOriginal: defineAction({
    description:
      "Soft-deletes an original article: sets status to 'trashed' (the schema has no deleted_at column, so 'trashed' is the soft delete). The row, its revisions and its tags stay intact for restore. RSS stories cannot be deleted here.",
    request: z.object({
      ...tokenRequest,
      id: z.number().int().positive(),
    }),
    response: z.object({
      ok: z.boolean(),
      id: z.number(),
      status: z.string(),
    }),
    async handler(ctx, args) {
      const { user: admin } = await requireAdmin(
        ctx,
        args.token,
        "news.write",
      );
      const db = ctx.db();
      const row = await getOriginalOrThrow(db, args.id);
      if (row.status === "trashed") {
        throw new Error("Article is already trashed");
      }
      await db
        .update(schema.originalArticles)
        .set({
          status: "trashed",
          // Remember where it came from, so restoring it returns it
          // to its previous status instead of always to draft.
          previousStatus: row.status,
          updatedAt: new Date(),
        })
        .where(eq(schema.originalArticles.id, args.id));
      await auditLog(ctx, admin.id, "adminDeleteOriginal", "original_article", args.id, {
        title: row.title,
        previousStatus: row.status,
      });
      ctx.invalidateQueries();
      return { ok: true, id: args.id, status: "trashed" };
    },
  }),

  adminRestoreOriginal: defineAction({
    description:
      "Restores a trashed original article to the status it held before it was trashed (published stays published, scheduled stays scheduled, ...). Only articles with status 'trashed' can be restored; articles trashed before the previous-status column existed (or with no recorded status) restore to draft.",
    request: z.object({
      ...tokenRequest,
      id: z.number().int().positive(),
    }),
    response: z.object({
      ok: z.boolean(),
      id: z.number(),
      status: z.string(),
    }),
    async handler(ctx, args) {
      const { user: admin } = await requireAdmin(
        ctx,
        args.token,
        "news.write",
      );
      const db = ctx.db();
      const row = await getOriginalOrThrow(db, args.id);
      if (row.status !== "trashed") {
        throw new Error(
          `Only a trashed article can be restored (current status: ${row.status})`,
        );
      }
      // Back to where it came from — recorded at trash time. A
      // scheduled article whose time has since passed is published
      // by the next public list read / refresh (publishDueOriginals),
      // so restoring it to "scheduled" is correct, not a stall.
      const VALID: readonly OriginalStatus[] = [
        "draft",
        "pending",
        "published",
        "scheduled",
        "archived",
      ];
      const target: OriginalStatus =
        row.previousStatus &&
        (VALID as readonly string[]).includes(row.previousStatus)
          ? (row.previousStatus as OriginalStatus)
          : "draft";
      await db
        .update(schema.originalArticles)
        .set({ status: target, previousStatus: null, updatedAt: new Date() })
        .where(eq(schema.originalArticles.id, args.id));
      await auditLog(ctx, admin.id, "adminRestoreOriginal", "original_article", args.id, {
        title: row.title,
        restoredTo: target,
      });
      ctx.invalidateQueries();
      return { ok: true, id: args.id, status: target };
    },
  }),

  adminBulkOriginal: defineAction({
    description:
      "Applies one status change to many original articles at once: publish (draft/pending/scheduled → published, stamping publishedAt), approve (pending → published only), archive (any non-trashed → archived), or trash (any non-trashed → trashed). Articles that cannot take the transition are reported in `skipped` with a reason instead of failing the whole call. Writes one revision per updated article and one audit log row.",
    request: z.object({
      ...tokenRequest,
      ids: z.array(z.number().int().positive()).min(1).max(100),
      action: z.enum(["publish", "archive", "trash", "approve"]),
    }),
    response: z.object({
      action: z.string(),
      updatedIds: z.array(z.number()),
      ok: z.boolean(),
      skipped: z.array(
        z.object({ id: z.number(), reason: z.string() }),
      ),
    }),
    async handler(ctx, args) {
      const { user: admin } = await requireAdmin(
        ctx,
        args.token,
        "news.write",
      );
      // Bulk publish/approve puts stories live: refused while frozen.
      if (args.action === "publish" || args.action === "approve") {
        await requireNotFrozen(ctx);
      }
      const db = ctx.db();
      const updatedIds: number[] = [];
      const skipped: { id: number; reason: string }[] = [];
      for (const id of args.ids) {
        const rows = await db
          .select()
          .from(schema.originalArticles)
          .where(eq(schema.originalArticles.id, id))
          .limit(1);
        const row = rows[0];
        if (!row) {
          skipped.push({ id, reason: "not found" });
          continue;
        }
        let target: OriginalStatus | null = null;
        if (args.action === "publish") {
          if (
            row.status === "draft" ||
            row.status === "pending" ||
            row.status === "scheduled"
          ) {
            target = "published";
          } else {
            skipped.push({
              id,
              reason: `cannot publish from status '${row.status}'`,
            });
          }
        } else if (args.action === "approve") {
          if (row.status === "pending") {
            target = "published";
          } else {
            skipped.push({
              id,
              reason: `only pending articles can be approved (status: '${row.status}')`,
            });
          }
        } else if (args.action === "archive") {
          if (row.status === "trashed") {
            skipped.push({ id, reason: "article is trashed" });
          } else {
            target = "archived";
          }
        } else {
          // trash
          if (row.status === "trashed") {
            skipped.push({ id, reason: "article is already trashed" });
          } else {
            target = "trashed";
          }
        }
        if (!target) continue;
        const now = new Date();
        const updated = await db
          .update(schema.originalArticles)
          .set({
            status: target,
            // Trashing remembers where the article came from, so a
            // later restore returns it there (see adminRestoreOriginal).
            previousStatus:
              target === "trashed" ? row.status : row.previousStatus,
            publishedAt:
              target === "published" ? (row.publishedAt ?? now) : row.publishedAt,
            scheduledAt:
              target === "published" ? null : row.scheduledAt,
            updatedAt: now,
          })
          .where(eq(schema.originalArticles.id, id))
          .returning();
        const next = updated[0];
        if (!next) {
          skipped.push({ id, reason: "update failed" });
          continue;
        }
        await saveRevision(db, next, admin.id, `Bulk ${args.action}`);
        updatedIds.push(id);
      }
      await auditLog(ctx, admin.id, "adminBulkOriginal", "original_article", null, {
        action: args.action,
        requestedIds: args.ids,
        updatedIds,
        skipped,
      });
      ctx.invalidateQueries();
      return { action: args.action, updatedIds, ok: true, skipped };
    },
  }),

  adminSetArticleFlag: defineAction({
    description:
      "Sets or clears one RSS override flag (hidden | featured | breaking | archived) for a wire story. The RSS row itself is never edited — the flag lives in article_overrides, so feed refreshes cannot undo it. When every flag on a story is cleared, its override row is removed.",
    request: z.object({
      ...tokenRequest,
      articleId: z.number().int().positive(),
      flag: z.enum(["hidden", "featured", "breaking", "archived"]),
      value: z.boolean(),
    }),
    response: z.object({
      articleId: z.number(),
      flags: flagsShape,
      ok: z.boolean(),
    }),
    async handler(ctx, args) {
      const { user: admin } = await requireAdmin(
        ctx,
        args.token,
        "news.write",
      );
      const db = ctx.db();
      await getRssOrThrow(db, args.articleId);
      const rows = await db
        .select()
        .from(schema.articleOverrides)
        .where(eq(schema.articleOverrides.articleId, args.articleId))
        .limit(1);
      const current: Flags = rows[0]
        ? {
            hidden: rows[0].hidden === 1,
            featured: rows[0].featured === 1,
            breaking: rows[0].breaking === 1,
            archived: rows[0].archived === 1,
          }
        : NO_FLAGS;
      const next: Flags = { ...current, [args.flag]: args.value };
      const allClear =
        !next.hidden && !next.featured && !next.breaking && !next.archived;
      if (allClear) {
        await db
          .delete(schema.articleOverrides)
          .where(eq(schema.articleOverrides.articleId, args.articleId));
      } else if (rows[0]) {
        await db
          .update(schema.articleOverrides)
          .set({
            hidden: next.hidden ? 1 : 0,
            featured: next.featured ? 1 : 0,
            breaking: next.breaking ? 1 : 0,
            archived: next.archived ? 1 : 0,
            updatedBy: admin.id,
            updatedAt: new Date(),
          })
          .where(eq(schema.articleOverrides.articleId, args.articleId));
      } else {
        await db.insert(schema.articleOverrides).values({
          articleId: args.articleId,
          hidden: next.hidden ? 1 : 0,
          featured: next.featured ? 1 : 0,
          breaking: next.breaking ? 1 : 0,
          archived: next.archived ? 1 : 0,
          updatedBy: admin.id,
          updatedAt: new Date(),
        });
      }
      await auditLog(ctx, admin.id, "adminSetArticleFlag", "rss_article", args.articleId, {
        flag: args.flag,
        value: args.value,
        flags: next,
      });
      ctx.invalidateQueries();
      return { articleId: args.articleId, flags: next, ok: true };
    },
  }),

  adminListRevisions: defineAction({
    description:
      "Lists the saved revision snapshots of one original article, newest first, with who made each change. Each revision is the article as it stood after that create/update, so any earlier version can be read back.",
    request: z.object({
      ...tokenRequest,
      articleId: z.number().int().positive(),
      page: z.number().int().min(1).default(1),
    }),
    response: z.object({
      revisions: z.array(
        z.object({
          id: z.number(),
          articleId: z.number(),
          title: z.string(),
          summary: z.string(),
          body: z.string(),
          note: z.string().nullable(),
          changedBy: z.number().nullable(),
          changedByName: z.string().nullable(),
          createdAt: z.string(),
        }),
      ),
      total: z.number(),
      page: z.number(),
      pageSize: z.number(),
      totalPages: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "news.read");
      const db = ctx.db();
      await getOriginalOrThrow(db, args.articleId);
      const page = pageNumber(args.page);
      const rows = await db
        .select({
          id: schema.articleRevisions.id,
          articleId: schema.articleRevisions.articleId,
          title: schema.articleRevisions.title,
          summary: schema.articleRevisions.summary,
          body: schema.articleRevisions.body,
          note: schema.articleRevisions.note,
          changedBy: schema.articleRevisions.changedBy,
          changedByName: schema.adminUsers.name,
          createdAt: schema.articleRevisions.createdAt,
        })
        .from(schema.articleRevisions)
        .leftJoin(
          schema.adminUsers,
          eq(schema.articleRevisions.changedBy, schema.adminUsers.id),
        )
        .where(eq(schema.articleRevisions.articleId, args.articleId))
        .orderBy(desc(schema.articleRevisions.createdAt))
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE);
      const countRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.articleRevisions)
        .where(eq(schema.articleRevisions.articleId, args.articleId));
      const total = countRows[0]?.n ?? 0;
      return {
        revisions: rows.map((r) => ({
          id: r.id,
          articleId: r.articleId,
          title: r.title,
          summary: r.summary,
          body: r.body,
          note: r.note,
          changedBy: r.changedBy,
          changedByName: r.changedByName,
          createdAt: r.createdAt.toISOString(),
        })),
        total,
        page,
        pageSize: PAGE_SIZE,
        totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      };
    },
  }),

  adminAssignStory: defineAction({
    description:
      "Assigns an RSS story to a team member for follow-up (a rewrite, a check, a translation). If the story already has an open assignment, that assignment is reassigned/updated instead of creating a duplicate. The assignee must be an active (non-suspended) admin user.",
    request: z.object({
      ...tokenRequest,
      articleId: z.number().int().positive(),
      // The pages assign by free text ("name or email"), not by id.
      assigneeId: z.number().int().positive().optional(),
      assignee: z.string().min(1).max(200).optional(),
      status: z.enum(["assigned", "in_progress", "done"]).default("assigned"),
      note: z.string().max(1000).optional(),
    }),
    response: z.object({
      assignment: z.object({
        id: z.number(),
        articleId: z.number(),
        articleTitle: z.string().nullable(),
        assigneeId: z.number(),
        assigneeName: z.string(),
        assignee: z.string(),
        assignedBy: z.number().nullable(),
        status: z.string(),
        note: z.string().nullable(),
        createdAt: z.string(),
        updatedAt: z.string(),
      }),
      reassigned: z.boolean(),
      ok: z.boolean(),
    }),
    async handler(ctx, args) {
      const { user: admin } = await requireAdmin(
        ctx,
        args.token,
        "news.write",
      );
      const db = ctx.db();
      // The story may be an RSS row or an original — assignments work
      // on both; only the title lookup differs.
      let articleTitle: string | null = null;
      const rssRows = await db
        .select({ title: schema.articles.title })
        .from(schema.articles)
        .where(eq(schema.articles.id, args.articleId))
        .limit(1);
      if (rssRows[0]) {
        articleTitle = rssRows[0].title;
      } else {
        const origRows = await db
          .select({ title: schema.originalArticles.title })
          .from(schema.originalArticles)
          .where(eq(schema.originalArticles.id, args.articleId))
          .limit(1);
        if (!origRows[0]) {
          throw new Error(`Story not found: ${args.articleId}`);
        }
        articleTitle = origRows[0].title;
      }
      // Resolve the assignee: numeric id wins; a string is tried as a
      // numeric id, then as a username, then as an email address.
      let assignee: typeof schema.adminUsers.$inferSelect | undefined;
      if (args.assigneeId !== undefined) {
        const rows = await db
          .select()
          .from(schema.adminUsers)
          .where(eq(schema.adminUsers.id, args.assigneeId))
          .limit(1);
        assignee = rows[0];
        if (!assignee) {
          throw new Error(`Assignee not found: ${args.assigneeId}`);
        }
      } else if (args.assignee !== undefined) {
        const key = args.assignee.trim();
        const numeric = /^\d+$/.test(key) ? Number(key) : null;
        const rows = numeric !== null
          ? await db
              .select()
              .from(schema.adminUsers)
              .where(eq(schema.adminUsers.id, numeric))
              .limit(1)
          : await db
              .select()
              .from(schema.adminUsers)
              .where(
                or(
                  eq(schema.adminUsers.username, key),
                  eq(schema.adminUsers.email, key),
                ),
              )
              .limit(1);
        assignee = rows[0];
        if (!assignee) {
          throw new Error(`Assignee not found: ${key}`);
        }
      } else {
        throw new Error("assigneeId or assignee is required");
      }
      if (assignee.suspended === 1) {
        throw new Error(`Assignee is suspended: ${assignee.name}`);
      }
      const openRows = await db
        .select()
        .from(schema.storyAssignments)
        .where(
          and(
            eq(schema.storyAssignments.articleId, args.articleId),
            ne(schema.storyAssignments.status, "done"),
          ),
        )
        .orderBy(desc(schema.storyAssignments.createdAt))
        .limit(1);
      const existing = openRows[0];
      const now = new Date();
      let assignment: typeof schema.storyAssignments.$inferSelect;
      let reassigned = false;
      if (existing) {
        const updated = await db
          .update(schema.storyAssignments)
          .set({
            assigneeId: assignee.id,
            assignedBy: admin.id,
            status: args.status,
            note: args.note !== undefined ? args.note : existing.note,
            updatedAt: now,
          })
          .where(eq(schema.storyAssignments.id, existing.id))
          .returning();
        const next = updated[0];
        if (!next) throw new Error("Failed to update assignment");
        assignment = next;
        reassigned = true;
      } else {
        const inserted = await db
          .insert(schema.storyAssignments)
          .values({
            articleId: args.articleId,
            assigneeId: assignee.id,
            assignedBy: admin.id,
            status: args.status,
            note: args.note ?? null,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        const next = inserted[0];
        if (!next) throw new Error("Failed to create assignment");
        assignment = next;
      }
      await auditLog(
        ctx,
        admin.id,
        "adminAssignStory",
        "story_assignment",
        assignment.id,
        {
          articleId: args.articleId,
          assigneeId: assignment.assigneeId,
          status: args.status,
          reassigned,
        },
      );
      return {
        assignment: {
          id: assignment.id,
          articleId: assignment.articleId,
          articleTitle,
          assigneeId: assignment.assigneeId,
          assigneeName: assignee.name,
          assignee: assignee.name,
          assignedBy: assignment.assignedBy,
          status: assignment.status,
          note: assignment.note,
          createdAt: assignment.createdAt.toISOString(),
          updatedAt: assignment.updatedAt.toISOString(),
        },
        reassigned,
        ok: true,
      };
    },
  }),

  adminListAssignments: defineAction({
    description:
      "Lists story assignments, newest first, with the story title and both names resolved. Filter by assignee, story, or status.",
    request: z.object({
      ...tokenRequest,
      assigneeId: z.number().int().positive().optional(),
      articleId: z.number().int().positive().optional(),
      status: z.enum(["assigned", "in_progress", "done"]).optional(),
      page: z.number().int().min(1).default(1),
    }),
    response: z.object({
      assignments: z.array(
        z.object({
          id: z.number(),
          articleId: z.number(),
          articleTitle: z.string().nullable(),
          assigneeId: z.number(),
          assigneeName: z.string().nullable(),
          // The NewsEditor / Assignments pages read `assignee`.
          assignee: z.string().nullable(),
          assignedBy: z.number().nullable(),
          assignedByName: z.string().nullable(),
          status: z.string(),
          note: z.string().nullable(),
          createdAt: z.string(),
          updatedAt: z.string(),
        }),
      ),
      total: z.number(),
      page: z.number(),
      pageSize: z.number(),
      totalPages: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "news.read");
      const db = ctx.db();
      const page = pageNumber(args.page);
      const conds: SQL[] = [];
      if (args.assigneeId) {
        conds.push(eq(schema.storyAssignments.assigneeId, args.assigneeId));
      }
      if (args.articleId) {
        conds.push(eq(schema.storyAssignments.articleId, args.articleId));
      }
      if (args.status) {
        conds.push(eq(schema.storyAssignments.status, args.status));
      }
      const where = conds.length > 0 ? and(...conds) : undefined;
      const rows = await db
        .select({
          id: schema.storyAssignments.id,
          articleId: schema.storyAssignments.articleId,
          assigneeId: schema.storyAssignments.assigneeId,
          assignedBy: schema.storyAssignments.assignedBy,
          status: schema.storyAssignments.status,
          note: schema.storyAssignments.note,
          createdAt: schema.storyAssignments.createdAt,
          updatedAt: schema.storyAssignments.updatedAt,
        })
        .from(schema.storyAssignments)
        .where(where)
        .orderBy(desc(schema.storyAssignments.createdAt))
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE);
      const countRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.storyAssignments)
        .where(where);
      const total = countRows[0]?.n ?? 0;
      const articleIds = [...new Set(rows.map((r) => r.articleId))];
      const assigneeIds = [
        ...new Set(
          rows.flatMap((r) =>
            r.assignedBy !== null
              ? [r.assigneeId, r.assignedBy]
              : [r.assigneeId],
          ),
        ),
      ];
      const [articleRows, originalRows, userRows] = await Promise.all([
        articleIds.length > 0
          ? db
              .select({ id: schema.articles.id, title: schema.articles.title })
              .from(schema.articles)
              .where(inArray(schema.articles.id, articleIds))
          : Promise.resolve([]),
        articleIds.length > 0
          ? db
              .select({
                id: schema.originalArticles.id,
                title: schema.originalArticles.title,
              })
              .from(schema.originalArticles)
              .where(inArray(schema.originalArticles.id, articleIds))
          : Promise.resolve([]),
        assigneeIds.length > 0
          ? db
              .select({ id: schema.adminUsers.id, name: schema.adminUsers.name })
              .from(schema.adminUsers)
              .where(inArray(schema.adminUsers.id, assigneeIds))
          : Promise.resolve([]),
      ]);
      const titleById = new Map(articleRows.map((r) => [r.id, r.title]));
      for (const r of originalRows) {
        if (!titleById.has(r.id)) titleById.set(r.id, r.title);
      }
      const nameById = new Map(userRows.map((r) => [r.id, r.name]));
      return {
        assignments: rows.map((r) => ({
          id: r.id,
          articleId: r.articleId,
          articleTitle: titleById.get(r.articleId) ?? null,
          assigneeId: r.assigneeId,
          assigneeName: nameById.get(r.assigneeId) ?? null,
          assignee: nameById.get(r.assigneeId) ?? null,
          assignedBy: r.assignedBy,
          assignedByName:
            r.assignedBy !== null ? (nameById.get(r.assignedBy) ?? null) : null,
          status: r.status,
          note: r.note,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
        })),
        total,
        page,
        pageSize: PAGE_SIZE,
        totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      };
    },
  }),

  adminInternalNotes: defineAction({
    description:
      "Internal editorial notes on a story (never shown to readers). The pages keep ONE note text per story: saving REPLACES the stored text with the given text (the Workflow page reads the text, appends its line locally, and saves the whole thing — appending server-side would duplicate it). Reading returns the text; older multi-row notes are joined newest-first. Works for RSS stories and originals.",
    request: z.object({
      ...tokenRequest,
      articleId: z.number().int().positive(),
      // Optional: the pages call with no mode — saving whenever a
      // note/body is given, reading otherwise.
      mode: z.enum(["get", "save"]).optional(),
      body: z.string().max(5000).optional(),
      // Alias the pages send.
      note: z.string().max(5000).optional(),
    }),
    response: z.object({
      // Plain text, as the pages read it (notes ?? note).
      notes: z.string(),
      note: z.string().nullable(),
      ok: z.boolean(),
    }),
    async handler(ctx, args) {
      const text = args.body ?? args.note;
      const saving =
        args.mode === "save" || (args.mode === undefined && text !== undefined);
      // One guard call: saving is a mutation, so it needs news.write;
      // reading notes only needs news.read.
      const { user: admin } = await requireAdmin(
        ctx,
        args.token,
        saving ? "news.write" : "news.read",
      );
      const db = ctx.db();
      // The story may be an RSS row or an original.
      const rssRows = await db
        .select({ id: schema.articles.id })
        .from(schema.articles)
        .where(eq(schema.articles.id, args.articleId))
        .limit(1);
      if (!rssRows[0]) {
        await getOriginalOrThrow(db, args.articleId);
      }
      const readText = async (): Promise<string> => {
        const rows = await db
          .select({ body: schema.storyNotes.body })
          .from(schema.storyNotes)
          .where(eq(schema.storyNotes.articleId, args.articleId))
          .orderBy(desc(schema.storyNotes.createdAt));
        return rows.map((r) => r.body).join("\n");
      };
      if (saving) {
        const next = (text ?? "").trim();
        await db
          .delete(schema.storyNotes)
          .where(eq(schema.storyNotes.articleId, args.articleId));
        let noteId: number | null = null;
        if (next.length > 0) {
          const inserted = await db
            .insert(schema.storyNotes)
            .values({
              articleId: args.articleId,
              authorId: admin.id,
              body: next,
            })
            .returning();
          const note = inserted[0];
          if (!note) throw new Error("Failed to save internal note");
          noteId = note.id;
        }
        await auditLog(ctx, admin.id, "adminInternalNotes", "story_note", noteId ?? args.articleId, {
          articleId: args.articleId,
          cleared: next.length === 0,
        });
        return { notes: next, note: next.length > 0 ? next : null, ok: true };
      }
      const current = await readText();
      return { notes: current, note: current.length > 0 ? current : null, ok: true };
    },
  }),

  adminReporterStats: defineAction({
    description:
      "Per-team-member output stats: original-article counts by status, total views on their originals, and completed story assignments. Covers every non-suspended admin user (zeros included), or one author when authorId is given.",
    request: z.object({
      ...tokenRequest,
      authorId: z.number().int().positive().optional(),
    }),
    response: z.object({
      reporters: z.array(
        z.object({
          userId: z.number(),
          name: z.string(),
          username: z.string(),
          role: z.string(),
          total: z.number(),
          draft: z.number(),
          pending: z.number(),
          published: z.number(),
          scheduled: z.number(),
          archived: z.number(),
          trashed: z.number(),
          views: z.number(),
          assignmentsDone: z.number(),
        }),
      ),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "news.read");
      const db = ctx.db();
      const users = await db
        .select()
        .from(schema.adminUsers)
        .where(
          args.authorId
            ? eq(schema.adminUsers.id, args.authorId)
            : eq(schema.adminUsers.suspended, 0),
        )
        .orderBy(schema.adminUsers.name);
      if (args.authorId && users.length === 0) {
        throw new Error(`Admin user not found: ${args.authorId}`);
      }
      const userIds = users.map((u) => u.id);
      const articleRows =
        userIds.length > 0
          ? await db
              .select({
                authorId: schema.originalArticles.authorId,
                status: schema.originalArticles.status,
                n: sql<number>`count(*)`,
                views: sql<number>`coalesce(sum(${schema.originalArticles.views}), 0)`,
              })
              .from(schema.originalArticles)
              .where(inArray(schema.originalArticles.authorId, userIds))
              .groupBy(
                schema.originalArticles.authorId,
                schema.originalArticles.status,
              )
          : [];
      const doneRows =
        userIds.length > 0
          ? await db
              .select({
                assigneeId: schema.storyAssignments.assigneeId,
                n: sql<number>`count(*)`,
              })
              .from(schema.storyAssignments)
              .where(
                and(
                  inArray(schema.storyAssignments.assigneeId, userIds),
                  eq(schema.storyAssignments.status, "done"),
                ),
              )
              .groupBy(schema.storyAssignments.assigneeId)
          : [];
      const doneByUser = new Map(doneRows.map((r) => [r.assigneeId, r.n]));
      type Counts = {
        total: number;
        draft: number;
        pending: number;
        published: number;
        scheduled: number;
        archived: number;
        trashed: number;
        views: number;
      };
      const countsByUser = new Map<number, Counts>();
      for (const r of articleRows) {
        if (r.authorId === null) continue;
        const c =
          countsByUser.get(r.authorId) ?? {
            total: 0,
            draft: 0,
            pending: 0,
            published: 0,
            scheduled: 0,
            archived: 0,
            trashed: 0,
            views: 0,
          };
        c.total += r.n;
        c.views += r.views;
        if (r.status === "draft") c.draft += r.n;
        else if (r.status === "pending") c.pending += r.n;
        else if (r.status === "published") c.published += r.n;
        else if (r.status === "scheduled") c.scheduled += r.n;
        else if (r.status === "archived") c.archived += r.n;
        else if (r.status === "trashed") c.trashed += r.n;
        countsByUser.set(r.authorId, c);
      }
      const reporters = users.map((u) => {
        const c = countsByUser.get(u.id) ?? {
          total: 0,
          draft: 0,
          pending: 0,
          published: 0,
          scheduled: 0,
          archived: 0,
          trashed: 0,
          views: 0,
        };
        return {
          userId: u.id,
          name: u.name,
          username: u.username,
          role: u.role,
          ...c,
          assignmentsDone: doneByUser.get(u.id) ?? 0,
        };
      });
      reporters.sort((a, b) => b.total - a.total || b.views - a.views);
      return { reporters };
    },
  }),
};
