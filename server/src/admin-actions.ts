// Admin actions — merge point (Sector A lead).
//
// The four admin-actions modules each own one slice and export one
// Record<string, PortalActionDef>:
//   server/src/admin-actions-auth.ts    authAdminActions
//   server/src/admin-actions-news.ts    newsAdminActions
//   server/src/admin-actions-content.ts contentAdminActions
//   server/src/admin-actions-ops.ts     opsAdminActions
// This file merges every exported action record from those four
// modules into `adminActions`, which server/src/actions.ts merges into
// `Actions`. It defines NO admin action itself except one orphan:
// `adminDashboard` — the spec assigns it to no module, so a fallback
// lives here and is used ONLY when no module provides it.
//
// The merge is deliberately tolerant of the exact export name: any
// exported record of PortalActionDefs is collected, and an exported
// bare action definition is collected under its export name. Any
// action name claimed by two modules is recorded in
// `adminActionDuplicates` (last module wins) instead of silently
// dropping one — duplicates are a coordination bug to fix, not hide.
//
// Coordination notes for the module authors (decided by the lead):
// - requireAdmin returns the admin profile flat (id, email, role,
//   ...) AND nested (.user) plus .sessionId — use whichever form
//   your file already uses; both work.
// - Comment "delete" in adminModerateComment must hard-delete the
//   comment row (and its reactions): the public listComments action
//   does not filter by status, so a soft-deleted comment would still
//   show to readers. "hide" sets status "hidden" — the public list
//   is out of scope for this sector, so hide is recorded but may
//   still render publicly until the public list is updated.
// - Original articles in the public listArticles carry ids offset by
//   ORIGINAL_ID_OFFSET (see actions.ts) — the admin list returns the
//   real ids; do not apply the offset in admin actions.

import { z } from "zod";
import { desc, eq, sql } from "drizzle-orm";
import { type PortalActionDef } from "./portal-context.js";
import {
  defineAdminAction,
  getSetting,
  withToken,
} from "./admin-auth.js";
import * as schema from "./schema.js";
import * as authModule from "./admin-actions-auth.js";
import * as newsModule from "./admin-actions-news.js";
import * as contentModule from "./admin-actions-content.js";
import * as opsModule from "./admin-actions-ops.js";
import * as emailModule from "./admin-actions-email.js";

function isActionDef(value: unknown): value is PortalActionDef {
  if (typeof value !== "object" || value === null) return false;
  const def = value as {
    handler?: unknown;
    request?: unknown;
    response?: unknown;
    description?: unknown;
  };
  return (
    typeof def.handler === "function" &&
    def.request !== undefined &&
    def.response !== undefined &&
    typeof def.description === "string"
  );
}

/** Collects every action definition exported by one module: an
 *  exported record contributes its entries; an exported bare
 *  definition contributes itself under its export name. */
function collectModuleActions(
  moduleExports: Record<string, unknown>,
): { actions: Record<string, PortalActionDef>; names: string[] } {
  const actions: Record<string, PortalActionDef> = {};
  for (const [exportName, value] of Object.entries(moduleExports)) {
    if (isActionDef(value)) {
      actions[exportName] = value;
    } else if (typeof value === "object" && value !== null) {
      for (const [name, def] of Object.entries(
        value as Record<string, unknown>,
      )) {
        if (isActionDef(def)) actions[name] = def;
      }
    }
  }
  return { actions, names: Object.keys(actions) };
}

const MODULES: { name: string; exports: Record<string, unknown> }[] = [
  { name: "auth", exports: authModule as Record<string, unknown> },
  { name: "news", exports: newsModule as Record<string, unknown> },
  { name: "content", exports: contentModule as Record<string, unknown> },
  { name: "ops", exports: opsModule as Record<string, unknown> },
  { name: "email", exports: emailModule as Record<string, unknown> },
];

export const adminActionSources: Record<string, string> = {};
export const adminActionDuplicates: { action: string; modules: string[] }[] =
  [];

function buildAdminActions(): Record<string, PortalActionDef> {
  const merged: Record<string, PortalActionDef> = {};
  const seenBy: Record<string, string[]> = {};
  for (const mod of MODULES) {
    const { actions } = collectModuleActions(mod.exports);
    for (const [name, def] of Object.entries(actions)) {
      if (merged[name]) {
        const modules = seenBy[name] ?? [];
        modules.push(mod.name);
        seenBy[name] = modules;
      } else {
        seenBy[name] = [mod.name];
        adminActionSources[name] = mod.name;
      }
      merged[name] = def;
    }
  }
  for (const [action, modules] of Object.entries(seenBy)) {
    if (modules.length > 1) {
      adminActionDuplicates.push({ action, modules });
    }
  }
  return merged;
}

/* ------------------------- orphan: adminDashboard ------------------------ */

// The spec's dashboard section assigns adminDashboard to no module.
// This fallback runs only when no module provides it.

