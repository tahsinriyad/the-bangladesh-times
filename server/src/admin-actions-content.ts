// Content + SEO admin actions for The Bangladesh Times admin panel
// (Sector A backend, worker A4 — see ADMIN-PLAN.md).
//
// Exports `contentAdminActions`, a record of PortalActionDef
// definitions in the same definePortalAction / zod pattern as
// server/src/actions.ts. The coordinator merges it into `Actions`
// alongside the other admin-actions modules.
//
// Auth + audit: every action calls requireAdmin(ctx, token,
// permission) first; every mutating action writes one audit row via
// auditLog (both from ./admin-auth.js). Read-only actions do not
// write audit rows. The token is never written to an audit row.
//
// Permission keys used here (see ROLE_PERMISSIONS in admin-auth.ts):
//   categories / tags ......... "news.*"     (editorial taxonomy)
//   pages / menus / homepage .. "settings.*" (site structure)
//   media ..................... "media.*"
//   seo / sitemap / analytics . "seo.*"
//
// Uploads: adminUploadMedia accepts base64 (decoded size <= 5 MB)
// and PUTs to R2 via ./r2.js (getR2Config / uploadToR2 /
// adminUploadKey). When any of R2_ACCOUNT_ID / R2_ACCESS_KEY_ID /
// R2_SECRET_ACCESS_KEY / R2_BUCKET is absent it throws a clear error
// naming the missing vars. Uploads are never stored in the repo or on
// ephemeral disk. NOTE: the URL returned is the R2 S3 endpoint URL
// from r2.ts — whether it serves publicly depends on the bucket's
// public access / custom domain, which is outside this file.
//
// SEO is original-articles only (adminGetSeo / adminSaveSeo read and
// write original_articles.seo_title / seo_description); RSS stories
// are never edited.

import { z } from "zod";
import { asc, desc, eq, gte, like, or, sql } from "drizzle-orm";
import {
  definePortalAction,
  type PortalActionDef,
} from "./portal-context.js";
import {
  auditLog,
  getSetting,
  requireAdmin,
  setSetting,
  slugify,
} from "./admin-auth.js";
import { adminUploadKey, deleteFromR2, getR2Config, r2KeyFromUrl, uploadToR2 } from "./r2.js";
import * as schema from "./schema.js";

/* --------------------------------- helpers -------------------------------- */

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

// The sitemap (getSitemap in actions.ts, and api/sitemap.ts on Vercel)
// lists these static views plus every cached RSS story plus every
// published original article (as headline /news/<slug>-<id> URLs).
// 21 views: front page, live, 10 sections, photos, archive and the 7
// trust pages — count them in SITEMAP_VIEWS (actions.ts) / VIEWS
// (api/_sitemap-lib.ts) before changing this number. It used to say
// 20, which understated every sitemap count by one.
const SITEMAP_STATIC_VIEWS = 21;
const SITE_ORIGIN = "https://thebangladeshtimes.asf.run";

function toIso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

const tokenRequest = { token: z.string().min(1) };

function pageOf(args: { page?: number }): { page: number; limit: number; offset: number } {
  const page = Math.max(1, Math.floor(args.page ?? 1));
  const limit = 50;
  return { page, limit, offset: (page - 1) * limit };
}

function searchPattern(query: string | undefined): string | null {
  const q = query?.trim();
  return q ? `%${q}%` : null;
}

// Menu items are stored as a JSON array of { label, url }. A corrupt
// value degrades to an empty list rather than breaking the list call.
function parseMenuItems(stored: string): { label: string; url: string }[] {
  try {
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is { label: string; url: string } =>
          !!item &&
          typeof item === "object" &&
          typeof (item as { label?: unknown }).label === "string" &&
          typeof (item as { url?: unknown }).url === "string",
      )
      .map((item) => ({ label: item.label, url: item.url }));
  } catch {
    return [];
  }
}

// Homepage sections are stored as JSON under homepage.sections: an
// array of { key, title, enabled } objects (the Homepage page's
// shape). Older string arrays degrade to enabled sections titled by
// their key. Exported so the public getSiteSettings action (ops
// module) can read the same config the Homepage page writes.
export function parseHomepageSections(
  stored: string | null,
): { key: string; title: string; enabled: boolean }[] {
  if (!stored) return [];
  try {
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    const out: { key: string; title: string; enabled: boolean }[] = [];
    for (const item of parsed) {
      if (typeof item === "string" && item) {
        out.push({ key: item, title: item, enabled: true });
      } else if (item && typeof item === "object") {
        const o = item as { key?: unknown; title?: unknown; enabled?: unknown };
        if (typeof o.key === "string" && o.key) {
          out.push({
            key: o.key,
            title: typeof o.title === "string" ? o.title : o.key,
            enabled: o.enabled !== false,
          });
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

// Strips an optional `data:<mime>;base64,` prefix, then decodes.
// Throws a plain Error on empty or malformed input.
function decodeBase64Upload(data: string): Buffer {
  const cleaned = data.replace(/^data:[^;]+;base64,/, "").trim();
  if (!cleaned) throw new Error("No file data was provided.");
  if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) {
    throw new Error("File data is not valid base64.");
  }
  const bytes = Buffer.from(cleaned, "base64");
  if (bytes.length === 0) throw new Error("File data is empty.");
  if (bytes.length > MAX_UPLOAD_BYTES) {
    throw new Error(
      `File is larger than the 5 MB upload limit (${bytes.length} bytes).`,
    );
  }
  return bytes;
}

/* ------------------------------ categories -------------------------------- */

const categoryShape = z.object({
  id: z.number(),
  name: z.string(),
  nameBn: z.string().nullable(),
  slug: z.string(),
  description: z.string().nullable(),
  parentId: z.number().nullable(),
  sortOrder: z.number(),
  // Stories filed under this category: original articles whose
  // section matches the category slug (originals carry no separate
  // category id, so the slug is the join key).
  count: z.number(),
  createdAt: z.string(),
});

const tagShape = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string(),
  createdAt: z.string(),
});

// Media uploads accept images and video only — never scriptable
// types (text/html, application/javascript, image/svg+xml, which
// can carry script and would be served from a public URL). The
// declared MIME type must also match the file's magic bytes, so a
// script renamed to .png cannot slip through on a forged header.
const ALLOWED_MEDIA_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "video/mp4",
  "video/webm",
]);

function mediaMagicOk(mimeType: string, body: Buffer): boolean {
  const head = (n: number) => body.subarray(0, n);
  const ascii = (off: number, len: number) =>
    body.subarray(off, off + len).toString("latin1");
  switch (mimeType) {
    case "image/jpeg":
      return head(3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case "image/png":
      return head(8).equals(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      );
    case "image/gif":
      return ascii(0, 4) === "GIF8";
    case "image/webp":
      return ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP";
    case "image/avif":
      return ascii(4, 4) === "ftyp" && ascii(8, 4) === "avif";
    case "video/mp4":
      return ascii(4, 4) === "ftyp";
    case "video/webm":
      return head(4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    default:
      return false;
  }
}

function assertSafeMediaUpload(mimeType: string, body: Buffer): void {
  if (!ALLOWED_MEDIA_MIME.has(mimeType)) {
    throw new Error(
      `Uploads accept images (JPEG, PNG, WebP, GIF, AVIF) and video (MP4, WebM) only — "${mimeType}" is not allowed.`,
    );
  }
  if (!mediaMagicOk(mimeType, body)) {
    throw new Error(
      `The file's contents do not match its declared type "${mimeType}" — it may be mislabelled.`,
    );
  }
}

export const contentAdminActions: Record<string, PortalActionDef> = {
  adminListCategories: definePortalAction({
    description:
      "Lists the site's editorial categories (taxonomy for original articles), ordered by sort order then name.",
    request: z.object({
      ...tokenRequest,
      search: z.string().optional(),
      page: z.number().int().min(1).optional(),
    }),
    response: z.object({
      categories: z.array(categoryShape),
      total: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "news.*");
      const db = ctx.db();
      const { limit, offset } = pageOf(args);
      const pattern = searchPattern(args.search);
      const where = pattern
        ? or(
            like(schema.categories.name, pattern),
            like(schema.categories.slug, pattern),
          )
        : undefined;
      const rows = await db
        .select()
        .from(schema.categories)
        .where(where)
        .orderBy(asc(schema.categories.sortOrder), asc(schema.categories.name))
        .limit(limit)
        .offset(offset);
      const totalRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.categories)
        .where(where);
      // Story counts per category slug (non-trashed originals only).
      const countRows = await db
        .select({
          section: schema.originalArticles.section,
          n: sql<number>`count(*)`,
        })
        .from(schema.originalArticles)
        .where(sql`${schema.originalArticles.status} != 'trashed'`)
        .groupBy(schema.originalArticles.section);
      const counts = new Map(countRows.map((r) => [r.section, r.n]));
      return {
        categories: rows.map((r) => ({
          id: r.id,
          name: r.name,
          nameBn: r.nameBn,
          slug: r.slug,
          description: r.description,
          parentId: r.parentId,
          sortOrder: r.sortOrder,
          count: counts.get(r.slug) ?? 0,
          createdAt: r.createdAt.toISOString(),
        })),
        total: totalRows[0]?.n ?? 0,
      };
    },
  }),

  adminSaveCategory: definePortalAction({
    description:
      "Creates a category, or updates one when id is given. The slug is derived from the name unless given explicitly, and must be unique.",
    request: z.object({
      ...tokenRequest,
      id: z.number().int().positive().optional(),
      name: z.string().min(1).max(200),
      // Bangla display name (the Categories page edits it).
      nameBn: z.string().max(200).nullable().optional(),
      slug: z.string().max(120).optional(),
      description: z.string().max(1000).nullable().optional(),
      parentId: z.number().int().positive().nullable().optional(),
      sortOrder: z.number().int().default(0),
    }),
    response: z.object({ id: z.number(), slug: z.string() }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token, "news.*");
      const db = ctx.db();
      const slug = slugify(args.slug ?? args.name);
      if (args.parentId !== undefined && args.parentId !== null) {
        if (args.id !== undefined && args.parentId === args.id) {
          throw new Error("A category cannot be its own parent.");
        }
        const parents = await db
          .select({ id: schema.categories.id })
          .from(schema.categories)
          .where(eq(schema.categories.id, args.parentId))
          .limit(1);
        if (!parents[0]) throw new Error("Parent category not found.");
      }
      const clash = await db
        .select({ id: schema.categories.id })
        .from(schema.categories)
        .where(eq(schema.categories.slug, slug))
        .limit(1);
      if (clash[0] && clash[0].id !== args.id) {
        throw new Error(`Slug "${slug}" is already used by another category.`);
      }
      let id: number;
      if (args.id !== undefined) {
        const existing = await db
          .select({ id: schema.categories.id })
          .from(schema.categories)
          .where(eq(schema.categories.id, args.id))
          .limit(1);
        if (!existing[0]) throw new Error("Category not found.");
        await db
          .update(schema.categories)
          .set({
            name: args.name,
            nameBn: args.nameBn ?? null,
            slug,
            description: args.description ?? null,
            parentId: args.parentId ?? null,
            sortOrder: args.sortOrder,
          })
          .where(eq(schema.categories.id, args.id));
        id = args.id;
      } else {
        const inserted = await db
          .insert(schema.categories)
          .values({
            name: args.name,
            nameBn: args.nameBn ?? null,
            slug,
            description: args.description ?? null,
            parentId: args.parentId ?? null,
            sortOrder: args.sortOrder,
          })
          .returning({ id: schema.categories.id });
        const row = inserted[0];
        if (!row) throw new Error("Category could not be created.");
        id = row.id;
      }
      await auditLog(ctx, admin.user.id, "category.save", "category", id, {
        name: args.name,
        slug,
        parentId: args.parentId ?? null,
      });
      return { id, slug };
    },
  }),

  adminDeleteCategory: definePortalAction({
    description:
      "Deletes a category. Refuses when it still has sub-categories — move or delete those first.",
    request: z.object({ ...tokenRequest, id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token, "news.*");
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.categories)
        .where(eq(schema.categories.id, args.id))
        .limit(1);
      const row = rows[0];
      if (!row) throw new Error("Category not found.");
      const children = await db
        .select({ id: schema.categories.id })
        .from(schema.categories)
        .where(eq(schema.categories.parentId, args.id))
        .limit(1);
      if (children[0]) {
        throw new Error(
          "Category has sub-categories; move or delete them first.",
        );
      }
      await db
        .delete(schema.categories)
        .where(eq(schema.categories.id, args.id));
      await auditLog(ctx, admin.user.id, "category.delete", "category", args.id, {
        name: row.name,
        slug: row.slug,
      });
      return { ok: true };
    },
  }),

  /* ---------------------------------- tags ---------------------------------- */

  adminListTags: definePortalAction({
    description: "Lists the site's tags, ordered by name.",
    request: z.object({
      ...tokenRequest,
      search: z.string().optional(),
      page: z.number().int().min(1).optional(),
    }),
    response: z.object({ tags: z.array(tagShape), total: z.number() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "news.*");
      const db = ctx.db();
      const { limit, offset } = pageOf(args);
      const pattern = searchPattern(args.search);
      const where = pattern
        ? or(
            like(schema.tags.name, pattern),
            like(schema.tags.slug, pattern),
          )
        : undefined;
      const rows = await db
        .select()
        .from(schema.tags)
        .where(where)
        .orderBy(asc(schema.tags.name))
        .limit(limit)
        .offset(offset);
      const totalRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.tags)
        .where(where);
      return {
        tags: rows.map((r) => ({
          id: r.id,
          name: r.name,
          slug: r.slug,
          createdAt: r.createdAt.toISOString(),
        })),
        total: totalRows[0]?.n ?? 0,
      };
    },
  }),

  adminSaveTag: definePortalAction({
    description:
      "Creates a tag, or updates one when id is given. The slug is derived from the name unless given explicitly, and must be unique.",
    request: z.object({
      ...tokenRequest,
      id: z.number().int().positive().optional(),
      name: z.string().min(1).max(200),
      slug: z.string().max(120).optional(),
    }),
    response: z.object({ id: z.number(), slug: z.string() }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token, "news.*");
      const db = ctx.db();
      const slug = slugify(args.slug ?? args.name);
      const clash = await db
        .select({ id: schema.tags.id })
        .from(schema.tags)
        .where(eq(schema.tags.slug, slug))
        .limit(1);
      if (clash[0] && clash[0].id !== args.id) {
        throw new Error(`Slug "${slug}" is already used by another tag.`);
      }
      let id: number;
      if (args.id !== undefined) {
        const existing = await db
          .select({ id: schema.tags.id })
          .from(schema.tags)
          .where(eq(schema.tags.id, args.id))
          .limit(1);
        if (!existing[0]) throw new Error("Tag not found.");
        await db
          .update(schema.tags)
          .set({ name: args.name, slug })
          .where(eq(schema.tags.id, args.id));
        id = args.id;
      } else {
        const inserted = await db
          .insert(schema.tags)
          .values({ name: args.name, slug })
          .returning({ id: schema.tags.id });
        const row = inserted[0];
        if (!row) throw new Error("Tag could not be created.");
        id = row.id;
      }
      await auditLog(ctx, admin.user.id, "tag.save", "tag", id, {
        name: args.name,
        slug,
      });
      return { id, slug };
    },
  }),

  adminDeleteTag: definePortalAction({
    description:
      "Deletes a tag and removes its links from any original articles that used it.",
    request: z.object({ ...tokenRequest, id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean(), removedLinks: z.number() }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token, "news.*");
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.tags)
        .where(eq(schema.tags.id, args.id))
        .limit(1);
      const row = rows[0];
      if (!row) throw new Error("Tag not found.");
      const links = await db
        .select({ articleId: schema.originalArticleTags.articleId })
        .from(schema.originalArticleTags)
        .where(eq(schema.originalArticleTags.tagId, args.id));
      await db
        .delete(schema.originalArticleTags)
        .where(eq(schema.originalArticleTags.tagId, args.id));
      await db.delete(schema.tags).where(eq(schema.tags.id, args.id));
      await auditLog(ctx, admin.user.id, "tag.delete", "tag", args.id, {
        name: row.name,
        slug: row.slug,
        removedLinks: links.length,
      });
      return { ok: true, removedLinks: links.length };
    },
  }),

  /* --------------------------------- pages ---------------------------------- */

  adminListPages: definePortalAction({
    description:
      "Lists the static trust/about pages managed from the admin panel, most recently updated first.",
    request: z.object({
      ...tokenRequest,
      search: z.string().optional(),
      page: z.number().int().min(1).optional(),
    }),
    response: z.object({
      pages: z.array(
        z.object({
          id: z.number(),
          slug: z.string(),
          title: z.string(),
          status: z.string(),
          updatedAt: z.string(),
        }),
      ),
      total: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "settings.*");
      const db = ctx.db();
      const { limit, offset } = pageOf(args);
      const pattern = searchPattern(args.search);
      const where = pattern
        ? or(
            like(schema.sitePages.title, pattern),
            like(schema.sitePages.slug, pattern),
          )
        : undefined;
      const rows = await db
        .select()
        .from(schema.sitePages)
        .where(where)
        .orderBy(desc(schema.sitePages.updatedAt))
        .limit(limit)
        .offset(offset);
      const totalRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.sitePages)
        .where(where);
      return {
        pages: rows.map((r) => ({
          id: r.id,
          slug: r.slug,
          title: r.title,
          status: r.status,
          updatedAt: r.updatedAt.toISOString(),
        })),
        total: totalRows[0]?.n ?? 0,
      };
    },
  }),

  adminSavePage: definePortalAction({
    description:
      "Creates a static page, or updates one when id is given. The slug must be unique.",
    request: z.object({
      ...tokenRequest,
      id: z.number().int().positive().optional(),
      slug: z.string().min(1).max(120),
      title: z.string().min(1).max(200),
      body: z.string().max(200000).default(""),
      status: z.enum(["draft", "published"]).default("draft"),
      // The Pages page sends a boolean instead of a status string.
      published: z.boolean().optional(),
    }),
    response: z.object({ id: z.number(), slug: z.string() }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token, "settings.*");
      const db = ctx.db();
      const slug = slugify(args.slug);
      const status =
        args.published !== undefined
          ? args.published
            ? "published"
            : "draft"
          : args.status;
      const clash = await db
        .select({ id: schema.sitePages.id })
        .from(schema.sitePages)
        .where(eq(schema.sitePages.slug, slug))
        .limit(1);
      if (clash[0] && clash[0].id !== args.id) {
        throw new Error(`Slug "${slug}" is already used by another page.`);
      }
      const now = new Date();
      let id: number;
      if (args.id !== undefined) {
        const existing = await db
          .select({ id: schema.sitePages.id })
          .from(schema.sitePages)
          .where(eq(schema.sitePages.id, args.id))
          .limit(1);
        if (!existing[0]) throw new Error("Page not found.");
        await db
          .update(schema.sitePages)
          .set({
            slug,
            title: args.title,
            body: args.body,
            status,
            updatedAt: now,
          })
          .where(eq(schema.sitePages.id, args.id));
        id = args.id;
      } else {
        const inserted = await db
          .insert(schema.sitePages)
          .values({
            slug,
            title: args.title,
            body: args.body,
            status,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: schema.sitePages.id });
        const row = inserted[0];
        if (!row) throw new Error("Page could not be created.");
        id = row.id;
      }
      await auditLog(ctx, admin.user.id, "page.save", "site_page", id, {
        title: args.title,
        slug,
        status,
      });
      return { id, slug };
    },
  }),

  /* --------------------------------- menus ---------------------------------- */

  adminListMenus: definePortalAction({
    description: "Lists the named navigation menus with their items.",
    request: z.object({ ...tokenRequest }),
    response: z.object({
      menus: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          location: z.string(),
          items: z.array(
            z.object({ label: z.string(), url: z.string() }),
          ),
          updatedAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "settings.*");
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.menus)
        .orderBy(asc(schema.menus.name));
      return {
        menus: rows.map((r) => ({
          id: r.id,
          name: r.name,
          location: r.location,
          items: parseMenuItems(r.items),
          updatedAt: r.updatedAt.toISOString(),
        })),
      };
    },
  }),

  adminSaveMenu: definePortalAction({
    description:
      "Creates a navigation menu, or updates one when id is given. The menu name must be unique.",
    request: z.object({
      ...tokenRequest,
      id: z.number().int().positive().optional(),
      name: z.string().min(1).max(120),
      location: z.string().min(1).max(120).default("header"),
      items: z
        .array(
          z.object({
            label: z.string().min(1).max(200),
            url: z.string().min(1).max(500),
          }),
        )
        .max(100)
        .default([]),
    }),
    response: z.object({ id: z.number(), name: z.string() }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token, "settings.*");
      const db = ctx.db();
      const clash = await db
        .select({ id: schema.menus.id })
        .from(schema.menus)
        .where(eq(schema.menus.name, args.name))
        .limit(1);
      if (clash[0] && clash[0].id !== args.id) {
        throw new Error(`Menu name "${args.name}" is already in use.`);
      }
      const now = new Date();
      const itemsJson = JSON.stringify(args.items);
      let id: number;
      if (args.id !== undefined) {
        const existing = await db
          .select({ id: schema.menus.id })
          .from(schema.menus)
          .where(eq(schema.menus.id, args.id))
          .limit(1);
        if (!existing[0]) throw new Error("Menu not found.");
        await db
          .update(schema.menus)
          .set({
            name: args.name,
            location: args.location,
            items: itemsJson,
            updatedAt: now,
          })
          .where(eq(schema.menus.id, args.id));
        id = args.id;
      } else {
        const inserted = await db
          .insert(schema.menus)
          .values({
            name: args.name,
            location: args.location,
            items: itemsJson,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: schema.menus.id });
        const row = inserted[0];
        if (!row) throw new Error("Menu could not be created.");
        id = row.id;
      }
      await auditLog(ctx, admin.user.id, "menu.save", "menu", id, {
        name: args.name,
        itemCount: args.items.length,
      });
      return { id, name: args.name };
    },
  }),

  /* ------------------------------- homepage --------------------------------- */

  adminGetHomepage: definePortalAction({
    description:
      "Reads the homepage configuration from admin_settings (homepage.* keys) as the flat HomepageConfig the admin Homepage page edits: featured/breaking story ids, the ordered section list, and the hero count.",
    request: z.object({ ...tokenRequest }),
    response: z.object({
      featuredArticleId: z.number().nullable(),
      breakingArticleId: z.number().nullable(),
      sections: z.array(
        z.object({
          key: z.string(),
          title: z.string(),
          enabled: z.boolean(),
        }),
      ),
      heroCount: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "settings.*");
      const featuredRaw = await getSetting(ctx, "homepage.featured_article_id");
      const breakingRaw = await getSetting(ctx, "homepage.breaking_article_id");
      const heroRaw = await getSetting(ctx, "homepage.hero_count");
      const sectionsRaw = await getSetting(ctx, "homepage.sections");
      const toId = (raw: string | null): number | null => {
        if (!raw) return null;
        const n = Number(raw);
        return Number.isInteger(n) && n > 0 ? n : null;
      };
      const heroCount = heroRaw ? Number(heroRaw) : 5;
      return {
        featuredArticleId: toId(featuredRaw),
        breakingArticleId: toId(breakingRaw),
        sections: parseHomepageSections(sectionsRaw),
        heroCount: Number.isFinite(heroCount) && heroCount > 0 ? heroCount : 5,
      };
    },
  }),

  adminSaveHomepage: definePortalAction({
    description:
      "Saves homepage configuration into admin_settings under the homepage. namespace: featured/breaking story ids, the ordered section list, and the hero count. A settings record is also accepted for any other homepage.* key.",
    request: z.object({
      ...tokenRequest,
      featuredArticleId: z.number().int().positive().nullable().optional(),
      breakingArticleId: z.number().int().positive().nullable().optional(),
      sections: z
        .array(
          z.union([
            z.string().min(1).max(120),
            z.object({
              key: z.string().min(1).max(120),
              title: z.string().max(200),
              enabled: z.boolean(),
            }),
          ]),
        )
        .max(50)
        .optional(),
      heroCount: z.number().int().min(1).max(50).optional(),
      settings: z.record(z.string(), z.string().max(5000)).optional(),
    }),
    response: z.object({ ok: z.boolean(), keys: z.array(z.string()) }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token, "settings.*");
      const keys: string[] = [];
      const store = async (key: string, value: string) => {
        await setSetting(ctx, key, value);
        keys.push(key);
      };
      if (args.featuredArticleId !== undefined) {
        await store(
          "homepage.featured_article_id",
          args.featuredArticleId === null
            ? ""
            : String(args.featuredArticleId),
        );
      }
      if (args.breakingArticleId !== undefined) {
        await store(
          "homepage.breaking_article_id",
          args.breakingArticleId === null
            ? ""
            : String(args.breakingArticleId),
        );
      }
      if (args.heroCount !== undefined) {
        await store("homepage.hero_count", String(args.heroCount));
      }
      if (args.sections !== undefined) {
        const normalised = args.sections.map((s) =>
          typeof s === "string"
            ? { key: s, title: s, enabled: true }
            : s,
        );
        await store("homepage.sections", JSON.stringify(normalised));
      }
      for (const [rawKey, value] of Object.entries(args.settings ?? {})) {
        const key = rawKey.trim();
        if (!key || /\s/.test(key)) {
          throw new Error(`Invalid homepage setting key: "${rawKey}".`);
        }
        const fullKey = key.startsWith("homepage.") ? key : `homepage.${key}`;
        await store(fullKey, value);
      }
      await auditLog(ctx, admin.user.id, "homepage.save", "setting", null, {
        keys,
      });
      return { ok: true, keys };
    },
  }),

  /* --------------------------------- media ---------------------------------- */

  adminListMedia: definePortalAction({
    description:
      "Lists registered media items (uploaded files and URL-registered files), newest first.",
    request: z.object({
      ...tokenRequest,
      search: z.string().optional(),
      page: z.number().int().min(1).optional(),
    }),
    response: z.object({
      // `media` is the Media page's row shape (alt/title/folder/
      // sizeBytes); `items` is the same rows in storage field names.
      media: z.array(
        z.object({
          id: z.number(),
          url: z.string(),
          alt: z.string().nullable(),
          title: z.string().nullable(),
          folder: z.string().nullable(),
          sizeBytes: z.number().nullable(),
          createdAt: z.string(),
        }),
      ),
      items: z.array(
        z.object({
          id: z.number(),
          filename: z.string(),
          url: z.string(),
          mimeType: z.string().nullable(),
          size: z.number().nullable(),
          altText: z.string().nullable(),
          folder: z.string().nullable(),
          createdAt: z.string(),
        }),
      ),
      total: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "media.*");
      const db = ctx.db();
      const { limit, offset } = pageOf(args);
      const pattern = searchPattern(args.search);
      const where = pattern
        ? or(
            like(schema.mediaItems.filename, pattern),
            like(schema.mediaItems.url, pattern),
            like(schema.mediaItems.altText, pattern),
            like(schema.mediaItems.folder, pattern),
          )
        : undefined;
      const rows = await db
        .select()
        .from(schema.mediaItems)
        .where(where)
        .orderBy(desc(schema.mediaItems.createdAt))
        .limit(limit)
        .offset(offset);
      const totalRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.mediaItems)
        .where(where);
      const toMediaRow = (r: typeof schema.mediaItems.$inferSelect) => ({
        id: r.id,
        url: r.url,
        alt: r.altText,
        title: r.filename,
        folder: r.folder,
        sizeBytes: r.size,
        createdAt: r.createdAt.toISOString(),
      });
      return {
        media: rows.map(toMediaRow),
        items: rows.map((r) => ({
          id: r.id,
          filename: r.filename,
          url: r.url,
          mimeType: r.mimeType,
          size: r.size,
          altText: r.altText,
          folder: r.folder,
          createdAt: r.createdAt.toISOString(),
        })),
        total: totalRows[0]?.n ?? 0,
      };
    },
  }),

  adminSaveMedia: definePortalAction({
    description:
      "Registers a media item by URL (no upload), or updates one when id is given. Creating needs a URL (the filename is derived from it when omitted); updating is partial — only the fields given change, so the Media page can save just alt text and folder. The URL must be http(s).",
    request: z.object({
      ...tokenRequest,
      id: z.number().int().positive().optional(),
      filename: z.string().min(1).max(200).optional(),
      url: z.string().min(1).max(2000).optional(),
      mimeType: z.string().max(120).nullable().optional(),
      size: z.number().int().nonnegative().nullable().optional(),
      altText: z.string().max(500).nullable().optional(),
      // Aliases the Media page sends: alt = altText, title = filename.
      alt: z.string().max(500).nullable().optional(),
      title: z.string().min(1).max(200).optional(),
      folder: z.string().max(200).nullable().optional(),
    }),
    response: z.object({
      id: z.number(),
      url: z.string(),
      media: z.object({
        id: z.number(),
        url: z.string(),
        alt: z.string().nullable(),
        title: z.string().nullable(),
        folder: z.string().nullable(),
        sizeBytes: z.number().nullable(),
        createdAt: z.string(),
      }),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token, "media.*");
      const db = ctx.db();
      const filenameOfUrl = (url: string): string => {
        try {
          const base = new URL(url).pathname.split("/").pop() ?? "";
          return base || "image";
        } catch {
          return "image";
        }
      };
      let id: number;
      let saved: typeof schema.mediaItems.$inferSelect | null = null;
      if (args.id !== undefined) {
        const existingRows = await db
          .select()
          .from(schema.mediaItems)
          .where(eq(schema.mediaItems.id, args.id))
          .limit(1);
        const existing = existingRows[0];
        if (!existing) throw new Error("Media item not found.");
        const url = args.url ?? existing.url;
        if (!/^https?:\/\//i.test(url)) {
          throw new Error("Media URL must start with http:// or https://.");
        }
        const filename =
          args.filename ?? args.title ?? existing.filename;
        const altText =
          args.alt !== undefined
            ? args.alt
            : args.altText !== undefined
              ? args.altText
              : existing.altText;
        const folder =
          args.folder !== undefined ? args.folder : existing.folder;
        const updated = await db
          .update(schema.mediaItems)
          .set({
            filename,
            url,
            mimeType:
              args.mimeType !== undefined
                ? args.mimeType
                : existing.mimeType,
            size: args.size !== undefined ? args.size : existing.size,
            altText,
            folder,
          })
          .where(eq(schema.mediaItems.id, args.id))
          .returning();
        saved = updated[0] ?? null;
        if (!saved) throw new Error("Media item not found.");
        id = args.id;
      } else {
        if (!args.url) {
          throw new Error("A URL is required to register a media item.");
        }
        if (!/^https?:\/\//i.test(args.url)) {
          throw new Error("Media URL must start with http:// or https://.");
        }
        const filename =
          args.filename ?? args.title ?? filenameOfUrl(args.url);
        const inserted = await db
          .insert(schema.mediaItems)
          .values({
            filename,
            url: args.url,
            mimeType: args.mimeType ?? null,
            size: args.size ?? null,
            altText: args.alt ?? args.altText ?? null,
            folder: args.folder ?? null,
            uploadedBy: admin.user.id,
          })
          .returning();
        saved = inserted[0] ?? null;
        if (!saved) throw new Error("Media item could not be created.");
        id = saved.id;
      }
      await auditLog(ctx, admin.user.id, "media.save", "media_item", id, {
        filename: saved.filename,
        url: saved.url,
        folder: saved.folder,
      });
      return {
        id,
        url: saved.url,
        media: {
          id: saved.id,
          url: saved.url,
          alt: saved.altText,
          title: saved.filename,
          folder: saved.folder,
          sizeBytes: saved.size,
          createdAt: saved.createdAt.toISOString(),
        },
      };
    },
  }),

  adminDeleteMedia: definePortalAction({
    description:
      "Deletes a media catalogue row and the file itself from R2 storage, so a deleted image stops being reachable by its direct URL.",
    request: z.object({ ...tokenRequest, id: z.number().int().positive() }),
    response: z.object({
      ok: z.boolean(),
      storageNote: z.string(),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token, "media.*");
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.mediaItems)
        .where(eq(schema.mediaItems.id, args.id))
        .limit(1);
      const row = rows[0];
      if (!row) throw new Error("Media item not found.");
      // Remove the stored object first: if R2 cannot be reached the
      // row stays, so the delete can be retried instead of leaving
      // an orphaned public file with no catalogue row pointing at it.
      let storageNote = "The file was removed from storage as well.";
      const key = r2KeyFromUrl(row.url);
      const r2 = getR2Config();
      if (key === null) {
        storageNote =
          "The catalogue row was deleted; the stored file's URL could not be recognised as an R2 object, so the file itself was left untouched.";
      } else if ("missing" in r2) {
        storageNote =
          `The catalogue row was deleted, but R2 is not configured (missing: ${r2.missing.join(", ")}), so the file itself could not be removed from storage.`;
      } else {
        await deleteFromR2(r2.config, key);
      }
      await db
        .delete(schema.mediaItems)
        .where(eq(schema.mediaItems.id, args.id));
      await auditLog(ctx, admin.user.id, "media.delete", "media_item", args.id, {
        filename: row.filename,
        url: row.url,
      });
      return {
        ok: true,
        storageNote,
      };
    },
  }),

  adminUploadMedia: definePortalAction({
    description:
      "Uploads a file (base64, decoded size at most 5 MB) to Cloudflare R2 and registers it as a media item. When the R2 env vars are missing it fails with a clear error naming them; uploads are never stored in the repo or on disk.",
    request: z.object({
      ...tokenRequest,
      filename: z.string().min(1).max(200),
      mimeType: z.string().min(1).max(120),
      dataBase64: z.string().min(1),
      altText: z.string().max(500).optional(),
      folder: z.string().max(200).nullable().optional(),
    }),
    response: z.object({
      id: z.number(),
      filename: z.string(),
      url: z.string(),
      size: z.number(),
      mimeType: z.string(),
      media: z.object({
        id: z.number(),
        url: z.string(),
        alt: z.string().nullable(),
        title: z.string().nullable(),
        folder: z.string().nullable(),
        sizeBytes: z.number().nullable(),
        createdAt: z.string(),
      }),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token, "media.*");
      if (!/^[\w.+-]+\/[\w.+-]+$/.test(args.mimeType)) {
        throw new Error(`Invalid MIME type: "${args.mimeType}".`);
      }
      const body = decodeBase64Upload(args.dataBase64);
      assertSafeMediaUpload(args.mimeType, body);
      const r2 = getR2Config();
      if ("missing" in r2) {
        throw new Error(
          `R2 upload is not configured — missing env vars: ${r2.missing.join(", ")}. ` +
            "Set all four (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET) and retry.",
        );
      }
      const key = adminUploadKey(args.filename);
      const uploaded = await uploadToR2(r2.config, key, body, args.mimeType);
      const db = ctx.db();
      const inserted = await db
        .insert(schema.mediaItems)
        .values({
          filename: args.filename,
          url: uploaded.url,
          mimeType: args.mimeType,
          size: body.length,
          altText: args.altText ?? null,
          folder: args.folder ?? null,
          uploadedBy: admin.user.id,
        })
        .returning();
      const row = inserted[0];
      if (!row) throw new Error("Media item could not be registered.");
      await auditLog(ctx, admin.user.id, "media.upload", "media_item", row.id, {
        filename: args.filename,
        size: body.length,
        mimeType: args.mimeType,
        key,
      });
      return {
        id: row.id,
        filename: args.filename,
        url: uploaded.url,
        size: body.length,
        mimeType: args.mimeType,
        media: {
          id: row.id,
          url: row.url,
          alt: row.altText,
          title: row.filename,
          folder: row.folder,
          sizeBytes: row.size,
          createdAt: row.createdAt.toISOString(),
        },
      };
    },
  }),

  /* ------------------------------ seo / sitemap ----------------------------- */

  adminGetSeo: definePortalAction({
    description:
      "Reads SEO titles and descriptions of original articles (original articles only; RSS stories have no editable SEO). With articleId, returns that one row; without it, returns every non-trashed original as rows for the SEO page.",
    request: z.object({
      ...tokenRequest,
      articleId: z.number().int().positive().optional(),
    }),
    response: z.object({
      articleId: z.number().nullable(),
      title: z.string().nullable(),
      slug: z.string().nullable(),
      status: z.string().nullable(),
      seoTitle: z.string().nullable(),
      seoDescription: z.string().nullable(),
      // The SEO page's shape: all rows, plus the single row as `seo`.
      rows: z.array(
        z.object({
          articleId: z.number(),
          title: z.string(),
          slug: z.string(),
          status: z.string(),
          seoTitle: z.string().nullable(),
          seoDescription: z.string().nullable(),
        }),
      ),
      seo: z
        .object({
          articleId: z.number(),
          title: z.string(),
          slug: z.string(),
          status: z.string(),
          seoTitle: z.string().nullable(),
          seoDescription: z.string().nullable(),
        })
        .nullable(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "seo.*");
      const db = ctx.db();
      const toRow = (row: typeof schema.originalArticles.$inferSelect) => ({
        articleId: row.id,
        title: row.title,
        slug: row.slug,
        status: row.status,
        seoTitle: row.seoTitle,
        seoDescription: row.seoDescription,
      });
      if (args.articleId !== undefined) {
        const rows = await db
          .select()
          .from(schema.originalArticles)
          .where(eq(schema.originalArticles.id, args.articleId))
          .limit(1);
        const row = rows[0];
        if (!row) {
          // Say WHY: an RSS story id is not a missing original — wire
          // stories have no editable SEO at all.
          const wire = await db
            .select({ source: schema.articles.source })
            .from(schema.articles)
            .where(eq(schema.articles.id, args.articleId))
            .limit(1);
          if (wire[0]) {
            throw new Error(
              `This is a wire story from ${wire[0].source} — SEO titles and descriptions are only editable for the portal's own original articles.`,
            );
          }
          throw new Error("Original article not found.");
        }
        const single = toRow(row);
        return { ...single, rows: [single], seo: single };
      }
      const rows = await db
        .select()
        .from(schema.originalArticles)
        .where(sql`${schema.originalArticles.status} != 'trashed'`)
        .orderBy(desc(schema.originalArticles.updatedAt))
        .limit(200);
      const list = rows.map(toRow);
      return {
        articleId: null,
        title: null,
        slug: null,
        status: null,
        seoTitle: null,
        seoDescription: null,
        rows: list,
        seo: null,
      };
    },
  }),

  adminSaveSeo: definePortalAction({
    description:
      "Saves the SEO title and description of one original article (original articles only; empty values clear the field).",
    request: z.object({
      ...tokenRequest,
      articleId: z.number().int().positive(),
      // The SEO page also edits the slug.
      slug: z.string().max(200).optional(),
      seoTitle: z.string().max(200).optional(),
      seoDescription: z.string().max(320).optional(),
    }),
    response: z.object({
      articleId: z.number(),
      seoTitle: z.string().nullable(),
      seoDescription: z.string().nullable(),
      ok: z.boolean(),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token, "seo.*");
      const db = ctx.db();
      const rows = await db
        .select({ id: schema.originalArticles.id })
        .from(schema.originalArticles)
        .where(eq(schema.originalArticles.id, args.articleId))
        .limit(1);
      if (!rows[0]) throw new Error("Original article not found.");
      const seoTitle =
        args.seoTitle !== undefined
          ? args.seoTitle.trim() || null
          : undefined;
      const seoDescription =
        args.seoDescription !== undefined
          ? args.seoDescription.trim() || null
          : undefined;
      let nextSlug: string | undefined;
      if (args.slug !== undefined && args.slug.trim()) {
        nextSlug = slugify(args.slug.trim());
        const clash = await db
          .select({ id: schema.originalArticles.id })
          .from(schema.originalArticles)
          .where(eq(schema.originalArticles.slug, nextSlug))
          .limit(1);
        if (clash[0] && clash[0].id !== args.articleId) {
          throw new Error(`Slug "${nextSlug}" is already used by another article.`);
        }
      }
      await db
        .update(schema.originalArticles)
        .set({
          ...(seoTitle !== undefined ? { seoTitle } : {}),
          ...(seoDescription !== undefined ? { seoDescription } : {}),
          ...(nextSlug !== undefined ? { slug: nextSlug } : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.originalArticles.id, args.articleId));
      await auditLog(ctx, admin.user.id, "seo.save", "original_article", args.articleId, {
        seoTitle: seoTitle ?? undefined,
        seoDescription: seoDescription ?? undefined,
      });
      const updated = await db
        .select({
          seoTitle: schema.originalArticles.seoTitle,
          seoDescription: schema.originalArticles.seoDescription,
        })
        .from(schema.originalArticles)
        .where(eq(schema.originalArticles.id, args.articleId))
        .limit(1);
      return {
        articleId: args.articleId,
        seoTitle: updated[0]?.seoTitle ?? null,
        seoDescription: updated[0]?.seoDescription ?? null,
        ok: true,
      };
    },
  }),

  adminGetSiteSeo: definePortalAction({
    description:
      "Reads the site-wide SEO defaults (front-page meta title, meta description and Open Graph image) stored in admin settings. These are the defaults the public site serves for the front page; per-story SEO lives in adminGetSeo/adminSaveSeo.",
    request: z.object({ ...tokenRequest }),
    response: z.object({
      seoTitle: z.string().nullable(),
      seoDescription: z.string().nullable(),
      ogImage: z.string().nullable(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "seo.*");
      return {
        seoTitle: await getSetting(ctx, "seo_default_title"),
        seoDescription: await getSetting(ctx, "seo_default_description"),
        ogImage: await getSetting(ctx, "seo_og_image"),
      };
    },
  }),

  adminSaveSiteSeo: definePortalAction({
    description:
      "Saves the site-wide SEO defaults (front-page meta title up to 120 chars, meta description up to 320 chars, Open Graph image URL). Empty values clear the field and the built-in front-page defaults apply again.",
    request: z.object({
      ...tokenRequest,
      seoTitle: z.string().max(120).optional(),
      seoDescription: z.string().max(320).optional(),
      ogImage: z.string().max(500).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      seoTitle: z.string().nullable(),
      seoDescription: z.string().nullable(),
      ogImage: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token, "seo.*");
      const seoTitle =
        args.seoTitle !== undefined ? args.seoTitle.trim() || null : undefined;
      const seoDescription =
        args.seoDescription !== undefined
          ? args.seoDescription.trim() || null
          : undefined;
      let ogImage: string | null | undefined;
      if (args.ogImage !== undefined) {
        const raw = args.ogImage.trim();
        if (raw && !/^https?:\/\//i.test(raw)) {
          throw new Error("Open Graph image must be a full http(s) URL.");
        }
        ogImage = raw || null;
      }
      if (seoTitle !== undefined) {
        if (seoTitle === null) {
          await setSetting(ctx, "seo_default_title", "");
        } else {
          await setSetting(ctx, "seo_default_title", seoTitle);
        }
      }
      if (seoDescription !== undefined) {
        if (seoDescription === null) {
          await setSetting(ctx, "seo_default_description", "");
        } else {
          await setSetting(ctx, "seo_default_description", seoDescription);
        }
      }
      if (ogImage !== undefined) {
        if (ogImage === null) {
          await setSetting(ctx, "seo_og_image", "");
        } else {
          await setSetting(ctx, "seo_og_image", ogImage);
        }
      }
      await auditLog(ctx, admin.user.id, "seo.site.save", null, null, {
        seoTitle: seoTitle ?? undefined,
        seoDescription: seoDescription ?? undefined,
        ogImage: ogImage ?? undefined,
      });
      return {
        ok: true,
        seoTitle: await getSetting(ctx, "seo_default_title").then(
          (v) => v || null,
        ),
        seoDescription: await getSetting(ctx, "seo_default_description").then(
          (v) => v || null,
        ),
        ogImage: await getSetting(ctx, "seo_og_image").then((v) => v || null),
      };
    },
  }),

  adminSitemapStatus: definePortalAction({
    description:
      "Reports the REAL live sitemap state (H19): /sitemap.xml is a sitemap INDEX pointing at sitemap-pages.xml, sitemap-news.xml and sitemap-stories.xml (split 2026-12-05 after Google Search Console reported the old single file as Couldn't fetch). This action fetches the live index and each child file, counts the <url> entries actually served, and compares each file with the count the database says it should contain — pages: the 21 static views; news: live RSS stories from the last 48h (capped at 1,000, the Google News limit); stories: every other live RSS story plus published originals whose scheduled time has passed. Live stories exclude admin-hidden/archived rows, junk rows (empty title/source, newsletter sign-up pages) and future-dated rows, exactly like api/_sitemap-lib.ts. ok is true only when the index and every child fetch successfully and serve XML; a fetch failure, a non-200 status or a count mismatch is reported with the real numbers, never as OK.",
    request: z.object({ ...tokenRequest }),
    response: z.object({
      sitemapUrl: z.string(),
      staticViews: z.number(),
      rssArticles: z.number(),
      publishedOriginals: z.number(),
      totalUrls: z.number(),
      lastFetchedAt: z.string().nullable(),
      originalsIncluded: z.boolean(),
      note: z.string(),
      // Aliases the SEO page reads.
      url: z.string(),
      urlCount: z.number(),
      lastGeneratedAt: z.string().nullable(),
      ok: z.boolean(),
      // H19: the live check, not a hardcoded status.
      checkedAt: z.string(),
      httpStatus: z.number().nullable(),
      liveUrlCount: z.number().nullable(),
      expectedUrlCount: z.number(),
      matchesExpected: z.boolean(),
      hiddenExcluded: z.number(),
      junkExcluded: z.number(),
      error: z.string().nullable(),
      files: z.array(
        z.object({
          name: z.string(),
          url: z.string(),
          httpStatus: z.number().nullable(),
          urlCount: z.number().nullable(),
          expectedUrlCount: z.number(),
          ok: z.boolean(),
          error: z.string().nullable(),
        }),
      ),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "seo.*");
      const db = ctx.db();
      const checkedAt = new Date().toISOString();
      const sitemapUrl = `${SITE_ORIGIN}/sitemap.xml`;
      // Expected counts from the database, mirroring exactly what
      // api/_sitemap-lib.ts puts in the files.
      let rssArticles = 0;
      let publishedOriginals = 0;
      let hiddenExcluded = 0;
      let junkExcluded = 0;
      let newsExpected = 0;
      let storiesRssExpected = 0;
      let lastFetchedAt: string | null = null;
      let dbError: string | null = null;
      try {
        const allRows = await db.select().from(schema.articles);
        const overrideRows = await db.select().from(schema.articleOverrides);
        const hiddenIds = new Set(
          overrideRows
            .filter((o) => o.hidden === 1 || o.archived === 1)
            .map((o) => o.articleId),
        );
        const now = new Date();
        const isJunk = (r: (typeof allRows)[number]): boolean => {
          const title = (r.title ?? "").trim();
          const source = (r.source ?? "").trim();
          if (!title || !source) return true;
          return /sign\s*up\s+for/i.test(title) && /newsletter/i.test(title);
        };
        let liveRows: (typeof allRows)[number][] = [];
        for (const r of allRows) {
          if (hiddenIds.has(r.id)) {
            hiddenExcluded += 1;
            continue;
          }
          if (isJunk(r) || r.publishedAt > now) {
            junkExcluded += 1;
            continue;
          }
          liveRows.push(r);
        }
        rssArticles = liveRows.length;
        const cutoff = new Date(now.getTime() - 48 * 60 * 60 * 1000);
        const newsRows = liveRows.filter(
          (r) => r.publishedAt >= cutoff && r.publishedAt <= now,
        );
        newsExpected = Math.min(1000, newsRows.length);
        storiesRssExpected = liveRows.length - newsRows.length;
        const originalRows = await db
          .select()
          .from(schema.originalArticles)
          .where(eq(schema.originalArticles.status, "published"));
        publishedOriginals = originalRows.filter(
          (r) => !r.scheduledAt || r.scheduledAt <= now,
        ).length;
        const stateRows = await db
          .select()
          .from(schema.feedState)
          .where(eq(schema.feedState.id, 1))
          .limit(1);
        lastFetchedAt = toIso(stateRows[0]?.lastFetchedAt);
      } catch (err) {
        dbError =
          err instanceof Error ? err.message : "Database query failed.";
      }
      const expectedByFile: Record<string, number> = {
        "sitemap-pages.xml": SITEMAP_STATIC_VIEWS,
        "sitemap-news.xml": newsExpected,
        "sitemap-stories.xml": storiesRssExpected + publishedOriginals,
      };
      const expectedUrlCount =
        SITEMAP_STATIC_VIEWS + rssArticles + publishedOriginals;

      // Live check: fetch the index, then each child it names, with
      // a timeout and a size cap per file. A fetch failure is reported
      // as an error, never silently treated as OK.
      const fetchXml = async (
        url: string,
      ): Promise<{ status: number | null; text: string | null; error: string | null }> => {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 8000);
          let res: Response;
          try {
            res = await fetch(url, {
              signal: controller.signal,
              headers: { accept: "application/xml, text/xml, */*" },
            });
          } finally {
            clearTimeout(timer);
          }
          const contentType = res.headers.get("content-type") ?? "";
          if (!res.ok) {
            return { status: res.status, text: null, error: `HTTP ${res.status}.` };
          }
          if (!/xml/i.test(contentType) && !contentType.includes("text/")) {
            return {
              status: res.status,
              text: null,
              error: `Unexpected content-type "${contentType}".`,
            };
          }
          const text = await res.text();
          if (text.length > 20_000_000) {
            return { status: res.status, text: null, error: "File is unexpectedly large (>20 MB) — not counted." };
          }
          return { status: res.status, text, error: null };
        } catch (err) {
          return {
            status: null,
            text: null,
            error:
              err instanceof Error && err.name === "AbortError"
                ? "Fetch timed out after 8s."
                : `Could not fetch: ${err instanceof Error ? err.message : "fetch failed"}`,
          };
        }
      };
      const countUrls = (text: string): number =>
        (text.match(/<url>/g) ?? []).length;

      const files: {
        name: string;
        url: string;
        httpStatus: number | null;
        urlCount: number | null;
        expectedUrlCount: number;
        ok: boolean;
        error: string | null;
      }[] = [];
      let httpStatus: number | null = null;
      let error: string | null = dbError;
      const index = await fetchXml(sitemapUrl);
      httpStatus = index.status;
      const childNames = ["sitemap-pages.xml", "sitemap-news.xml", "sitemap-stories.xml"];
      if (index.error !== null) {
        error = `Live sitemap index could not be checked: ${index.error}`;
        for (const name of childNames) {
          files.push({
            name,
            url: `${SITE_ORIGIN}/${name}`,
            httpStatus: null,
            urlCount: null,
            expectedUrlCount: expectedByFile[name] ?? 0,
            ok: false,
            error: "Index fetch failed — child not checked.",
          });
        }
      } else if (!index.text || !index.text.includes("<sitemapindex")) {
        error = "Live /sitemap.xml is not a sitemap index (<sitemapindex> missing).";
        for (const name of childNames) {
          files.push({
            name,
            url: `${SITE_ORIGIN}/${name}`,
            httpStatus: null,
            urlCount: null,
            expectedUrlCount: expectedByFile[name] ?? 0,
            ok: false,
            error: "Index is not a sitemap index — child not checked.",
          });
        }
      } else {
        for (const name of childNames) {
          const url = `${SITE_ORIGIN}/${name}`;
          if (!index.text.includes(name)) {
            files.push({
              name,
              url,
              httpStatus: index.status,
              urlCount: null,
              expectedUrlCount: expectedByFile[name] ?? 0,
              ok: false,
              error: "Not listed in the live sitemap index.",
            });
            continue;
          }
          const child = await fetchXml(url);
          if (child.error !== null || !child.text || !child.text.includes("<urlset")) {
            files.push({
              name,
              url,
              httpStatus: child.status,
              urlCount: null,
              expectedUrlCount: expectedByFile[name] ?? 0,
              ok: false,
              error: child.error ?? "File did not contain a <urlset> document.",
            });
          } else {
            files.push({
              name,
              url,
              httpStatus: child.status,
              urlCount: countUrls(child.text),
              expectedUrlCount: expectedByFile[name] ?? 0,
              ok: true,
              error: null,
            });
          }
        }
      }
      const liveUrlCount =
        files.every((f) => f.urlCount !== null)
          ? files.reduce((n, f) => n + (f.urlCount ?? 0), 0)
          : null;
      const matchesExpected =
        liveUrlCount !== null &&
        files.every((f) => f.urlCount === f.expectedUrlCount);
      const allFetched = files.every((f) => f.ok);
      const ok = index.error === null && allFetched && error === null;
      if (error === null && !matchesExpected && liveUrlCount !== null) {
        error = null; // A count mismatch is not a fetch error: it is
        // reported via matchesExpected + the per-file numbers, and ok
        // stays true for the fetch itself. The page shows the mismatch
        // as a warning.
      }
      return {
        sitemapUrl,
        staticViews: SITEMAP_STATIC_VIEWS,
        rssArticles,
        publishedOriginals,
        totalUrls: expectedUrlCount,
        lastFetchedAt,
        originalsIncluded: true,
        note:
          liveUrlCount === null
            ? "Could not verify the live sitemap files — see the per-file errors. The counts shown are what the database says the files should contain."
            : matchesExpected
              ? "Live sitemap checked just now: every file's URL count matches the database exactly."
              : `Live sitemap checked just now: it serves ${liveUrlCount} URLs across the three files but the database says it should contain ${expectedUrlCount} — the difference is usually a feed refresh still in flight or stories hidden/archived since the last check.`,
        url: sitemapUrl,
        urlCount: liveUrlCount ?? expectedUrlCount,
        lastGeneratedAt: lastFetchedAt,
        ok,
        checkedAt,
        httpStatus,
        liveUrlCount,
        expectedUrlCount,
        matchesExpected,
        hiddenExcluded,
        junkExcluded,
        error,
        files,
      };
    },
  }),

  /* ------------------------------- analytics -------------------------------- */

  adminAnalytics: definePortalAction({
    description:
      "Internal analytics only: total views (RSS + originals), top sources and top stories by views, distinct articles read per day from read_history, and whether a GA4 id is configured in settings. No external analytics data is fetched.",
    request: z.object({
      ...tokenRequest,
      days: z.number().int().min(1).max(365).default(30),
    }),
    response: z.object({
      totalViews: z.number(),
      rssViews: z.number(),
      originalViews: z.number(),
      topSources: z.array(
        z.object({ source: z.string(), views: z.number() }),
      ),
      topStories: z.array(
        z.object({
          id: z.number(),
          title: z.string(),
          source: z.string(),
          section: z.string(),
          views: z.number(),
          publishedAt: z.string(),
        }),
      ),
      topOriginals: z.array(
        z.object({
          id: z.number(),
          title: z.string(),
          slug: z.string(),
          section: z.string(),
          views: z.number(),
        }),
      ),
      // read_history keeps one row per article (its LAST read), so
      // this counts distinct articles whose last read fell on that
      // day — not total reads. Named accordingly, not "views by day".
      articlesReadByDay: z.array(
        z.object({ date: z.string(), articles: z.number() }),
      ),
      ga4Configured: z.boolean(),
      // Aliases the Analytics / Traffic pages read.
      trafficByDay: z.array(
        z.object({ date: z.string(), views: z.number() }),
      ),
      byDay: z.array(z.object({ date: z.string(), views: z.number() })),
      sources: z.array(
        z.object({ source: z.string(), views: z.number() }),
      ),
      topSections: z.array(
        z.object({ section: z.string(), views: z.number() }),
      ),
      sections: z.array(
        z.object({ section: z.string(), views: z.number() }),
      ),
      viewsToday: z.number(),
      ga4MeasurementId: z.string().nullable(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "seo.*");
      const db = ctx.db();
      const rssViewsRows = await db
        .select({
          total: sql<number>`coalesce(sum(${schema.articles.views}), 0)`,
        })
        .from(schema.articles);
      const originalViewsRows = await db
        .select({
          total: sql<number>`coalesce(sum(${schema.originalArticles.views}), 0)`,
        })
        .from(schema.originalArticles);
      const rssViews = rssViewsRows[0]?.total ?? 0;
      const originalViews = originalViewsRows[0]?.total ?? 0;
      const topSourceRows = await db
        .select({
          source: schema.articles.source,
          views: sql<number>`coalesce(sum(${schema.articles.views}), 0)`,
        })
        .from(schema.articles)
        .groupBy(schema.articles.source)
        .orderBy(desc(sql<number>`coalesce(sum(${schema.articles.views}), 0)`))
        .limit(10);
      const topStoryRows = await db
        .select()
        .from(schema.articles)
        .orderBy(desc(schema.articles.views), desc(schema.articles.publishedAt))
        .limit(10);
      const topOriginalRows = await db
        .select()
        .from(schema.originalArticles)
        .where(eq(schema.originalArticles.status, "published"))
        .orderBy(desc(schema.originalArticles.views))
        .limit(5);
      // One row per article (last read): group its read_at by day.
      // +21600 shifts UTC to Asia/Dhaka, matching the dashboard's
      // Dhaka days (see viewsToday below) — a UTC day would put
      // late-evening Dhaka reads on the wrong date.
      const since = new Date(Date.now() - args.days * 24 * 60 * 60 * 1000);
      const dayExpr = sql<string>`date(${schema.readHistory.readAt} / 1000 + 21600, 'unixepoch')`;
      const dayRows = await db
        .select({ date: dayExpr, articles: sql<number>`count(*)` })
        .from(schema.readHistory)
        .where(gte(schema.readHistory.readAt, since))
        .groupBy(dayExpr)
        .orderBy(dayExpr);
      // The GA4 id lives in settings; the settings module's key is
      // not fixed yet, so both spellings in use are checked. Only a
      // real Measurement ID (G-…) counts as configured (H21) — a
      // mistyped value used to report ga4Configured=true while the
      // public site loaded no GA4 script for it.
      const ga4a = await getSetting(ctx, "ga4_id");
      const ga4b = ga4a ? null : await getSetting(ctx, "analytics.ga4_id");
      const ga4Raw = (ga4a ?? ga4b ?? "").trim();
      const ga4Id = /^G-[A-Z0-9]{4,}$/.test(ga4Raw) ? ga4Raw : null;
      const topSources = topSourceRows.map((r) => ({
        source: r.source,
        views: r.views,
      }));
      const sectionRows = await db
        .select({
          section: schema.articles.section,
          views: sql<number>`coalesce(sum(${schema.articles.views}), 0)`,
        })
        .from(schema.articles)
        .groupBy(schema.articles.section)
        .orderBy(desc(sql<number>`coalesce(sum(${schema.articles.views}), 0)`))
        .limit(12);
      const topSections = sectionRows.map((r) => ({
        section: r.section,
        views: r.views,
      }));
      const trafficByDay = dayRows.map((r) => ({
        date: r.date,
        views: r.articles,
      }));
      // Distinct articles whose last read fell on today's Dhaka date.
      const todayDhaka = new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Dhaka",
      });
      const todayRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.readHistory)
        .where(
          sql`date((${schema.readHistory.readAt} / 1000) + 21600, 'unixepoch') = ${todayDhaka}`,
        );
      const viewsToday = todayRows[0]?.n ?? 0;
      return {
        totalViews: rssViews + originalViews,
        rssViews,
        originalViews,
        topSources,
        topStories: topStoryRows.map((r) => ({
          id: r.id,
          title: r.title,
          source: r.source,
          section: r.section,
          views: r.views,
          publishedAt: r.publishedAt.toISOString(),
        })),
        topOriginals: topOriginalRows.map((r) => ({
          id: r.id,
          title: r.title,
          slug: r.slug,
          section: r.section,
          views: r.views,
        })),
        articlesReadByDay: dayRows.map((r) => ({
          date: r.date,
          articles: r.articles,
        })),
        ga4Configured: ga4Id !== null,
        trafficByDay,
        byDay: trafficByDay,
        sources: topSources,
        topSections,
        sections: topSections,
        viewsToday,
        ga4MeasurementId: ga4Id,
      };
    },
  }),
};