const dashboardResponse = z.object({
  counts: z.object({
    rssArticles: z.number(),
    originals: z.object({
      total: z.number(),
      published: z.number(),
      draft: z.number(),
      pending: z.number(),
      scheduled: z.number(),
      archived: z.number(),
      trashed: z.number(),
    }),
    subscribers: z.number(),
    comments: z.number(),
    contactsNew: z.number(),
    users: z.number(),
    mediaItems: z.number(),
  }),
  popular: z.array(
    z.object({
      id: z.number(),
      title: z.string(),
      source: z.string(),
      views: z.number(),
      publishedAt: z.string(),
    }),
  ),
  recentActivity: z.array(
    z.object({
      id: z.number(),
      userId: z.number().nullable(),
      action: z.string(),
      entity: z.string().nullable(),
      entityId: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  trafficByDay: z.array(
    z.object({ date: z.string(), reads: z.number() }),
  ),
  totalViews: z.number(),
  ga4Configured: z.boolean(),
});

const adminDashboardFallback = defineAdminAction({
  name: "adminDashboard",
  description:
    "Admin dashboard: counts, most-read stories by views, recent activity from the audit log, reads per day for the last 7 days (from read_history), and whether GA4 is configured. Internal counts only — no invented traffic.",
  request: withToken({}),
  response: dashboardResponse,
  handler: async (ctx) => {
    const db = ctx.db();
    const count = async (rows: { n: number }[]) => rows[0]?.n ?? 0;
    const rssArticles = await count(
      await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.articles),
    );
    const originalRows = await db
      .select({
        status: schema.originalArticles.status,
        n: sql<number>`count(*)`,
      })
      .from(schema.originalArticles)
      .groupBy(schema.originalArticles.status);
    const byStatus: Record<string, number> = {};
    for (const row of originalRows) byStatus[row.status] = row.n;
    const originals = {
      total: Object.values(byStatus).reduce((a, b) => a + b, 0),
      published: byStatus["published"] ?? 0,
      draft: byStatus["draft"] ?? 0,
      pending: byStatus["pending"] ?? 0,
      scheduled: byStatus["scheduled"] ?? 0,
      archived: byStatus["archived"] ?? 0,
      trashed: byStatus["trashed"] ?? 0,
    };
    const subscribers = await count(
      await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.newsletterSubscribers),
    );
    const comments = await count(
      await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.storyComments),
    );
    const contactsNew = await count(
      await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.contactMessages)
        .where(eq(schema.contactMessages.status, "new")),
    );
    const users = await count(
      await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.adminUsers),
    );
    const mediaItems = await count(
      await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.mediaItems),
    );
    const popularRows = await db
      .select()
      .from(schema.articles)
      .orderBy(desc(schema.articles.views))
      .limit(5);
    const recentRows = await db
      .select()
      .from(schema.adminAuditLogs)
      .orderBy(desc(schema.adminAuditLogs.createdAt))
      .limit(10);
    // Reads per day, last 7 days, Asia/Dhaka calendar days. The
    // read_history table holds one row per article (its LAST read),
    // so the daily count is the number of DISTINCT articles whose
    // last read fell on that day — not total views and not visits.
    // The Dashboard / Traffic pages label it "articles read" for
    // exactly that reason.
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const readRows = await db
      .select({ readAt: schema.readHistory.readAt })
      .from(schema.readHistory)
      .where(sql`${schema.readHistory.readAt} >= ${weekAgo.getTime()}`);
    const perDay = new Map<string, number>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const key = d.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
      perDay.set(key, 0);
    }
    for (const row of readRows) {
      const key = row.readAt.toLocaleDateString("en-CA", {
        timeZone: "Asia/Dhaka",
      });
      if (perDay.has(key)) perDay.set(key, (perDay.get(key) ?? 0) + 1);
    }
    const rssViews = await db
      .select({ total: sql<number>`coalesce(sum(${schema.articles.views}), 0)` })
      .from(schema.articles);
    const originalViews = await db
      .select({
        total: sql<number>`coalesce(sum(${schema.originalArticles.views}), 0)`,
      })
      .from(schema.originalArticles);
    // H21: only a real Measurement ID (G-…) counts as configured —
    // a mistyped value must not report ga4Configured=true while the
    // public site loads no GA4 script for it.
    const ga4a = await getSetting(ctx, "ga4_id");
    const ga4b = ga4a ? null : await getSetting(ctx, "analytics.ga4_id");
    const ga4Id = (ga4a ?? ga4b ?? "").trim();
    const ga4Configured = /^G-[A-Z0-9]{4,}$/.test(ga4Id);
    return {
      counts: {
        rssArticles,
        originals,
        subscribers,
        comments,
        contactsNew,
        users,
        mediaItems,
      },
      popular: popularRows.map((row) => ({
        id: row.id,
        title: row.title,
        source: row.source,
        views: row.views,
        publishedAt: row.publishedAt.toISOString(),
      })),
      recentActivity: recentRows.map((row) => ({
        id: row.id,
        userId: row.userId,
        action: row.action,
        entity: row.entity,
        entityId: row.entityId,
        createdAt: row.createdAt.toISOString(),
      })),
      trafficByDay: [...perDay.entries()].map(([date, reads]) => ({
        date,
        reads,
      })),
      totalViews:
        (rssViews[0]?.total ?? 0) + (originalViews[0]?.total ?? 0),
      ga4Configured,
    };
  },
});

/* --------------------------------- merge ---------------------------------- */

export const adminActions: Record<string, PortalActionDef> =
  buildAdminActions();

if (!adminActions["adminDashboard"]) {
  adminActions["adminDashboard"] = adminDashboardFallback;
  adminActionSources["adminDashboard"] = "lead-fallback";
}
