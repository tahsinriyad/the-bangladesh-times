// Operations actions for The Bangladesh Times admin panel (worker A5).
//
// Exports `opsAdminActions`: the admin definitions for users, activity /
// audit logs, comments, contacts, newsletter, ads, push, settings,
// system health, backup / restore, maintenance mode, and the public
// getSiteSettings. The coordinator merges this record into `Actions`
// in server/src/actions.ts.
//
// Conventions (same as server/src/actions.ts):
// - zod request/response schemas via definePortalAction.
// - every admin action takes `{ token }` first, except the public
//   getSiteSettings, which takes no token and returns only the site
//   name + maintenance mode.
// - every mutating action writes one row to `admin_audit_logs`.
// - nothing is ever faked: an unconfigured Resend / VAPID setup is
//   reported as not_configured, never as a successful send; house ads
//   saved in the panel render live on the public site in their slot
//   (listActiveAds), and their impression/click counters are updated
//   by real renders and clicks there.
//
// NOTE — admin-auth.ts contract: `requireAdmin` returns
// `{ user: AdminUserPublic, sessionId }` (see server/src/admin-auth.ts),
// and `auditLog(ctx, userId, action, entity?, entityId?, details?, ip?)`
// writes one row to admin_audit_logs. Password hashing and the public
// user shape come from the same module (hashPassword / publicAdminUser),
// so this file never re-implements them. Settings go through
// getAllSettings / setSetting, and maintenance mode is "1" (on) / "0"
// (off), matching admin-auth.ts.
//
// This file deliberately uses definePortalAction + a curated writeAudit
// call per mutation instead of admin-auth.ts's defineAdminAction
// wrapper: the wrapper audits the full args object, which for actions
// like adminUpdateUser would write the plaintext password into the
// audit log. The curated details here carry field names / ids only.

import { z } from "zod";
import { and, asc, desc, eq, gte, inArray, like, or, sql } from "drizzle-orm";
import {
  definePortalAction,
  type PortalActionDef,
  type PortalCtx,
} from "./portal-context.js";
import { auditLog, countActiveSuperAdmins, generateRecoveryCodes, generateTotpSecret, getAllSettings, getSiteMode, hashPassword, parseSiteMode, publicAdminUser, requireAdmin, requireNotFrozen, revokeAdminSessions, setSetting, setSiteMode, totpUri, type SiteMode } from "./admin-auth.js";
import { sanitizeAdHtml, isSafeAdUrl } from "./ad-sanitize.js";
import { storyUrlFor } from "./story-url.js";
import { parseHomepageSections } from "./admin-actions-content.js";
import { sendWebPush, type PushSubscription } from "./webpush.js";
import * as schema from "./schema.js";

/* --------------------------------- helpers -------------------------------- */

const SITE_ORIGIN = "https://thebangladeshtimes.asf.run";
const NEWSLETTER_LOGO_URL =
  "https://thebangladeshtimes.asf.run/newsletter-logo.png";
const PORTAL_STORY_URL = (title: string, id: number) =>
  storyUrlFor(null, title, id);

const tokenField = {
  token: z.string().min(1, "Admin session token is required."),
};

const pageFields = {
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(25),
};

const roleEnum = z.enum([
  "super_admin",
  "admin",
  "editor",
  "reporter",
  "moderator",
]);

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}

function parsePermissions(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}

function parseTopics(raw: string | null): string[] {
  return parsePermissions(raw);
}

function envPresent(name: string): boolean {
  if (typeof process === "undefined") return false;
  const value = process.env?.[name];
  return typeof value === "string" && value.length > 0;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// GA4 Measurement IDs look like G-XXXXXXXXXX. Anything else saved in
// settings is not a usable ID: ga4Configured must stay false for it
// and the public site must not load a GA4 script for it (H21).
const GA4_ID_RE = /^G-[A-Z0-9]{4,}$/;
function isValidGa4Id(value: string | null | undefined): boolean {
  return typeof value === "string" && GA4_ID_RE.test(value.trim());
}
function validGa4IdFromSettings(
  settings: Record<string, string>,
): string | null {
  const raw =
    settings["ga4_id"]?.trim() || settings["analytics.ga4_id"]?.trim() || "";
  return isValidGa4Id(raw) ? raw : null;
}

// The Morning Briefing schedule (H14). The send itself is driven by
// the Vercel cron below (vercel.json) plus the Muse managed cron;
// there is no per-send time picker that can move it. The one admin
// setting that the scheduled send honours is briefing_enabled
// ("1" = send, "0" = skip the scheduled send; a manual Send Now in
// the panel still works). The time is reported as the real cron time,
// never as an editable value that would silently do nothing.
const BRIEFING_CRON_SCHEDULE_UTC = "0 1 * * *";
const BRIEFING_CRON_PATH = "/api/cron/morning-briefing";
const BRIEFING_TIME_DHAKA = "07:00";
const BRIEFING_TIMEZONE = "Asia/Dhaka";
// The briefing's topic choices: the site's real sections, minus
// "front". Must match BRIEFING_TOPICS in server/src/actions.ts and
// the TOPICS lists in the Newsletter / Subscribers admin pages.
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
function briefingEnabled(settings: Record<string, string>): boolean {
  return settings["briefing_enabled"] !== "0";
}
// Next 07:00 Asia/Dhaka, as an ISO timestamp.
function nextBriefingAt(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BRIEFING_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) =>
    Number(parts.find((p) => p.type === t)?.value ?? 0);
  // Dhaka wall-clock now, as UTC ms (Dhaka is UTC+6 year-round).
  const dhakaNowMs =
    Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  const today0700 = Date.UTC(get("year"), get("month") - 1, get("day"), 7, 0);
  const targetDhakaMs =
    dhakaNowMs < today0700 ? today0700 : today0700 + 24 * 60 * 60 * 1000;
  return new Date(targetDhakaMs - 6 * 60 * 60 * 1000).toISOString();
}

// Secret-looking keys must never appear in a backup export or be
// accepted by a restore (H22). The backup already excludes password
// hashes / TOTP / recovery codes by construction; this is the
// defence-in-depth scan for anything else (VAPID keys, API keys,
// tokens, push subscription keys).
const SECRET_KEY_RE =
  /password|totp|recovery|token_hash|p256dh|vapid|api[_-]?key|secret|private[_-]?key|session[_-]?token/i;
function isSecretSettingKey(key: string): boolean {
  return SECRET_KEY_RE.test(key);
}

/** Original articles in the public listArticles carry ids offset by
 *  this (see server/src/actions.ts); the admin list returns real ids,
 *  but a comment's articleId may still be an offset original id. */
const ORIGINAL_ID_OFFSET = 1_000_000_000;

/** The Settings page's structured shape (camelCase + nested
 *  socialLinks + boolean maintenanceMode). The stored keys are flat
 *  (site_name, social_facebook, ...); these two helpers translate. */
const siteSettingsInput = z.object({
  siteName: z.string().max(200).optional(),
  logoUrl: z.string().max(2000).optional(),
  faviconUrl: z.string().max(2000).optional(),
  socialLinks: z
    .object({
      facebook: z.string().max(2000).optional(),
      x: z.string().max(2000).optional(),
      youtube: z.string().max(2000).optional(),
      instagram: z.string().max(2000).optional(),
    })
    .optional(),
  contactEmail: z.string().max(254).optional(),
  contactPhone: z.string().max(100).optional(),
  contactAddress: z.string().max(1000).optional(),
  ga4Id: z.string().max(100).optional(),
  maintenanceMode: z.boolean().optional(),
  // Nullable: adminGetSettings returns null when no message is set,
  // so a get → save round-trip sends null — flattenSettings coerces
  // that to "" instead of writing null into a NOT NULL column.
  maintenanceMessage: z.string().max(500).nullable().optional(),
  siteMode: z.enum(["normal", "maintenance", "under_attack", "freeze"]).optional(),
});

const siteSettingsResponse = z.object({
  siteName: z.string(),
  logoUrl: z.string(),
  faviconUrl: z.string(),
  socialLinks: z.object({
    facebook: z.string().optional(),
    x: z.string().optional(),
    youtube: z.string().optional(),
    instagram: z.string().optional(),
  }),
  contactEmail: z.string(),
  contactPhone: z.string(),
  contactAddress: z.string(),
  ga4Id: z.string(),
  maintenanceMode: z.boolean(),
  maintenanceMessage: z.string().nullable(),
  siteMode: z.enum(["normal", "maintenance", "under_attack", "freeze"]),
  // Site-wide SEO defaults (adminSaveSiteSeo in the content module);
  // empty means the built-in front-page title/description apply.
  seoTitle: z.string(),
  seoDescription: z.string(),
  seoOgImage: z.string(),
  // The same values under their stored flat keys, for readers that
  // use the key names (e.g. Maintenance readMaintenanceMode).
  site_name: z.string(),
  logo_url: z.string(),
  favicon_url: z.string(),
  social_facebook: z.string(),
  social_twitter: z.string(),
  social_youtube: z.string(),
  social_instagram: z.string(),
  contact_email: z.string(),
  contact_phone: z.string(),
  contact_address: z.string(),
  ga4_id: z.string(),
  maintenance_mode: z.string(),
  maintenance_message: z.string(),
  site_mode: z.string(),
  seo_default_title: z.string(),
  seo_default_description: z.string(),
  seo_og_image: z.string(),
});

type SiteSettingsOut = z.infer<typeof siteSettingsResponse>;

function structuredSettings(flat: Record<string, string>): SiteSettingsOut {
  const pick = (key: string): string => flat[key] ?? "";
  const socialLinks: Record<string, string> = {};
  if (flat["social_facebook"]) socialLinks["facebook"] = flat["social_facebook"];
  if (flat["social_twitter"]) socialLinks["x"] = flat["social_twitter"];
  if (flat["social_youtube"]) socialLinks["youtube"] = flat["social_youtube"];
  if (flat["social_instagram"]) socialLinks["instagram"] = flat["social_instagram"];
  // Single source of truth: site_mode. maintenanceMode is derived
  // from it (true exactly when the mode is "maintenance") and the
  // flat keys echo the same pair — reading the legacy
  // maintenance_mode flag directly let the two disagree whenever a
  // write left the pair out of sync (a stale Settings save could
  // show maintenance ON while the mode was Under Attack, or turn
  // maintenance OFF by saving a stale "normal" mode over it).
  const mode = parseSiteMode(
    flat["site_mode"] ??
      (flat["maintenance_mode"] === "1" ? "maintenance" : null),
  );
  return {
    siteName: pick("site_name"),
    logoUrl: pick("logo_url"),
    faviconUrl: pick("favicon_url"),
    socialLinks,
    contactEmail: pick("contact_email"),
    contactPhone: pick("contact_phone"),
    contactAddress: pick("contact_address"),
    ga4Id: pick("ga4_id"),
    maintenanceMode: mode === "maintenance",
    maintenanceMessage: flat["maintenance_message"] ?? null,
    siteMode: mode,
    seoTitle: pick("seo_default_title"),
    seoDescription: pick("seo_default_description"),
    seoOgImage: pick("seo_og_image"),
    site_name: pick("site_name"),
    logo_url: pick("logo_url"),
    favicon_url: pick("favicon_url"),
    social_facebook: pick("social_facebook"),
    social_twitter: pick("social_twitter"),
    social_youtube: pick("social_youtube"),
    social_instagram: pick("social_instagram"),
    contact_email: pick("contact_email"),
    contact_phone: pick("contact_phone"),
    contact_address: pick("contact_address"),
    ga4_id: pick("ga4_id"),
    maintenance_mode: mode === "maintenance" ? "1" : "0",
    maintenance_message: pick("maintenance_message"),
    site_mode: mode,
    seo_default_title: pick("seo_default_title"),
    seo_default_description: pick("seo_default_description"),
    seo_og_image: pick("seo_og_image"),
  };
}

/** Translates a structured settings object to flat stored keys.
 *  site_mode is the single source of truth: an explicit siteMode
 *  always wins and sets maintenance_mode from itself, and a lone
 *  maintenanceMode boolean maps onto a mode too — so no save can
 *  leave the pair disagreeing, whatever the caller sent. */
function flattenSettings(
  input: z.infer<typeof siteSettingsInput>,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (input.siteName !== undefined) out["site_name"] = input.siteName;
  if (input.logoUrl !== undefined) out["logo_url"] = input.logoUrl;
  if (input.faviconUrl !== undefined) out["favicon_url"] = input.faviconUrl;
  if (input.socialLinks !== undefined) {
    if (input.socialLinks.facebook !== undefined) {
      out["social_facebook"] = input.socialLinks.facebook;
    }
    if (input.socialLinks.x !== undefined) {
      out["social_twitter"] = input.socialLinks.x;
    }
    if (input.socialLinks.youtube !== undefined) {
      out["social_youtube"] = input.socialLinks.youtube;
    }
    if (input.socialLinks.instagram !== undefined) {
      out["social_instagram"] = input.socialLinks.instagram;
    }
  }
  if (input.contactEmail !== undefined) out["contact_email"] = input.contactEmail;
  if (input.contactPhone !== undefined) out["contact_phone"] = input.contactPhone;
  if (input.contactAddress !== undefined) {
    out["contact_address"] = input.contactAddress;
  }
  if (input.ga4Id !== undefined) out["ga4_id"] = input.ga4Id;
  if (input.siteMode !== undefined) {
    out["site_mode"] = input.siteMode;
    out["maintenance_mode"] = input.siteMode === "maintenance" ? "1" : "0";
  } else if (input.maintenanceMode !== undefined) {
    out["site_mode"] = input.maintenanceMode ? "maintenance" : "normal";
    out["maintenance_mode"] = input.maintenanceMode ? "1" : "0";
  }
  if (input.maintenanceMessage !== undefined) {
    // Null means "no message" (that is what the read side returns);
    // writing null would fail the NOT NULL value column, so store "".
    out["maintenance_message"] = input.maintenanceMessage ?? "";
  }
  return out;
}

/** Every slot the public site actually renders (HouseAd in
 *  client/src/App.tsx, plus the two admin pages' dropdowns).
 *  Anything else is a typo that would silently never show. */
const AD_SLOTS = new Set([
  "homepage-top",
  "homepage-middle",
  "between-sections",
  "story-top",
  "story-middle",
  "article-top",
  "article-bottom",
  "sidebar",
  "footer",
]);

/** Parses a "YYYY-MM-DD" (or ISO) date the Ads page sends into a
 *  Date for the timestamp_ms columns; null/empty stays null. An
 *  unparseable value throws instead of silently becoming "always
 *  live" — a mistyped schedule must be fixed, not ignored. */
function parseAdDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`"${value}" is not a valid date — use YYYY-MM-DD.`);
  }
  return d;
}

/** One ad row in both namings: the Ads page reads placement/enabled/
 *  imageUrl/targetUrl/startsAt/endsAt; AdPlacements reads slot/active/
 *  code. */
function toAdOut(r: typeof schema.ads.$inferSelect) {
  return {
    id: r.id,
    name: r.name,
    slot: r.slot,
    placement: r.slot,
    code: r.code,
    imageUrl: r.imageUrl,
    targetUrl: r.targetUrl,
    startsAt: iso(r.startsAt),
    endsAt: iso(r.endsAt),
    active: r.active === 1,
    enabled: r.active === 1,
    impressions: r.impressions,
    clicks: r.clicks,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

/** One audit row per mutating admin action. `details` never carries
 *  secrets — callers pass changed field names / ids only. */
async function writeAudit(
  ctx: PortalCtx,
  actorId: number,
  action: string,
  entity?: string | null,
  entityId?: string | number | null,
  details?: Record<string, unknown> | null,
): Promise<void> {
  await auditLog(
    ctx,
    actorId,
    action,
    entity ?? null,
    entityId == null ? null : String(entityId),
    details ?? null,
  );
}

const adminUserShape = z.object({
  id: z.number(),
  email: z.string(),
  username: z.string(),
  name: z.string(),
  role: roleEnum,
  permissions: z.array(z.string()),
  totpEnabled: z.boolean(),
  suspended: z.boolean(),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
});

type AdminUserRow = typeof schema.adminUsers.$inferSelect;

function toAdminUser(row: AdminUserRow): z.infer<typeof adminUserShape> {
  const pub = publicAdminUser(row);
  return {
    id: pub.id,
    email: pub.email,
    username: pub.username,
    name: pub.name,
    role: pub.role,
    permissions: pub.permissions ?? [],
    totpEnabled: pub.totpEnabled,
    suspended: pub.suspended,
    lastLoginAt: pub.lastLoginAt,
    createdAt: pub.createdAt,
  };
}

/* --------------------------- users: privilege rules ------------------------ */

// SECURITY batch (C1/C2/C3): who may touch roles, permissions and
// passwords. The rules live in one place so every user action below
// enforces the same policy:
//
//   - Only a Super Admin may grant, change or remove a role or a
//     permissions override — for anyone, including themselves. A
//     non-Super Admin who could set permissions could grant
//     themselves "*" and become Super Admin in effect.
//   - Nobody may change their own role or permissions, ever.
//   - A password may be set through the panel only by a Super Admin,
//     only for a NON-Super Admin account, and never for the actor
//     themselves (self-service is adminChangePassword, which checks
//     the current password). A Super Admin's password is never reset
//     by another admin — not even by a fellow Super Admin.
//   - A Super Admin account may never be suspended or demoted by a
//     lower role, and the last active Super Admin may never be
//     suspended or demoted at all.

/** Permission keys a stored override may contain. "*" is a real
 *  value (everything); anything else is rejected so a typo or a
 *  forged key can never smuggle in a permission that does not exist. */
const KNOWN_PERMISSION_KEYS = new Set([
  "*",
  "news.*",
  "users.*",
  "comments.*",
  "newsletter.*",
  "ads.*",
  "media.*",
  "settings.*",
  "seo.*",
  "backup.*",
]);

/** Roles a non-Super Admin may create users in: none of these carry
 *  users.* in their defaults, so a new account can never administer
 *  other accounts unless a Super Admin grants it. */
const NON_SUPER_CREATABLE_ROLES = ["editor", "reporter", "moderator"] as const;

function assertValidPermissions(permissions: string[]): void {
  for (const key of permissions) {
    if (!KNOWN_PERMISSION_KEYS.has(key)) {
      throw new Error(`Unknown permission key: ${key}`);
    }
  }
}

/** Throws unless the actor is a Super Admin. */
function requireSuperAdmin(actor: { role: string }): void {
  if (actor.role !== "super_admin") {
    throw new Error("Only a Super Admin can do that.");
  }
}

/** Throws when demoting/suspending `target` would leave zero active
 *  Super Admins. */
async function assertNotLastSuperAdmin(
  ctx: PortalCtx,
  target: AdminUserRow,
  action: "demote" | "suspend",
): Promise<void> {
  if (target.role !== "super_admin") return;
  const remaining = await countActiveSuperAdmins(ctx);
  // countActiveSuperAdmins counts the target too (they are still
  // active at this point), so 1 means they are the last one.
  if (remaining <= 1) {
    throw new Error(
      `Cannot ${action} the last Super Admin — at least one Super Admin must always remain.`,
    );
  }
}

/* --------------------------- comments & contacts -------------------------- */



export const opsAdminActions = {
  adminListUsers: definePortalAction({
    description:
      "Lists admin accounts (never password hashes, TOTP secrets or recovery codes), optionally filtered by search text, role or suspended state.",
    request: z.object({
      ...tokenField,
      ...pageFields,
      search: z.string().trim().max(200).optional(),
      role: roleEnum.optional(),
      suspended: z.boolean().optional(),
    }),
    response: z.object({
      users: z.array(adminUserShape),
      total: z.number(),
      page: z.number(),
      pageSize: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "users.*");
      const db = ctx.db();
      const conditions = [];
      if (args.search) {
        const q = `%${args.search}%`;
        conditions.push(
          or(
            like(schema.adminUsers.email, q),
            like(schema.adminUsers.username, q),
            like(schema.adminUsers.name, q),
          ),
        );
      }
      if (args.role) conditions.push(eq(schema.adminUsers.role, args.role));
      if (args.suspended !== undefined) {
        conditions.push(
          eq(schema.adminUsers.suspended, args.suspended ? 1 : 0),
        );
      }
      const where = conditions.length > 0 ? and(...conditions) : undefined;
      const totalRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.adminUsers)
        .where(where);
      const total = totalRows[0]?.n ?? 0;
      const rows = await db
        .select()
        .from(schema.adminUsers)
        .where(where)
        .orderBy(asc(schema.adminUsers.createdAt))
        .limit(args.pageSize)
        .offset((args.page - 1) * args.pageSize);
      return {
        users: rows.map(toAdminUser),
        total,
        page: args.page,
        pageSize: args.pageSize,
      };
    },
  }),

  adminCreateUser: definePortalAction({
    description:
      "Creates an admin account with a scrypt-hashed password. Only a Super Admin can create another Super Admin or set a permissions override; a non-Super Admin may only create Editor / Reporter / Moderator accounts with role defaults. Every new account gets a TOTP secret and 8 recovery codes, returned once here so the creator can hand them to the new owner over a trusted channel — the first login verifies a TOTP code against that secret, which enrols it (a password alone never logs in).",
    request: z.object({
      ...tokenField,
      email: z.string().trim().max(254).email("Please enter a valid email address."),
      username: z.string().trim().min(3).max(64),
      name: z.string().trim().min(1).max(200),
      password: z.string().min(8, "Password must be at least 8 characters.").max(200),
      role: roleEnum,
      permissions: z.array(z.string()).default([]),
    }),
    response: z.object({
      user: adminUserShape,
      /** TOTP secret + otpauth URL + recovery codes, shown once: the
       *  creator must pass them to the new owner securely. */
      totpSecret: z.string().nullable(),
      otpauthUrl: z.string().nullable(),
      recoveryCodes: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "users.*");
      // C1: roles and permission overrides are Super Admin only.
      // A non-Super Admin may only mint the three roles whose
      // defaults carry no users.* — never an Admin, never a Super
      // Admin, never a custom override.
      if (actor.role !== "super_admin") {
        if (
          !(NON_SUPER_CREATABLE_ROLES as readonly string[]).includes(
            args.role,
          )
        ) {
          throw new Error("Only a Super Admin can create an Admin or Super Admin account.");
        }
        if (args.permissions.length > 0) {
          throw new Error("Only a Super Admin can set custom permissions.");
        }
      }
      assertValidPermissions(args.permissions);
      const db = ctx.db();
      const existing = await db
        .select({ id: schema.adminUsers.id })
        .from(schema.adminUsers)
        .where(
          or(
            eq(schema.adminUsers.email, args.email),
            eq(schema.adminUsers.username, args.username),
          ),
        )
        .limit(1);
      if (existing[0]) {
        throw new Error(
          "An admin account with that email or username already exists.",
        );
      }
      const totpSecret = generateTotpSecret();
      const { codes: recoveryCodes, hashed } = generateRecoveryCodes();
      const inserted = await db
        .insert(schema.adminUsers)
        .values({
          email: args.email,
          username: args.username,
          name: args.name,
          passwordHash: hashPassword(args.password),
          role: args.role,
          permissions:
            args.permissions.length > 0
              ? JSON.stringify(args.permissions)
              : null,
          totpSecret,
          totpEnabled: 0,
          recoveryCodes: JSON.stringify(hashed),
        })
        .returning();
      const row = inserted[0];
      if (!row) throw new Error("The admin account could not be created.");
      await writeAudit(ctx, actor.id, "admin_create_user", "admin_user", row.id, {
        email: row.email,
        role: row.role,
      });
      return {
        user: toAdminUser(row),
        totpSecret,
        otpauthUrl: totpUri(totpSecret, row.email),
        recoveryCodes,
      };
    },
  }),

  adminUpdateUser: definePortalAction({
    description:
      "Updates an admin account's name, role, permission overrides, password or suspended state. SECURITY (C1/C2/C3): only a Super Admin may change anyone's role or permissions, and nobody may change their own role or permissions; a password may be set here only by a Super Admin, only for a non-Super Admin account, never for the actor themselves (self-service is adminChangePassword, which checks the current password); a Super Admin account may never be suspended or demoted by a lower role, and the last Super Admin may never be suspended or demoted at all. A password change or a suspension revokes the target's sessions at once.",
    request: z.object({
      ...tokenField,
      userId: z.number().int().positive().optional(),
      // The Users page sends `id`.
      id: z.number().int().positive().optional(),
      name: z.string().trim().min(1).max(200).optional(),
      role: roleEnum.optional(),
      permissions: z.array(z.string()).optional(),
      password: z
        .string()
        .min(8, "Password must be at least 8 characters.")
        .max(200)
        .optional(),
      suspended: z.boolean().optional(),
    }),
    response: z.object({ user: adminUserShape, ok: z.boolean() }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "users.*");
      const userId = args.userId ?? args.id;
      if (userId === undefined) {
        throw new Error("userId (or id) is required.");
      }
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.adminUsers)
        .where(eq(schema.adminUsers.id, userId))
        .limit(1);
      const row = rows[0];
      if (!row) throw new Error("That admin account does not exist.");
      const isSelf = userId === actor.id;
      const isTargetSuperAdmin = row.role === "super_admin";
      // C1 — roles and permissions are Super Admin only, and nobody
      // touches their own. A non-Super Admin asking for any role or
      // permissions change is refused outright, whatever the target.
      if (args.role !== undefined || args.permissions !== undefined) {
        requireSuperAdmin(actor);
        if (isSelf) {
          throw new Error("You cannot change your own role or permissions.");
        }
        if (args.permissions !== undefined) {
          assertValidPermissions(args.permissions);
        }
        // C3 — demoting a Super Admin needs another Super Admin left.
        if (
          isTargetSuperAdmin &&
          args.role !== undefined &&
          args.role !== "super_admin"
        ) {
          await assertNotLastSuperAdmin(ctx, row, "demote");
        }
      }
      // C2 — no admin resets another admin's password through this
      // action except a Super Admin resetting a NON-Super Admin's,
      // and never their own (that path checks the current password).
      if (args.password !== undefined) {
        requireSuperAdmin(actor);
        if (isSelf) {
          throw new Error(
            "Use Change Password for your own password — it checks your current password.",
          );
        }
        if (isTargetSuperAdmin) {
          throw new Error(
            "A Super Admin's password cannot be reset by another admin. They can change it themselves or use Forgot password.",
          );
        }
      }
      // C3 — suspension: never yourself, never a Super Admin by a
      // lower role, never the last Super Admin.
      if (args.suspended !== undefined) {
        if (isSelf && args.suspended === true) {
          throw new Error("You cannot suspend your own account.");
        }
        if (isTargetSuperAdmin && actor.role !== "super_admin") {
          throw new Error("Only a Super Admin can suspend another Super Admin.");
        }
        if (args.suspended === true) {
          await assertNotLastSuperAdmin(ctx, row, "suspend");
        }
      }
      const set: Partial<typeof schema.adminUsers.$inferInsert> = {
        updatedAt: new Date(),
      };
      const changed: string[] = [];
      if (args.name !== undefined) {
        set.name = args.name;
        changed.push("name");
      }
      if (args.role !== undefined) {
        set.role = args.role;
        changed.push("role");
      }
      if (args.permissions !== undefined) {
        set.permissions =
          args.permissions.length > 0
            ? JSON.stringify(args.permissions)
            : null;
        changed.push("permissions");
      }
      if (args.password !== undefined) {
        set.passwordHash = hashPassword(args.password);
        changed.push("password");
      }
      if (args.suspended !== undefined) {
        set.suspended = args.suspended ? 1 : 0;
        changed.push("suspended");
      }
      if (changed.length === 0) return { user: toAdminUser(row), ok: true };
      await db
        .update(schema.adminUsers)
        .set(set)
        .where(eq(schema.adminUsers.id, userId));
      // H1/H2: a password change or a suspension logs the target out
      // everywhere at once — a stolen or ex-employee session must not
      // survive the change that was meant to stop it.
      if (args.password !== undefined || args.suspended === true) {
        await revokeAdminSessions(ctx, userId);
      }
      await writeAudit(ctx, actor.id, "admin_update_user", "admin_user", userId, {
        fields: changed,
      });
      const updated = await db
        .select()
        .from(schema.adminUsers)
        .where(eq(schema.adminUsers.id, userId))
        .limit(1);
      const fresh = updated[0];
      if (!fresh) throw new Error("That admin account does not exist.");
      return { user: toAdminUser(fresh), ok: true };
    },
  }),

  adminSuspendUser: definePortalAction({
    description:
      "Suspends or reinstates an admin account. Suspended users are rejected by requireAdmin, and suspending revokes all of their active sessions at once so a suspended account is logged out immediately (H2). An admin cannot suspend their own account, only a Super Admin can suspend another Super Admin, and the last Super Admin can never be suspended (C3).",
    request: z.object({
      ...tokenField,
      userId: z.number().int().positive().optional(),
      // The Users page sends `id`.
      id: z.number().int().positive().optional(),
      suspended: z.boolean(),
    }),
    response: z.object({ id: z.number(), suspended: z.boolean(), ok: z.boolean() }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "users.*");
      const userId = args.userId ?? args.id;
      if (userId === undefined) {
        throw new Error("userId (or id) is required.");
      }
      if (userId === actor.id) {
        throw new Error("You cannot suspend your own account.");
      }
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.adminUsers)
        .where(eq(schema.adminUsers.id, userId))
        .limit(1);
      const row = rows[0];
      if (!row) throw new Error("That admin account does not exist.");
      if (row.role === "super_admin" && actor.role !== "super_admin") {
        throw new Error("Only a Super Admin can suspend another Super Admin.");
      }
      if (args.suspended === true) {
        await assertNotLastSuperAdmin(ctx, row, "suspend");
      }
      await db
        .update(schema.adminUsers)
        .set({ suspended: args.suspended ? 1 : 0, updatedAt: new Date() })
        .where(eq(schema.adminUsers.id, userId));
      if (args.suspended === true) {
        // H2: the suspended account's live sessions die now, not on
        // their next request.
        await revokeAdminSessions(ctx, userId);
      }
      await writeAudit(
        ctx,
        actor.id,
        args.suspended ? "admin_suspend_user" : "admin_reinstate_user",
        "admin_user",
        userId,
        { email: row.email },
      );
      return { id: userId, suspended: args.suspended, ok: true };
    },
  }),

  adminActivityLogs: definePortalAction({
    description:
      "Lists admin login activity (every login attempt, successful or not) from admin_login_history, newest first.",
    request: z.object({
      ...tokenField,
      ...pageFields,
      userId: z.number().int().positive().optional(),
      success: z.boolean().optional(),
    }),
    response: z.object({
      entries: z.array(
        z.object({
          id: z.number(),
          userId: z.number().nullable(),
          userName: z.string().nullable(),
          email: z.string(),
          success: z.boolean(),
          reason: z.string().nullable(),
          ip: z.string().nullable(),
          userAgent: z.string().nullable(),
          createdAt: z.string(),
        }),
      ),
      logs: z.array(
        z.object({
          id: z.number(),
          userId: z.number().nullable(),
          userName: z.string().nullable(),
          email: z.string(),
          success: z.boolean(),
          reason: z.string().nullable(),
          ip: z.string().nullable(),
          userAgent: z.string().nullable(),
          createdAt: z.string(),
        }),
      ),
      total: z.number(),
      page: z.number(),
      pageSize: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "users.*");
      const db = ctx.db();
      const conditions = [];
      if (args.userId !== undefined) {
        conditions.push(eq(schema.adminLoginHistory.userId, args.userId));
      }
      if (args.success !== undefined) {
        conditions.push(eq(schema.adminLoginHistory.success, args.success ? 1 : 0));
      }
      const where = conditions.length > 0 ? and(...conditions) : undefined;
      const totalRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.adminLoginHistory)
        .where(where);
      const total = totalRows[0]?.n ?? 0;
      const rows = await db
        .select({
          id: schema.adminLoginHistory.id,
          userId: schema.adminLoginHistory.userId,
          userName: schema.adminUsers.name,
          email: schema.adminLoginHistory.email,
          success: schema.adminLoginHistory.success,
          reason: schema.adminLoginHistory.reason,
          ip: schema.adminLoginHistory.ip,
          userAgent: schema.adminLoginHistory.userAgent,
          createdAt: schema.adminLoginHistory.createdAt,
        })
        .from(schema.adminLoginHistory)
        .leftJoin(
          schema.adminUsers,
          eq(schema.adminLoginHistory.userId, schema.adminUsers.id),
        )
        .where(where)
        .orderBy(desc(schema.adminLoginHistory.createdAt))
        .limit(args.pageSize)
        .offset((args.page - 1) * args.pageSize);
      const entries = rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        userName: r.userName,
        email: r.email,
        success: r.success === 1,
        reason: r.reason,
        ip: r.ip,
        userAgent: r.userAgent,
        createdAt: r.createdAt.toISOString(),
      }));
      // The Activity Logs page reads `logs`.
      return { entries, logs: entries, total, page: args.page, pageSize: args.pageSize };
    },
  }),

  adminAuditLogs: definePortalAction({
    description:
      "Lists the admin audit trail (one row per mutating admin action), newest first, optionally filtered by user, action or search text.",
    request: z.object({
      ...tokenField,
      ...pageFields,
      userId: z.number().int().positive().optional(),
      action: z.string().trim().max(120).optional(),
      search: z.string().trim().max(200).optional(),
    }),
    response: z.object({
      entries: z.array(
        z.object({
          id: z.number(),
          userId: z.number().nullable(),
          action: z.string(),
          entity: z.string().nullable(),
          entityId: z.string().nullable(),
          details: z.string().nullable(),
          ip: z.string().nullable(),
          createdAt: z.string(),
        }),
      ),
      logs: z.array(
        z.object({
          id: z.number(),
          userId: z.number().nullable(),
          action: z.string(),
          entity: z.string().nullable(),
          entityId: z.string().nullable(),
          details: z.string().nullable(),
          ip: z.string().nullable(),
          createdAt: z.string(),
        }),
      ),
      total: z.number(),
      page: z.number(),
      pageSize: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "users.*");
      const db = ctx.db();
      const conditions = [];
      if (args.userId !== undefined) {
        conditions.push(eq(schema.adminAuditLogs.userId, args.userId));
      }
      if (args.action) {
        conditions.push(eq(schema.adminAuditLogs.action, args.action));
      }
      if (args.search) {
        const q = `%${args.search}%`;
        conditions.push(
          or(
            like(schema.adminAuditLogs.action, q),
            like(schema.adminAuditLogs.entity, q),
            like(schema.adminAuditLogs.entityId, q),
          ),
        );
      }
      const where = conditions.length > 0 ? and(...conditions) : undefined;
      const totalRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.adminAuditLogs)
        .where(where);
      const total = totalRows[0]?.n ?? 0;
      const rows = await db
        .select()
        .from(schema.adminAuditLogs)
        .where(where)
        .orderBy(desc(schema.adminAuditLogs.createdAt))
        .limit(args.pageSize)
        .offset((args.page - 1) * args.pageSize);
      const entries = rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        action: r.action,
        entity: r.entity,
        entityId: r.entityId,
        details: r.details,
        ip: r.ip,
        createdAt: r.createdAt.toISOString(),
      }));
      // The Audit Logs / Maintenance pages read `logs`.
      return { entries, logs: entries, total, page: args.page, pageSize: args.pageSize };
    },
  }),

  adminListComments: definePortalAction({
    description:
      "Lists reader comments on stories for moderation, newest first. Commenter emails are never returned — only the display name is shown.",
    request: z.object({
      ...tokenField,
      ...pageFields,
      status: z.enum(["visible", "hidden", "deleted"]).optional(),
      articleId: z.number().int().positive().optional(),
      search: z.string().trim().max(200).optional(),
    }),
    response: z.object({
      comments: z.array(
        z.object({
          id: z.number(),
          articleId: z.number(),
          articleTitle: z.string().nullable(),
          // The Comments page reads `storyTitle`.
          storyTitle: z.string().nullable(),
          parentId: z.number().nullable(),
          authorName: z.string(),
          body: z.string(),
          status: z.string(),
          createdAt: z.string(),
        }),
      ),
      total: z.number(),
      page: z.number(),
      pageSize: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "comments.*");
      const db = ctx.db();
      const conditions = [];
      if (args.status) {
        conditions.push(eq(schema.storyComments.status, args.status));
      }
      if (args.articleId !== undefined) {
        conditions.push(eq(schema.storyComments.articleId, args.articleId));
      }
      if (args.search) {
        const q = `%${args.search}%`;
        conditions.push(
          or(
            like(schema.storyComments.body, q),
            like(schema.storyComments.authorName, q),
          ),
        );
      }
      const where = conditions.length > 0 ? and(...conditions) : undefined;
      const totalRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.storyComments)
        .where(where);
      const total = totalRows[0]?.n ?? 0;
      const rows = await db
        .select({
          id: schema.storyComments.id,
          articleId: schema.storyComments.articleId,
          articleTitle: schema.articles.title,
          parentId: schema.storyComments.parentId,
          authorName: schema.storyComments.authorName,
          body: schema.storyComments.body,
          status: schema.storyComments.status,
          createdAt: schema.storyComments.createdAt,
        })
        .from(schema.storyComments)
        .leftJoin(
          schema.articles,
          eq(schema.storyComments.articleId, schema.articles.id),
        )
        .where(where)
        .orderBy(desc(schema.storyComments.createdAt))
        .limit(args.pageSize)
        .offset((args.page - 1) * args.pageSize);
      // Comments on originals have no RSS title — resolve those
      // from original_articles (by the real id, or by the public
      // offset id minus ORIGINAL_ID_OFFSET).
      const missingIds = [
        ...new Set(
          rows.filter((r) => r.articleTitle === null).map((r) => r.articleId),
        ),
      ];
      const originalTitles = new Map<number, string>();
      if (missingIds.length > 0) {
        const candidates = new Set<number>(missingIds);
        for (const id of missingIds) {
          if (id >= ORIGINAL_ID_OFFSET) {
            candidates.add(id - ORIGINAL_ID_OFFSET);
          }
        }
        const origRows = await db
          .select({ id: schema.originalArticles.id, title: schema.originalArticles.title })
          .from(schema.originalArticles)
          .where(inArray(schema.originalArticles.id, [...candidates]));
        for (const r of origRows) originalTitles.set(r.id, r.title);
      }
      return {
        comments: rows.map((r) => {
          const title =
            r.articleTitle ??
            originalTitles.get(r.articleId) ??
            (r.articleId >= ORIGINAL_ID_OFFSET
              ? (originalTitles.get(r.articleId - ORIGINAL_ID_OFFSET) ?? null)
              : null);
          return {
            id: r.id,
            articleId: r.articleId,
            articleTitle: title,
            storyTitle: title,
            parentId: r.parentId,
            authorName: r.authorName,
            body: r.body,
            status: r.status,
            createdAt: r.createdAt.toISOString(),
          };
        }),
        total,
        page: args.page,
        pageSize: args.pageSize,
      };
    },
  }),

  adminModerateComment: definePortalAction({
    description:
      "Moderates one reader comment: approve (visible), hide, or delete. Delete HARD-deletes the row and its reactions. Direct replies to a deleted comment are re-parented to the story (parentId null) so the thread survives. Hide flips the status to hidden, and the public comment list only returns visible comments, so a hidden comment stops rendering to readers at once.",
    request: z.object({
      ...tokenField,
      commentId: z.number().int().positive().optional(),
      // The Comments page sends `id`.
      id: z.number().int().positive().optional(),
      action: z.enum(["approve", "hide", "delete"]),
    }),
    response: z.object({
      id: z.number(),
      status: z.enum(["visible", "hidden", "deleted"]),
      ok: z.boolean(),
    }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "comments.*");
      const commentId = args.commentId ?? args.id;
      if (commentId === undefined) {
        throw new Error("commentId (or id) is required.");
      }
      const status: "visible" | "hidden" | "deleted" =
        args.action === "approve"
          ? "visible"
          : args.action === "hide"
            ? "hidden"
            : "deleted";
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.storyComments)
        .where(eq(schema.storyComments.id, commentId))
        .limit(1);
      const row = rows[0];
      if (!row) throw new Error("That comment does not exist.");
      if (args.action === "delete") {
        await db
          .delete(schema.commentReactions)
          .where(eq(schema.commentReactions.commentId, commentId));
        await db
          .update(schema.storyComments)
          .set({ parentId: null })
          .where(eq(schema.storyComments.parentId, commentId));
        await db
          .delete(schema.storyComments)
          .where(eq(schema.storyComments.id, commentId));
      } else {
        await db
          .update(schema.storyComments)
          .set({ status })
          .where(eq(schema.storyComments.id, commentId));
      }
      await writeAudit(ctx, actor.id, "admin_moderate_comment", "comment", commentId, {
        action: args.action,
        from: row.status,
        to: status,
      });
      return { id: commentId, status, ok: true };
    },
  }),

  adminListContacts: definePortalAction({
    description:
      "Lists messages sent through the Contact page form, newest first, optionally filtered by workflow status (new, read, replied).",
    request: z.object({
      ...tokenField,
      ...pageFields,
      status: z.enum(["new", "read", "replied"]).optional(),
      search: z.string().trim().max(200).optional(),
    }),
    response: z.object({
      contacts: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          email: z.string(),
          subject: z.string(),
          message: z.string(),
          status: z.string(),
          reply: z.string().nullable(),
          repliedAt: z.string().nullable(),
          createdAt: z.string(),
        }),
      ),
      total: z.number(),
      page: z.number(),
      pageSize: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "newsletter.*");
      const db = ctx.db();
      const conditions = [];
      if (args.status) {
        conditions.push(eq(schema.contactMessages.status, args.status));
      }
      if (args.search) {
        const q = `%${args.search}%`;
        conditions.push(
          or(
            like(schema.contactMessages.name, q),
            like(schema.contactMessages.email, q),
            like(schema.contactMessages.subject, q),
            like(schema.contactMessages.message, q),
          ),
        );
      }
      const where = conditions.length > 0 ? and(...conditions) : undefined;
      const totalRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.contactMessages)
        .where(where);
      const total = totalRows[0]?.n ?? 0;
      const rows = await db
        .select()
        .from(schema.contactMessages)
        .where(where)
        .orderBy(desc(schema.contactMessages.createdAt))
        .limit(args.pageSize)
        .offset((args.page - 1) * args.pageSize);
      return {
        contacts: rows.map((r) => ({
          id: r.id,
          name: r.name,
          email: r.email,
          subject: r.subject,
          message: r.message,
          status: r.status,
          reply: r.reply,
          repliedAt: iso(r.repliedAt),
          createdAt: r.createdAt.toISOString(),
        })),
        total,
        page: args.page,
        pageSize: args.pageSize,
      };
    },
  }),

  adminReplyContact: definePortalAction({
    description:
      "Stores an admin reply to a contact message and marks it replied. The reply is also emailed via Resend when it is configured; when Resend is not configured the reply is stored only and the response says so — the send is never faked.",
    request: z.object({
      ...tokenField,
      contactId: z.number().int().positive(),
      reply: z.string().trim().min(1, "Write a reply first.").max(20000),
    }),
    response: z.object({
      id: z.number(),
      sent: z.boolean(),
      emailStatus: z.enum(["sent", "not_configured", "send_failed"]),
      emailError: z.string().nullable(),
      note: z.string(),
    }),
    privileged: ["sendBriefingEmail"],
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "newsletter.*");
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.contactMessages)
        .where(eq(schema.contactMessages.id, args.contactId))
        .limit(1);
      const row = rows[0];
      if (!row) throw new Error("That contact message does not exist.");
      const reply = args.reply.trim();

      // Send first so a failed send still leaves the stored reply
      // honest about what happened; the reply is stored either way.
      let emailStatus: "sent" | "not_configured" | "send_failed" =
        "not_configured";
      let emailError: string | null = null;
      const textBody = [
        `Hello ${row.name},`,
        "",
        "Thank you for writing to The Bangladesh Times.",
        "",
        reply,
        "",
        "—",
        "The Bangladesh Times",
        SITE_ORIGIN,
      ].join("\n");
      const htmlBody = [
        `<p>Hello ${escapeHtml(row.name)},</p>`,
        `<p>Thank you for writing to The Bangladesh Times.</p>`,
        `<p>${escapeHtml(reply).replace(/\n/g, "<br>")}</p>`,
        `<p>—<br>The Bangladesh Times</p>`,
      ].join("\n");
      try {
        const result = await ctx.executePrivileged("sendBriefingEmail", {
          recipients: [row.email],
          subject: `Re: ${row.subject} — The Bangladesh Times`,
          body: textBody,
          htmlBody,
        });
        if (result.ok) {
          emailStatus = "sent";
        } else {
          emailError = result.error;
          emailStatus =
            result.error !== null &&
            /not configured|RESEND_API_KEY/i.test(result.error)
              ? "not_configured"
              : "send_failed";
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        emailError = message;
        emailStatus = /not configured|RESEND_API_KEY/i.test(message)
          ? "not_configured"
          : "send_failed";
      }

      // "replied" is earned only when the email actually went out:
      // a failed send keeps the message's previous status so the
      // admin still sees it needs attention — and can retry — instead
      // of a "replied" that the reader never received.
      const set: {
        reply: string;
        status: string;
        repliedAt?: Date;
      } = { reply, status: row.status };
      if (emailStatus === "sent") {
        set.status = "replied";
        set.repliedAt = new Date();
      }
      await db
        .update(schema.contactMessages)
        .set(set)
        .where(eq(schema.contactMessages.id, args.contactId));
      await writeAudit(ctx, actor.id, "admin_reply_contact", "contact_message", args.contactId, {
        emailStatus,
      });
      const note =
        emailStatus === "sent"
          ? "Reply stored and emailed to the reader."
          : emailStatus === "not_configured"
            ? "Reply stored only — Resend is not configured for this deployment (set RESEND_API_KEY), so no email was sent."
            : "Reply stored, but the email could not be sent — see emailError.";
      return {
        id: args.contactId,
        sent: emailStatus === "sent",
        emailStatus,
        emailError,
        note,
      };
    },
  }),

  adminListSubscribers: definePortalAction({
    description:
      "Lists newsletter subscribers, newest first, optionally filtered by email search.",
    request: z.object({
      ...tokenField,
      ...pageFields,
      search: z.string().trim().max(200).optional(),
    }),
    response: z.object({
      subscribers: z.array(
        z.object({
          id: z.number(),
          email: z.string(),
          topics: z.array(z.string()),
          createdAt: z.string(),
        }),
      ),
      total: z.number(),
      page: z.number(),
      pageSize: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "newsletter.*");
      const db = ctx.db();
      const where = args.search
        ? like(schema.newsletterSubscribers.email, `%${args.search}%`)
        : undefined;
      const totalRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.newsletterSubscribers)
        .where(where);
      const total = totalRows[0]?.n ?? 0;
      const rows = await db
        .select()
        .from(schema.newsletterSubscribers)
        .where(where)
        .orderBy(desc(schema.newsletterSubscribers.createdAt))
        .limit(args.pageSize)
        .offset((args.page - 1) * args.pageSize);
      return {
        subscribers: rows.map((r) => ({
          id: r.id,
          email: r.email,
          topics: parseTopics(r.topics),
          createdAt: r.createdAt.toISOString(),
        })),
        total,
        page: args.page,
        pageSize: args.pageSize,
      };
    },
  }),

  adminAddSubscriber: definePortalAction({
    description:
      "Adds an email to the newsletter list (or updates its briefing topics when it is already subscribed).",
    request: z.object({
      ...tokenField,
      email: z.string().trim().max(254).email("Please enter a valid email address."),
      topics: z.array(z.string()).max(10).default([]),
    }),
    response: z.object({
      email: z.string(),
      topics: z.array(z.string()),
      created: z.boolean(),
      // The Subscribers page reads `subscriber` + `ok`.
      subscriber: z.object({
        id: z.number(),
        email: z.string(),
        topics: z.array(z.string()),
        createdAt: z.string(),
      }),
      ok: z.boolean(),
    }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "newsletter.*");
      const db = ctx.db();
      // Email addresses are case-insensitive: store them lowercase
      // so Test@x.com and test@x.com can never become two rows that
      // both get the briefing. Topics are normalised to the known
      // briefing topics, exactly like the public subscribe path.
      const email = args.email.toLowerCase();
      const allowedTopics = new Set(BRIEFING_TOPICS);
      const topics = args.topics.filter(
        (t): t is (typeof BRIEFING_TOPICS)[number] =>
          (allowedTopics as Set<string>).has(t),
      );
      const existing = await db
        .select()
        .from(schema.newsletterSubscribers)
        .where(eq(schema.newsletterSubscribers.email, email))
        .limit(1);
      // An empty topic list on an existing subscriber keeps the
      // topics they already chose — it must not wipe them to null.
      const topicsValue =
        topics.length > 0
          ? JSON.stringify(topics)
          : existing[0]
            ? existing[0].topics
            : null;
      let subscriberRow: typeof schema.newsletterSubscribers.$inferSelect;
      let created: boolean;
      if (existing[0]) {
        await db
          .update(schema.newsletterSubscribers)
          .set({ topics: topicsValue })
          .where(eq(schema.newsletterSubscribers.email, email));
        await writeAudit(ctx, actor.id, "admin_update_subscriber", "subscriber", email, {
          topics,
        });
        subscriberRow = { ...existing[0], topics: topicsValue };
        created = false;
      } else {
        const inserted = await db
          .insert(schema.newsletterSubscribers)
          .values({ email, topics: topicsValue })
          .returning();
        const row = inserted[0];
        if (!row) throw new Error("The subscriber could not be added.");
        await writeAudit(ctx, actor.id, "admin_add_subscriber", "subscriber", email, {
          topics,
        });
        subscriberRow = row;
        created = true;
      }
      return {
        email,
        topics: parseTopics(subscriberRow.topics),
        created,
        subscriber: {
          id: subscriberRow.id,
          email: subscriberRow.email,
          topics: parseTopics(subscriberRow.topics),
          createdAt: subscriberRow.createdAt.toISOString(),
        },
        ok: true,
      };
    },
  }),

  adminRemoveSubscriber: definePortalAction({
    description: "Removes an email from the newsletter list, by email or by subscriber id (the Subscribers page sends `id`).",
    request: z.object({
      ...tokenField,
      email: z.string().trim().max(254).email("Please enter a valid email address.").optional(),
      id: z.number().int().positive().optional(),
    }),
    response: z.object({ email: z.string(), removed: z.boolean(), ok: z.boolean() }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "newsletter.*");
      if (args.email === undefined && args.id === undefined) {
        throw new Error("email (or id) is required.");
      }
      const db = ctx.db();
      const existing = await db
        .select()
        .from(schema.newsletterSubscribers)
        .where(
          args.id !== undefined
            ? eq(schema.newsletterSubscribers.id, args.id)
            : eq(schema.newsletterSubscribers.email, args.email as string),
        )
        .limit(1);
      if (!existing[0]) {
        throw new Error("That email is not on the newsletter list.");
      }
      await db
        .delete(schema.newsletterSubscribers)
        .where(eq(schema.newsletterSubscribers.id, existing[0].id));
      await writeAudit(ctx, actor.id, "admin_remove_subscriber", "subscriber", existing[0].email, null);
      return { email: existing[0].email, removed: true, ok: true };
    },
  }),

  adminSendBriefingNow: definePortalAction({
    description:
      "Sends The Morning Briefing to all newsletter subscribers right now, grouped by each subscriber's chosen topics (H14): every group gets only the stories in its topics, exactly like the scheduled 07:00 send — an empty topic choice means every topic, and a group with no stories in its topics is skipped and reported, never sent an empty mail. This is an explicit admin send: it sends once per call even when the daily briefing already went out (and even when the scheduled send is disabled in briefing settings), but it only logs a row in briefing_sends when it is the day's first send. When RESEND_API_KEY is not set on this deployment the send is reported as not_configured with the exact Vercel step to fix it — never as sent.",
    request: z.object({ ...tokenField }),
    response: z.object({
      status: z.enum(["sent", "partial", "failed", "no_subscribers", "no_stories", "not_configured"]),
      recipients: z.number(),
      stories: z.number(),
      dateKey: z.string(),
      loggedToday: z.boolean(),
      error: z.string().nullable(),
      // The Newsletter page reads `sent`.
      sent: z.boolean(),
      // H14: proof the send honoured topic choices.
      topicsHonoured: z.boolean(),
      groups: z.array(
        z.object({
          topics: z.array(z.string()),
          recipients: z.number(),
          stories: z.number(),
          skipped: z.boolean(),
        }),
      ),
    }),
    privileged: ["sendBriefingEmail"],
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "newsletter.*");
      // A frozen site sends nothing — not even by explicit admin send.
      await requireNotFrozen(ctx);
      const db = ctx.db();
      const { key: dateKey, label: dateLabel } = dhakaToday();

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
          loggedToday: false,
          error: null,
          sent: false,
          topicsHonoured: true,
          groups: [],
        };
      }

      // H14: group subscribers by their topic choice, like the
      // scheduled sendMorningBriefing does. Before this fix the admin
      // send mailed one identical set of stories to everybody,
      // ignoring the topics subscribers had picked.
      const allowedTopics = new Set(BRIEFING_TOPICS);
      const groups = new Map<
        string,
        { topics: string[] | null; emails: string[] }
      >();
      for (const row of subscriberRows) {
        const picked = parseTopics(row.topics).filter(
          (t): t is (typeof BRIEFING_TOPICS)[number] =>
            (allowedTopics as Set<string>).has(t),
        );
        const key = picked.length === 0 ? "" : [...picked].sort().join(",");
        const group = groups.get(key) ?? {
          topics: picked.length === 0 ? null : picked,
          emails: [],
        };
        group.emails.push(row.email);
        groups.set(key, group);
      }

      // Stories for one topic group: most-read of the last 24 hours
      // inside those sections, topped up with the newest stories in
      // those sections when the day has been quiet. Stories hidden
      // or archived by an admin override never go out.
      const pickStories = async (
        sections: string[] | null,
      ): Promise<(typeof schema.articles.$inferSelect)[]> => {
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
          const newestWhere = sections
            ? inArray(schema.articles.section, sections)
            : undefined;
          const newest = newestWhere
            ? await db
                .select()
                .from(schema.articles)
                .where(newestWhere)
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
      };

      const composeText = (
        stories: (typeof schema.articles.$inferSelect)[],
      ): string => {
        const lines = [
          "THE MORNING BRIEFING",
          dateLabel,
          "",
          "Good morning. Here are the stories leading The Bangladesh Times today.",
          "",
        ];
        for (let i = 0; i < stories.length; i++) {
          const story = stories[i];
          if (!story) continue;
          lines.push(`${i + 1}. ${story.title} — ${story.source}`);
          if (story.description) {
            lines.push(
              story.description.length > 240
                ? `${story.description.slice(0, 240).trimEnd()}…`
                : story.description,
            );
          }
          if (story.imageUrl) lines.push(`Photo: ${story.imageUrl}`);
          lines.push(`Read: ${PORTAL_STORY_URL(story.title, story.id)}`, "");
        }
        lines.push(
          "—",
          "You are receiving The Morning Briefing because you subscribed to The Bangladesh Times.",
          "To stop these emails, open The Bangladesh Times and use Unsubscribe in the newsletter box.",
          "To change which topics your briefing covers, update your topics in the same newsletter box.",
        );
        return lines.join("\n");
      };
      const composeHtml = (
        stories: (typeof schema.articles.$inferSelect)[],
      ): string => {
        const storyRowsHtml = stories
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
        return [
          `<div style="text-align:center;padding:24px 0 8px 0;">`,
          `<img src="${NEWSLETTER_LOGO_URL}" alt="The Bangladesh Times" width="260" style="display:block;margin:0 auto;max-width:260px;height:auto;border:0;">`,
          `<p style="margin:12px 0 0 0;font-family:Georgia,serif;font-size:13px;letter-spacing:3px;color:#095220;">THE MORNING BRIEFING</p>`,
          `<p style="margin:4px 0 0 0;font-family:Georgia,serif;font-size:13px;color:#777;">${escapeHtml(dateLabel)}</p>`,
          `</div>`,
          `<div style="max-width:600px;margin:0 auto;padding:0 20px 24px 20px;">`,
          `<p style="font-family:Georgia,serif;font-size:16px;line-height:1.5;color:#1a1a1a;">Good morning. Here are the stories leading The Bangladesh Times today.</p>`,
          storyRowsHtml,
          `<hr style="border:0;border-top:1px solid #ddd;margin:28px 0 12px 0;">`,
          `<p style="font-family:Georgia,serif;font-size:12px;line-height:1.5;color:#888;">You are receiving The Morning Briefing because you subscribed to The Bangladesh Times. To stop these emails, open The Bangladesh Times and use Unsubscribe in the newsletter box. To change which topics your briefing covers, update your topics in the same newsletter box.</p>`,
          `</div>`,
        ].join("\n");
      };

      // One composed mail per topic group; a group with no stories
      // in its topics at all is skipped (an empty briefing helps
      // nobody) and reported as skipped.
      const groupReports: {
        topics: string[];
        recipients: number;
        stories: number;
        skipped: boolean;
      }[] = [];
      const mailings: {
        emails: string[];
        body: string;
        htmlBody: string;
        storyCount: number;
      }[] = [];
      for (const group of groups.values()) {
        const stories = await pickStories(group.topics);
        if (stories.length === 0) {
          groupReports.push({
            topics: group.topics ?? [],
            recipients: 0,
            stories: 0,
            skipped: true,
          });
          continue;
        }
        groupReports.push({
          topics: group.topics ?? [],
          recipients: group.emails.length,
          stories: stories.length,
          skipped: false,
        });
        mailings.push({
          emails: group.emails,
          body: composeText(stories),
          htmlBody: composeHtml(stories),
          storyCount: stories.length,
        });
      }
      const totalStories = mailings.reduce((n, m) => n + m.storyCount, 0);
      if (mailings.length === 0) {
        return {
          status: "no_stories" as const,
          recipients: 0,
          stories: 0,
          dateKey,
          loggedToday: false,
          error: null,
          sent: false,
          topicsHonoured: true,
          groups: groupReports,
        };
      }

      const todayRows = await db
        .select()
        .from(schema.briefingSends)
        .where(eq(schema.briefingSends.dateKey, dateKey))
        .limit(1);
      const alreadyLogged = todayRows.length > 0;
      // Resend is not configured on this deployment yet: report
      // not_configured with the exact fix instead of attempting a
      // send that cannot go out (and never log it as sent). The
      // same send works unchanged once RESEND_API_KEY lands in
      // Vercel — nothing else about this action is gated on the key.
      if (!process.env.RESEND_API_KEY?.trim()) {
        return {
          status: "not_configured" as const,
          recipients: 0,
          stories: totalStories,
          dateKey,
          loggedToday: alreadyLogged,
          error:
            "Resend is not configured for this deployment — set " +
            "RESEND_API_KEY in the Vercel project the-bangladesh-times " +
            "(Production) and redeploy. Nothing was sent.",
          sent: false,
          topicsHonoured: true,
          groups: groupReports,
        };
      }
      let sentTotal = 0;
      let sendError: string | null = null;
      for (const mailing of mailings) {
        if (sendError !== null) break;
        for (let i = 0; i < mailing.emails.length; i += 500) {
          const chunk = mailing.emails.slice(i, i + 500);
          try {
            const result = await ctx.executePrivileged("sendBriefingEmail", {
              recipients: chunk,
              subject: `The Morning Briefing — ${dateLabel}`,
              body: mailing.body,
              htmlBody: mailing.htmlBody,
            });
            if (!result.ok) {
              sendError =
                result.error ?? "The briefing email could not be sent.";
              break;
            }
            sentTotal += result.sentCount;
          } catch (err) {
            sendError =
              err instanceof Error ? err.message : "The briefing email could not be sent.";
            break;
          }
        }
      }

      if (sendError !== null && sentTotal === 0) {
        return {
          status: "failed" as const,
          recipients: 0,
          stories: totalStories,
          dateKey,
          loggedToday: alreadyLogged,
          error: sendError,
          sent: false,
          topicsHonoured: true,
          groups: groupReports,
        };
      }
      if (!alreadyLogged && sendError === null) {
        // Only a fully successful first send of the day is logged:
        // a partial send logs nothing, so the 07:00 scheduled send
        // can still reach the subscribers this send missed instead
        // of seeing "already_sent" and skipping them.
        await db
          .insert(schema.briefingSends)
          .values({ dateKey, recipients: sentTotal, sentAt: new Date() })
          .onConflictDoNothing();
      }
      const loggedNow = !alreadyLogged && sendError === null;
      await writeAudit(ctx, actor.id, "admin_send_briefing", "briefing", dateKey, {
        recipients: sentTotal,
        stories: totalStories,
        loggedToday: loggedNow,
        groups: groupReports,
      });
      const finalStatus: "sent" | "partial" =
        sendError !== null ? "partial" : "sent";
      return {
        status: finalStatus,
        recipients: sentTotal,
        stories: totalStories,
        dateKey,
        loggedToday: loggedNow,
        error: sendError,
        sent: true,
        topicsHonoured: true,
        groups: groupReports,
      };
    },
  }),

  adminGetBriefingSettings: definePortalAction({
    description:
      "The Morning Briefing's real schedule as the admin sees it (H14): whether the scheduled send is enabled, the actual send time (07:00 Asia/Dhaka, driven by the Vercel cron 0 1 * * * UTC at /api/cron/morning-briefing), the next scheduled send, and the last send from briefing_sends. The time is reported, not editable here — changing it needs a Vercel cron change, and the panel never pretends otherwise.",
    request: z.object({ ...tokenField }),
    response: z.object({
      enabled: z.boolean(),
      timeDhaka: z.string(),
      timezone: z.string(),
      cronScheduleUtc: z.string(),
      cronPath: z.string(),
      nextSendAt: z.string(),
      lastBriefing: z
        .object({
          dateKey: z.string(),
          recipients: z.number(),
          sentAt: z.string(),
        })
        .nullable(),
      note: z.string(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "newsletter.*");
      const db = ctx.db();
      const settings = await getAllSettings(ctx);
      let lastBriefing: {
        dateKey: string;
        recipients: number;
        sentAt: string;
      } | null = null;
      try {
        const rows = await db
          .select()
          .from(schema.briefingSends)
          .orderBy(desc(schema.briefingSends.sentAt))
          .limit(1);
        const row = rows[0];
        if (row) {
          lastBriefing = {
            dateKey: row.dateKey,
            recipients: row.recipients,
            sentAt: row.sentAt.toISOString(),
          };
        }
      } catch {
        lastBriefing = null;
      }
      return {
        enabled: briefingEnabled(settings),
        timeDhaka: BRIEFING_TIME_DHAKA,
        timezone: BRIEFING_TIMEZONE,
        cronScheduleUtc: BRIEFING_CRON_SCHEDULE_UTC,
        cronPath: BRIEFING_CRON_PATH,
        nextSendAt: nextBriefingAt(),
        lastBriefing,
        note: "The scheduled send runs at 07:00 Asia/Dhaka from the Vercel cron (01:00 UTC). Turning the scheduled send off here stops the daily send; Send Briefing Now still works as a manual send. Changing the send time itself needs the Vercel cron schedule changed — it cannot be changed from this panel.",
      };
    },
  }),

  adminSaveBriefingSettings: definePortalAction({
    description:
      "Turns the scheduled Morning Briefing send on or off (briefing_enabled in admin_settings). The scheduled send honours this setting; a manual Send Briefing Now does not. The send time cannot be changed here: a timeDhaka other than 07:00 is rejected with the exact step needed (change the Vercel cron schedule), instead of storing a time that would silently do nothing.",
    request: z.object({
      ...tokenField,
      enabled: z.boolean().optional(),
      timeDhaka: z.string().max(5).optional(),
    }),
    response: z.object({
      enabled: z.boolean(),
      timeDhaka: z.string(),
      ok: z.boolean(),
    }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "newsletter.*");
      if (
        args.timeDhaka !== undefined &&
        args.timeDhaka !== BRIEFING_TIME_DHAKA
      ) {
        throw new Error(
          `The briefing time cannot be changed from the admin panel: the scheduled send runs at ${BRIEFING_TIME_DHAKA} ${BRIEFING_TIMEZONE} from the Vercel cron (${BRIEFING_CRON_SCHEDULE_UTC} UTC, ${BRIEFING_CRON_PATH}). To move it, change that cron schedule in vercel.json and redeploy. The time shown in the panel stays ${BRIEFING_TIME_DHAKA} until then.`,
        );
      }
      const settings = await getAllSettings(ctx);
      const enabled = args.enabled ?? briefingEnabled(settings);
      await setSetting(ctx, "briefing_enabled", enabled ? "1" : "0");
      await writeAudit(ctx, actor.id, "admin_save_briefing_settings", "briefing", null, {
        enabled,
      });
      return { enabled, timeDhaka: BRIEFING_TIME_DHAKA, ok: true };
    },
  }),

  adminListAds: definePortalAction({
    description:
      "Lists the house ads managed from the panel, with their internal impression/click counters. Enabled ads inside their schedule render live on the public site in their slot (listActiveAds) — this is the owner's own house ads only, no third-party network.",
    request: z.object({ ...tokenField }),
    response: z.object({
      ads: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          slot: z.string(),
          placement: z.string(),
          code: z.string(),
          imageUrl: z.string().nullable(),
          targetUrl: z.string().nullable(),
          startsAt: z.string().nullable(),
          endsAt: z.string().nullable(),
          active: z.boolean(),
          enabled: z.boolean(),
          impressions: z.number(),
          clicks: z.number(),
          createdAt: z.string(),
          updatedAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "ads.*");
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.ads)
        .orderBy(asc(schema.ads.id));
      return { ads: rows.map(toAdOut) };
    },
  }),

  adminSaveAd: definePortalAction({
    description:
      "Creates or updates a house ad. Saved + enabled ads inside their schedule render live on the public site in their slot (listActiveAds); disabling or deleting one removes it there. The Ads page sends placement (the slot key), imageUrl, targetUrl, startsAt/endsAt and enabled; slot/code/active are the same fields under the storage names. Updating is partial — only the fields given change, so the enable/disable toggle (which sends no image or schedule) never wipes them. SECURITY (H17): custom HTML (`code`) is Super Admin only and is sanitised on save (no script/iframe/event handlers/javascript: URLs); a non-Super Admin who submits non-empty HTML is refused. Link/image URLs must be http(s) or site-relative — javascript:/data: URLs are rejected.",
    request: z.object({
      ...tokenField,
      id: z.number().int().positive().optional(),
      name: z.string().trim().min(1).max(200).optional(),
      slot: z.string().trim().min(1).max(120).optional(),
      placement: z.string().trim().min(1).max(120).optional(),
      code: z.string().max(50000).optional(),
      imageUrl: z.string().trim().max(2000).nullable().optional(),
      targetUrl: z.string().trim().max(2000).nullable().optional(),
      startsAt: z.string().max(100).nullable().optional(),
      endsAt: z.string().max(100).nullable().optional(),
      active: z.boolean().optional(),
      enabled: z.boolean().optional(),
    }),
    response: z.object({
      ad: z.object({
        id: z.number(),
        name: z.string(),
        slot: z.string(),
        placement: z.string(),
        code: z.string(),
        imageUrl: z.string().nullable(),
        targetUrl: z.string().nullable(),
        startsAt: z.string().nullable(),
        endsAt: z.string().nullable(),
        active: z.boolean(),
        enabled: z.boolean(),
        impressions: z.number(),
        clicks: z.number(),
        createdAt: z.string(),
        updatedAt: z.string(),
      }),
      ok: z.boolean(),
    }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "ads.*");
      const db = ctx.db();
      const slot = args.placement ?? args.slot;
      if (slot !== undefined && !AD_SLOTS.has(slot)) {
        throw new Error(
          `Unknown ad slot "${slot}". Valid slots: ${[...AD_SLOTS].join(", ")}.`,
        );
      }
      // A schedule that ends before it starts can never go live —
      // refuse it instead of saving an ad that looks enabled but
      // never shows. Checked against the stored dates on update, so
      // changing only one end still validates the pair.
      const checkSchedule = (
        startsAt: Date | null,
        endsAt: Date | null,
      ) => {
        if (startsAt && endsAt && endsAt.getTime() < startsAt.getTime()) {
          throw new Error(
            "The ad's end date is before its start date — it could never go live.",
          );
        }
      };
      const active =
        args.enabled !== undefined
          ? args.enabled
          : args.active !== undefined
            ? args.active
            : undefined;
      // javascript:/data: link or image URLs would execute on click
      // or render — reject them outright, for every role.
      if (args.imageUrl !== undefined && args.imageUrl !== null && !isSafeAdUrl(args.imageUrl)) {
        throw new Error("Image URL must be an https:// link or a site-relative path.");
      }
      if (args.targetUrl !== undefined && args.targetUrl !== null && !isSafeAdUrl(args.targetUrl)) {
        throw new Error("Target URL must be an https:// link or a site-relative path.");
      }
      // H17: decide what happens to submitted ad HTML. An unchanged
      // code (the enable/disable toggle re-sends the stored value)
      // is accepted as-is; a CHANGED code from a non-Super Admin is
      // refused, and a Super Admin's code is sanitised before it is
      // stored — so raw HTML can never reach the public site.
      const checkedCode = (
        submitted: string | undefined,
        stored: string | undefined,
      ): string | undefined => {
        if (submitted === undefined) return undefined;
        if (stored !== undefined && submitted === stored) return submitted;
        if (actor.role !== "super_admin") {
          if (submitted.trim() !== "") {
            throw new Error(
              "Only a Super Admin can save custom ad HTML. Use the image and link fields instead.",
            );
          }
          return "";
        }
        return sanitizeAdHtml(submitted);
      };
      if (args.id !== undefined) {
        const rows = await db
          .select()
          .from(schema.ads)
          .where(eq(schema.ads.id, args.id))
          .limit(1);
        const row = rows[0];
        if (!row) throw new Error("That ad does not exist.");
        const set: Partial<typeof schema.ads.$inferInsert> = {
          updatedAt: new Date(),
        };
        if (args.name !== undefined) set.name = args.name;
        if (slot !== undefined) set.slot = slot;
        const code = checkedCode(args.code, row.code);
        if (code !== undefined) set.code = code;
        if (args.imageUrl !== undefined) set.imageUrl = args.imageUrl || null;
        if (args.targetUrl !== undefined) set.targetUrl = args.targetUrl || null;
        if (args.startsAt !== undefined) set.startsAt = parseAdDate(args.startsAt);
        if (args.endsAt !== undefined) set.endsAt = parseAdDate(args.endsAt);
        checkSchedule(
          args.startsAt !== undefined ? set.startsAt ?? null : row.startsAt,
          args.endsAt !== undefined ? set.endsAt ?? null : row.endsAt,
        );
        if (active !== undefined) set.active = active ? 1 : 0;
        await db
          .update(schema.ads)
          .set(set)
          .where(eq(schema.ads.id, args.id));
        await writeAudit(ctx, actor.id, "admin_save_ad", "ad", args.id, {
          name: set.name ?? row.name,
          slot: set.slot ?? row.slot,
        });
        const fresh = await db
          .select()
          .from(schema.ads)
          .where(eq(schema.ads.id, args.id))
          .limit(1);
        const updatedRow = fresh[0];
        if (!updatedRow) throw new Error("That ad does not exist.");
        return { ad: toAdOut(updatedRow), ok: true };
      }
      if (!args.name) {
        throw new Error("Ad name is required.");
      }
      if (!slot) {
        throw new Error("placement (slot) is required.");
      }
      const code = checkedCode(args.code, undefined) ?? "";
      const startsAt = parseAdDate(args.startsAt);
      const endsAt = parseAdDate(args.endsAt);
      checkSchedule(startsAt, endsAt);
      const inserted = await db
        .insert(schema.ads)
        .values({
          name: args.name,
          slot,
          code,
          imageUrl: args.imageUrl || null,
          targetUrl: args.targetUrl || null,
          startsAt,
          endsAt,
          active: active === undefined ? 1 : active ? 1 : 0,
        })
        .returning();
      const row = inserted[0];
      if (!row) throw new Error("The ad could not be created.");
      await writeAudit(ctx, actor.id, "admin_save_ad", "ad", row.id, {
        name: args.name,
        slot,
      });
      return { ad: toAdOut(row), ok: true };
    },
  }),

  adminDeleteAd: definePortalAction({
    description: "Deletes a house ad.",
    request: z.object({
      ...tokenField,
      id: z.number().int().positive(),
    }),
    response: z.object({ id: z.number(), deleted: z.boolean(), ok: z.boolean() }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "ads.*");
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.ads)
        .where(eq(schema.ads.id, args.id))
        .limit(1);
      if (!rows[0]) throw new Error("That ad does not exist.");
      await db.delete(schema.ads).where(eq(schema.ads.id, args.id));
      await writeAudit(ctx, actor.id, "admin_delete_ad", "ad", args.id, null);
      return { id: args.id, deleted: true, ok: true };
    },
  }),

  adminAdStats: definePortalAction({
    description:
      "Ad counters (impressions/clicks per ad and totals). Impressions count real renders on the public site and clicks count real reader clicks there (recordAdImpression / recordAdClick).",
    request: z.object({
      ...tokenField,
      id: z.number().int().positive().optional(),
    }),
    response: z.object({
      ads: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          slot: z.string(),
          active: z.boolean(),
          impressions: z.number(),
          clicks: z.number(),
        }),
      ),
      totals: z.object({
        ads: z.number(),
        activeAds: z.number(),
        impressions: z.number(),
        clicks: z.number(),
      }),
      // The Ads page maps over `stats`.
      stats: z.array(
        z.object({
          id: z.number(),
          impressions: z.number(),
          clicks: z.number(),
        }),
      ),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "ads.*");
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.ads)
        .where(
          args.id !== undefined
            ? eq(schema.ads.id, args.id)
            : undefined,
        )
        .orderBy(asc(schema.ads.id));
      return {
        ads: rows.map((r) => ({
          id: r.id,
          name: r.name,
          slot: r.slot,
          active: r.active === 1,
          impressions: r.impressions,
          clicks: r.clicks,
        })),
        totals: {
          ads: rows.length,
          activeAds: rows.filter((r) => r.active === 1).length,
          impressions: rows.reduce((n, r) => n + r.impressions, 0),
          clicks: rows.reduce((n, r) => n + r.clicks, 0),
        },
        stats: rows.map((r) => ({
          id: r.id,
          impressions: r.impressions,
          clicks: r.clicks,
        })),
      };
    },
  }),

  adminListPush: definePortalAction({
    description:
      "Lists push notifications composed in the panel, newest first, with their delivery status.",
    request: z.object({ ...tokenField }),
    response: z.object({
      notifications: z.array(
        z.object({
          id: z.number(),
          title: z.string(),
          body: z.string(),
          url: z.string().nullable(),
          status: z.string(),
          recipients: z.number(),
          sentAt: z.string().nullable(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "newsletter.*");
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.pushNotifications)
        .orderBy(desc(schema.pushNotifications.createdAt));
      return {
        notifications: rows.map((r) => ({
          id: r.id,
          title: r.title,
          body: r.body,
          url: r.url,
          status: r.status,
          recipients: r.recipients,
          sentAt: iso(r.sentAt),
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  adminSavePush: definePortalAction({
    description:
      "Creates or updates a push notification draft. Saving never sends anything.",
    request: z.object({
      ...tokenField,
      id: z.number().int().positive().optional(),
      title: z.string().trim().min(1).max(200),
      body: z.string().max(5000).default(""),
      url: z.string().trim().max(2000).optional(),
      status: z.enum(["draft", "sent", "not_configured"]).optional(),
    }),
    response: z.object({
      notification: z.object({
        id: z.number(),
        title: z.string(),
        body: z.string(),
        url: z.string().nullable(),
        status: z.string(),
        recipients: z.number(),
        sentAt: z.string().nullable(),
        createdAt: z.string(),
      }),
    }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "newsletter.*");
      const db = ctx.db();
      // The tap target opens in the reader's browser — a
      // javascript: or data: URL must never be stored here.
      if (args.url !== undefined && args.url !== null && args.url !== "" && !isSafeAdUrl(args.url)) {
        throw new Error("Push link must be an https:// link or a site-relative path.");
      }
      const toPush = (r: typeof schema.pushNotifications.$inferSelect) => ({
        id: r.id,
        title: r.title,
        body: r.body,
        url: r.url,
        status: r.status,
        recipients: r.recipients,
        sentAt: iso(r.sentAt),
        createdAt: r.createdAt.toISOString(),
      });
      if (args.id !== undefined) {
        const rows = await db
          .select()
          .from(schema.pushNotifications)
          .where(eq(schema.pushNotifications.id, args.id))
          .limit(1);
        if (!rows[0]) throw new Error("That notification does not exist.");
        const set: Partial<typeof schema.pushNotifications.$inferInsert> = {
          title: args.title,
          body: args.body,
          url: args.url ?? null,
        };
        // Saving never marks a notification sent: only adminSendPush
        // may set "sent" (or "not_configured"), so a draft cannot be
        // relabelled as delivered by editing it. "draft" is the only
        // status a save may write.
        if (args.status === "draft") set.status = "draft";
        await db
          .update(schema.pushNotifications)
          .set(set)
          .where(eq(schema.pushNotifications.id, args.id));
        await writeAudit(ctx, actor.id, "admin_save_push", "push_notification", args.id, {
          title: args.title,
        });
        const fresh = await db
          .select()
          .from(schema.pushNotifications)
          .where(eq(schema.pushNotifications.id, args.id))
          .limit(1);
        const updatedRow = fresh[0];
        if (!updatedRow) throw new Error("That notification does not exist.");
        return { notification: toPush(updatedRow) };
      }
      const inserted = await db
        .insert(schema.pushNotifications)
        .values({
          title: args.title,
          body: args.body,
          url: args.url ?? null,
          status: "draft",
          createdBy: actor.id,
        })
        .returning();
      const row = inserted[0];
      if (!row) throw new Error("The notification could not be created.");
      await writeAudit(ctx, actor.id, "admin_save_push", "push_notification", row.id, {
        title: args.title,
      });
      return { notification: toPush(row) };
    },
  }),

  adminSendPush: definePortalAction({
    description:
      "Sends a stored push notification to every registered push subscription (push_subscriptions) using the VAPID keys. When the VAPID keys are absent the notification is stored as not_configured and the response names the exact env vars still needed; when no subscriptions exist it is also reported as not_configured, honestly. A send is only reported as sent when at least one push service accepted it — sentCount / failedCount are the real delivery counts, and expired (404/410) subscriptions are deleted.",
    request: z.object({
      ...tokenField,
      id: z.number().int().positive(),
    }),
    response: z.object({
      id: z.number(),
      status: z.enum(["sent", "not_configured", "failed"]),
      sentCount: z.number(),
      failedCount: z.number(),
      totalCount: z.number(),
      missingEnvVars: z.array(z.string()),
      reason: z.string(),
      // The Push page reads `sent` (true only when >= 1 delivery landed).
      sent: z.boolean(),
    }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "newsletter.*");
      // A frozen site sends nothing — not even by explicit admin send.
      await requireNotFrozen(ctx);
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.pushNotifications)
        .where(eq(schema.pushNotifications.id, args.id))
        .limit(1);
      const row = rows[0];
      if (!row) throw new Error("That notification does not exist.");
      const missingEnvVars: string[] = [];
      if (!envPresent("VAPID_PUBLIC_KEY")) missingEnvVars.push("VAPID_PUBLIC_KEY");
      if (!envPresent("VAPID_PRIVATE_KEY")) missingEnvVars.push("VAPID_PRIVATE_KEY");
      const failNotConfigured = async (
        reason: string,
        status: "not_configured",
      ) => {
        await db
          .update(schema.pushNotifications)
          .set({ status })
          .where(eq(schema.pushNotifications.id, args.id));
        await writeAudit(ctx, actor.id, "admin_send_push", "push_notification", args.id, {
          status,
          missingEnvVars,
        });
        return {
          id: args.id,
          status,
          sentCount: 0,
          failedCount: 0,
          totalCount: 0,
          missingEnvVars,
          reason,
          sent: false,
        };
      };
      if (missingEnvVars.length > 0) {
        return failNotConfigured(
          `Push is not configured: set ${missingEnvVars.join(" and ")} (see DEPLOY-VERCEL.md §3). The notification was stored as not_configured.`,
          "not_configured",
        );
      }
      const subscriptions = await db.select().from(schema.pushSubscriptions);
      if (subscriptions.length === 0) {
        return failNotConfigured(
          "No push subscriptions are registered yet — there are no endpoints to deliver to. The notification was stored as not_configured.",
          "not_configured",
        );
      }
      const payload = JSON.stringify({
        title: row.title,
        body: row.body,
        url: row.url ?? undefined,
        // One tray entry per notification: the old fixed tag meant
        // a second push silently replaced the first unread one.
        tag: `tbt-${row.id}`,
      });
      const keys = {
        publicKey: process.env.VAPID_PUBLIC_KEY as string,
        privateKey: process.env.VAPID_PRIVATE_KEY as string,
      };
      // Deliveries already made for this notification (a previous
      // partial send): never send twice to the same browser.
      const alreadyDelivered = await db
        .select({ subscriptionId: schema.pushDeliveries.subscriptionId })
        .from(schema.pushDeliveries)
        .where(
          and(
            eq(schema.pushDeliveries.notificationId, args.id),
            eq(schema.pushDeliveries.status, "sent"),
          ),
        );
      const deliveredIds = new Set(
        alreadyDelivered.map((d) => d.subscriptionId),
      );
      const pending = subscriptions.filter((s) => !deliveredIds.has(s.id));
      // Vercel caps this function at 60 s: send in concurrent
      // batches of 5 and stop starting new batches after 45 s, so
      // the function always finishes inside the limit. A
      // subscription never attempted stays unrecorded, so a retry
      // reaches exactly the ones this run missed.
      const deadline = Date.now() + 45_000;
      const recordDelivery = async (
        subscriptionId: number,
        status: "sent" | "failed",
      ) => {
        await db
          .insert(schema.pushDeliveries)
          .values({ notificationId: args.id, subscriptionId, status })
          .onConflictDoUpdate({
            target: [
              schema.pushDeliveries.notificationId,
              schema.pushDeliveries.subscriptionId,
            ],
            set: { status, attemptedAt: new Date() },
          });
      };
      let sentCount = 0;
      let failedCount = 0;
      let attemptedCount = 0;
      const failures: string[] = [];
      const expiredIds: number[] = [];
      for (let i = 0; i < pending.length; i += 5) {
        if (Date.now() >= deadline) break;
        const batch = pending.slice(i, i + 5);
        const results = await Promise.all(
          batch.map((sub) =>
            sendWebPush(sub as PushSubscription, payload, keys),
          ),
        );
        for (let j = 0; j < batch.length; j++) {
          const sub = batch[j];
          const result = results[j];
          if (!sub || !result) continue;
          attemptedCount += 1;
          if (result.ok) {
            sentCount += 1;
            await recordDelivery(sub.id, "sent");
          } else {
            failedCount += 1;
            if (result.error) failures.push(result.error);
            if (result.expired) expiredIds.push(sub.id);
            await recordDelivery(sub.id, "failed");
          }
        }
      }
      const notAttempted = pending.length - attemptedCount;
      const totalDelivered = deliveredIds.size + sentCount;
      // Expired subscriptions are gone at the push service: drop them
      // so the next send does not keep trying dead endpoints.
      for (const id of expiredIds) {
        await db
          .delete(schema.pushSubscriptions)
          .where(eq(schema.pushSubscriptions.id, id));
      }
      if (totalDelivered === 0) {
        // Nothing was delivered: leave the notification as a draft so
        // it can be retried, and report the failure honestly.
        const reason =
          `Push could not be delivered to any of the ${subscriptions.length} subscriber(s)` +
          (notAttempted > 0
            ? ` — ${notAttempted} not attempted before the send deadline; retry to reach them`
            : "") +
          (failures[0] ? `: ${failures[0]}` : ".") +
          " The notification was kept as a draft — nothing was sent.";
        await writeAudit(ctx, actor.id, "admin_send_push", "push_notification", args.id, {
          status: "failed",
          sentCount: totalDelivered,
          failedCount,
        });
        return {
          id: args.id,
          status: "failed" as const,
          sentCount: totalDelivered,
          failedCount,
          totalCount: subscriptions.length,
          missingEnvVars,
          reason,
          sent: false,
        };
      }
      await db
        .update(schema.pushNotifications)
        .set({ status: "sent", recipients: totalDelivered, sentAt: new Date() })
        .where(eq(schema.pushNotifications.id, args.id));
      await writeAudit(ctx, actor.id, "admin_send_push", "push_notification", args.id, {
        status: "sent",
        sentCount: totalDelivered,
        failedCount,
      });
      return {
        id: args.id,
        status: "sent" as const,
        sentCount: totalDelivered,
        failedCount,
        totalCount: subscriptions.length,
        missingEnvVars,
        reason:
          failedCount > 0 || notAttempted > 0 || deliveredIds.size > 0
            ? `Sent to ${totalDelivered} of ${subscriptions.length} subscriber(s)` +
              (deliveredIds.size > 0 ? ` (${deliveredIds.size} from an earlier send)` : "") +
              (failedCount > 0 ? `; ${failedCount} delivery(ies) failed` : "") +
              (notAttempted > 0 ? `; ${notAttempted} not attempted before the send deadline — retry to reach them` : "") +
              "."
            : `Sent to ${totalDelivered} subscriber(s).`,
        sent: true,
      };
    },
  }),

  adminGetPushStatus: definePortalAction({
    description:
      "Reports the real push setup state for the Push page: whether the VAPID keys are present, which are missing, and how many reader subscriptions are registered. Nothing is faked.",
    request: z.object({ ...tokenField }),
    response: z.object({
      vapidConfigured: z.boolean(),
      missingEnvVars: z.array(z.string()),
      subscriberCount: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "newsletter.*");
      const missingEnvVars: string[] = [];
      if (!envPresent("VAPID_PUBLIC_KEY")) missingEnvVars.push("VAPID_PUBLIC_KEY");
      if (!envPresent("VAPID_PRIVATE_KEY")) missingEnvVars.push("VAPID_PRIVATE_KEY");
      const db = ctx.db();
      const countRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.pushSubscriptions);
      return {
        vapidConfigured: missingEnvVars.length === 0,
        missingEnvVars,
        subscriberCount: countRows[0]?.n ?? 0,
      };
    },
  }),

  adminGetSettings: definePortalAction({
    description:
      "Reads the admin-controlled site settings (site name, logo, favicon, social links, contact info, GA4 id, maintenance mode) in the Settings page's structured shape, with the same values under their stored flat keys.",
    request: z.object({ ...tokenField }),
    response: z.object({
      settings: siteSettingsResponse,
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "settings.*");
      return { settings: structuredSettings(await getAllSettings(ctx)) };
    },
  }),

  adminSaveSettings: definePortalAction({
    description:
      "Saves admin-controlled site settings. Accepts the Settings page's structured object (siteName, socialLinks, maintenanceMode boolean, ...) or a flat key/value record; both are stored under the flat keys. Unknown flat keys are rejected with their names; maintenance_mode must be \"1\" or \"0\".",
    request: z.object({
      ...tokenField,
      // A single open record: the handler decides whether the payload
      // is the Settings page's structured object or a flat key/value
      // record. (A z.union([siteSettingsInput, z.record(...)]) cannot
      // do this job: the object variant is non-strict and all-optional,
      // so it matches every object first and silently strips the flat
      // snake_case keys — flat saves arrived as {} and stored nothing.)
      settings: z.record(z.string(), z.unknown()),
    }),
    response: z.object({
      settings: siteSettingsResponse,
      ok: z.boolean(),
    }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "settings.*");
      let flat: Record<string, string>;
      // True when the mode in this save comes only from the legacy
      // maintenanceMode boolean (no explicit siteMode): such a save
      // must never silently drop Freeze or Under Attack — those modes
      // are only left through the Site Mode switch.
      let modeViaFlagOnly = false;
      if (
        typeof args.settings === "object" &&
        args.settings !== null &&
        ("siteName" in args.settings ||
          "logoUrl" in args.settings ||
          "socialLinks" in args.settings ||
          "maintenanceMode" in args.settings ||
          "siteMode" in args.settings)
      ) {
        // The request schema is an open record (it must not strip the
        // flat keys), so validate the structured shape here — a wrong
        // type used to be a 400 from the union, and must still be one
        // instead of reaching setSetting as null or an object.
        const parsed = siteSettingsInput.safeParse(args.settings);
        if (!parsed.success) {
          throw new Error(
            `Invalid settings: ${parsed.error.issues
              .map((i) => `${i.path.join(".")}: ${i.message}`)
              .join("; ")}.`,
          );
        }
        flat = flattenSettings(parsed.data);
        modeViaFlagOnly =
          parsed.data.siteMode === undefined &&
          parsed.data.maintenanceMode !== undefined;
      } else {
        const record = args.settings as Record<string, string | boolean>;
        const unknown = Object.keys(record).filter(
          (k) => !(SETTING_KEYS as readonly string[]).includes(k),
        );
        if (unknown.length > 0) {
          throw new Error(
            `Unknown setting keys: ${unknown.join(", ")}. Known keys are: ${SETTING_KEYS.join(", ")}.`,
          );
        }
        flat = {};
        modeViaFlagOnly =
          !("site_mode" in record) && "maintenance_mode" in record;
        for (const [key, value] of Object.entries(record)) {
          if (key === "site_mode") {
            if (
              typeof value !== "string" ||
              !["normal", "maintenance", "under_attack", "freeze"].includes(
                value,
              )
            ) {
              throw new Error(
                'site_mode must be one of "normal", "maintenance", "under_attack", "freeze".',
              );
            }
            flat[key] = value;
          } else if (key === "maintenance_mode") {
            if (value !== "1" && value !== "0" && value !== true && value !== false) {
              throw new Error('maintenance_mode must be "1" (on) or "0" (off).');
            }
            flat[key] = value === true || value === "1" ? "1" : "0";
          } else if (typeof value === "boolean") {
            throw new Error(`Setting "${key}" must be a string.`);
          } else if (typeof value !== "string") {
            throw new Error(`Setting "${key}" must be a string.`);
          } else {
            flat[key] = value;
          }
        }
        // Reconcile the pair regardless of the payload's key order:
        // site_mode is the single source of truth and the legacy
        // flag always follows it; a lone maintenance_mode maps onto
        // a mode the same way. Without this, a payload carrying both
        // keys stored whichever came last and could leave the site
        // in "under_attack" with maintenance_mode "1" (or the
        // reverse) — the exact conflict the two controls showed.
        if (flat["site_mode"] !== undefined) {
          flat["maintenance_mode"] =
            flat["site_mode"] === "maintenance" ? "1" : "0";
        } else if (flat["maintenance_mode"] !== undefined) {
          flat["site_mode"] =
            flat["maintenance_mode"] === "1" ? "maintenance" : "normal";
        }
      }
      // H21: a GA4 Measurement ID must look like G-XXXXXXXXXX. A
      // mistyped value used to save silently and then report
      // ga4Configured=true while nothing on the public site could
      // ever load GA4 for it. Reject it with the exact format needed.
      if (
        flat["ga4_id"] !== undefined &&
        flat["ga4_id"].trim() !== "" &&
        !isValidGa4Id(flat["ga4_id"])
      ) {
        throw new Error(
          'GA4 Measurement ID must look like G-XXXXXXXXXX (a "G-" followed by letters and digits). Leave it empty if you do not have one yet — GA4 stays not configured instead of pretending to work.',
        );
      }
      // A lone maintenanceMode save must never silently drop Freeze
      // or Under Attack (see modeViaFlagOnly above): those modes are
      // only left through the Site Mode switch, which refuses the
      // same way.
      if (modeViaFlagOnly) {
        const currentMode = await getSiteMode(ctx);
        if (currentMode === "under_attack" || currentMode === "freeze") {
          throw new Error(
            `The site is in ${currentMode === "freeze" ? "Freeze" : "Under Attack"} mode — a maintenance-mode save cannot change it. Use the Site Mode switch in Admin → Settings → Maintenance to leave ${currentMode === "freeze" ? "Freeze" : "Under Attack"} first.`,
          );
        }
      }
      for (const [key, value] of Object.entries(flat)) {
        await setSetting(ctx, key, value);
      }
      await writeAudit(ctx, actor.id, "admin_save_settings", "settings", null, {
        keys: Object.keys(flat),
      });
      return { settings: structuredSettings(await getAllSettings(ctx)), ok: true };
    },
  }),

  adminSystemHealth: definePortalAction({
    description:
      "System health snapshot from real checks (H20): a live database probe (ok + latency, or the real error — never a hardcoded healthy), live row counts, last feed refresh with its age and a stale flag (stale after 2h without a refresh; the feed refreshes every 15 minutes), the real briefing cron schedule and whether the scheduled send is enabled, and which integrations are configured (booleans only — no secret values are ever returned). Uptime is NOT reported: this runs serverless, where process uptime resets per invocation, so uptimeSeconds is null with a note instead of a fake duration.",
    request: z.object({ ...tokenField }),
    response: z.object({
      ok: z.boolean(),
      status: z.enum(["healthy", "degraded", "error"]),
      checkedAt: z.string(),
      version: z.string().nullable(),
      // The Health page's shape.
      db: z.object({
        ok: z.boolean(),
        latencyMs: z.number().nullable(),
        error: z.string().nullable(),
      }),
      articles: z.object({
        total: z.number(),
        rss: z.number(),
        original: z.number(),
      }),
      subscribers: z.number(),
      lastRefresh: z.string().nullable(),
      lastRefreshAgeMinutes: z.number().nullable(),
      feedStale: z.boolean(),
      r2Configured: z.boolean(),
      resendConfigured: z.boolean(),
      ga4Configured: z.boolean(),
      briefingEnabled: z.boolean(),
      cron: z.object({
        scheduleUtc: z.string(),
        path: z.string(),
        timeDhaka: z.string(),
        briefingEnabled: z.boolean(),
        nextSendAt: z.string(),
        lastBriefingAt: z.string().nullable(),
        lastBriefingRecipients: z.number().nullable(),
      }),
      checks: z.array(
        z.object({
          name: z.string(),
          status: z.enum(["ok", "warning", "error"]),
          detail: z.string(),
        }),
      ),
      // Legacy keys kept for other readers.
      database: z.object({
        articles: z.number(),
        originalArticles: z.number(),
        subscribers: z.number(),
        comments: z.number(),
        pendingContacts: z.number(),
        adminUsers: z.number(),
        lastFeedFetch: z.string().nullable(),
      }),
      integrations: z.object({
        resendApiKeyPresent: z.boolean(),
        vapidPublicKeyPresent: z.boolean(),
        vapidPrivateKeyPresent: z.boolean(),
        r2Configured: z.boolean(),
      }),
      uptimeSeconds: z.number().nullable(),
      uptimeNote: z.string(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "settings.*");
      const db = ctx.db();
      const checks: {
        name: string;
        status: "ok" | "warning" | "error";
        detail: string;
      }[] = [];
      const countTable = async (
        selectCount: Promise<{ n: number }[]>,
      ): Promise<number> => {
        const rows = await selectCount;
        return rows[0]?.n ?? 0;
      };

      // Real database probe: if this fails, the panel must say the
      // database is down — it used to report db.ok=true unconditionally.
      let dbOk = false;
      let dbLatencyMs: number | null = null;
      let dbError: string | null = null;
      let articles = 0;
      let originalArticles = 0;
      let subscribers = 0;
      let comments = 0;
      let pendingContacts = 0;
      let adminUsersCount = 0;
      let lastFeedFetch: string | null = null;
      try {
        const dbStart = Date.now();
        articles = await countTable(
          db.select({ n: sql<number>`count(*)` }).from(schema.articles),
        );
        dbLatencyMs = Date.now() - dbStart;
        dbOk = true;
        originalArticles = await countTable(
          db.select({ n: sql<number>`count(*)` }).from(schema.originalArticles),
        );
        subscribers = await countTable(
          db
            .select({ n: sql<number>`count(*)` })
            .from(schema.newsletterSubscribers),
        );
        comments = await countTable(
          db.select({ n: sql<number>`count(*)` }).from(schema.storyComments),
        );
        pendingContacts = await countTable(
          db
            .select({ n: sql<number>`count(*)` })
            .from(schema.contactMessages)
            .where(eq(schema.contactMessages.status, "new")),
        );
        adminUsersCount = await countTable(
          db.select({ n: sql<number>`count(*)` }).from(schema.adminUsers),
        );
        const feedRows = await db
          .select()
          .from(schema.feedState)
          .where(eq(schema.feedState.id, 1))
          .limit(1);
        lastFeedFetch = iso(feedRows[0]?.lastFetchedAt);
      } catch (err) {
        dbOk = false;
        dbError =
          err instanceof Error ? err.message : "Database query failed.";
      }
      checks.push({
        name: "Database",
        status: dbOk ? "ok" : "error",
        detail: dbOk
          ? `Reachable${dbLatencyMs !== null ? ` (${dbLatencyMs} ms)` : ""}.`
          : `Unreachable: ${dbError ?? "unknown error"}`,
      });

      const lastRefreshMs = lastFeedFetch
        ? Date.now() - new Date(lastFeedFetch).getTime()
        : null;
      const lastRefreshAgeMinutes =
        lastRefreshMs === null ? null : Math.floor(lastRefreshMs / 60000);
      // The feed refreshes every 15 minutes; no refresh for 2 hours
      // means the refresh path is broken, not "healthy".
      const feedStale =
        !dbOk || lastRefreshAgeMinutes === null || lastRefreshAgeMinutes > 120;
      checks.push({
        name: "Feed refresh",
        status: !dbOk
          ? "error"
          : feedStale
            ? "warning"
            : "ok",
        detail:
          lastFeedFetch === null
            ? "No feed refresh recorded yet."
            : feedStale
              ? `Last refresh ${lastRefreshAgeMinutes} minutes ago — stale (expected every 15 minutes).`
              : `Last refresh ${lastRefreshAgeMinutes} minutes ago.`,
      });

      const allSettings = await getAllSettings(ctx);
      const r2Configured =
        envPresent("R2_ACCOUNT_ID") &&
        envPresent("R2_ACCESS_KEY_ID") &&
        envPresent("R2_SECRET_ACCESS_KEY") &&
        envPresent("R2_BUCKET");
      const resendConfigured = envPresent("RESEND_API_KEY");
      const ga4Id = validGa4IdFromSettings(allSettings);
      const ga4Configured = ga4Id !== null;
      const vapidConfigured =
        envPresent("VAPID_PUBLIC_KEY") && envPresent("VAPID_PRIVATE_KEY");
      const enabled = briefingEnabled(allSettings);
      let lastBriefingAt: string | null = null;
      let lastBriefingRecipients: number | null = null;
      if (dbOk) {
        try {
          const sends = await db
            .select()
            .from(schema.briefingSends)
            .orderBy(desc(schema.briefingSends.sentAt))
            .limit(1);
          const last = sends[0];
          if (last) {
            lastBriefingAt = last.sentAt.toISOString();
            lastBriefingRecipients = last.recipients;
          }
        } catch {
          lastBriefingAt = null;
          lastBriefingRecipients = null;
        }
      }
      checks.push({
        name: "Morning Briefing schedule",
        status: enabled ? "ok" : "warning",
        detail: enabled
          ? `Scheduled send enabled — next send ${BRIEFING_TIME_DHAKA} ${BRIEFING_TIMEZONE} (Vercel cron ${BRIEFING_CRON_SCHEDULE_UTC} UTC). Last sent ${lastBriefingAt ?? "never"}.`
          : `Scheduled send is OFF in briefing settings — the daily ${BRIEFING_TIME_DHAKA} send will not go out (manual Send Now still works). Last sent ${lastBriefingAt ?? "never"}.`,
      });
      checks.push({
        name: "Resend (email)",
        status: resendConfigured ? "ok" : "warning",
        detail: resendConfigured
          ? "RESEND_API_KEY is set."
          : "RESEND_API_KEY is not set — contact replies are stored only and the briefing cannot send.",
      });
      checks.push({
        name: "Cloudflare R2 (media)",
        status: r2Configured ? "ok" : "warning",
        detail: r2Configured
          ? "R2 credentials and bucket are set."
          : "R2 is not fully configured — media upload needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET.",
      });
      checks.push({
        name: "GA4 (analytics)",
        status: ga4Configured ? "ok" : "warning",
        detail: ga4Configured
          ? `Measurement ID ${ga4Id} is set and the public site loads the GA4 script for it.`
          : "No valid GA4 Measurement ID is set — save one (G-…) in Settings to enable GA4.",
      });
      checks.push({
        name: "Web Push (VAPID)",
        status: vapidConfigured ? "ok" : "warning",
        detail: vapidConfigured
          ? "VAPID keys are set."
          : "VAPID keys are not set — push notifications are stored, not sent.",
      });

      const status: "healthy" | "degraded" | "error" = !dbOk
        ? "error"
        : feedStale
          ? "degraded"
          : "healthy";
      return {
        ok: dbOk,
        status,
        checkedAt: new Date().toISOString(),
        version: null,
        db: { ok: dbOk, latencyMs: dbLatencyMs, error: dbError },
        articles: {
          total: articles + originalArticles,
          rss: articles,
          original: originalArticles,
        },
        subscribers,
        lastRefresh: lastFeedFetch,
        lastRefreshAgeMinutes,
        feedStale,
        r2Configured,
        resendConfigured,
        ga4Configured,
        briefingEnabled: enabled,
        cron: {
          scheduleUtc: BRIEFING_CRON_SCHEDULE_UTC,
          path: BRIEFING_CRON_PATH,
          timeDhaka: BRIEFING_TIME_DHAKA,
          briefingEnabled: enabled,
          nextSendAt: nextBriefingAt(),
          lastBriefingAt,
          lastBriefingRecipients,
        },
        checks,
        database: {
          articles,
          originalArticles,
          subscribers,
          comments,
          pendingContacts,
          adminUsers: adminUsersCount,
          lastFeedFetch,
        },
        integrations: {
          resendApiKeyPresent: resendConfigured,
          vapidPublicKeyPresent: envPresent("VAPID_PUBLIC_KEY"),
          vapidPrivateKeyPresent: envPresent("VAPID_PRIVATE_KEY"),
          r2Configured,
        },
        uptimeSeconds: null,
        uptimeNote:
          "Serverless deployment — process uptime resets per invocation, so no uptime duration is reported.",
      };
    },
  }),

  adminBackup: definePortalAction({
    description:
      "Exports the portal data as one JSON document (format tbt-admin-backup v1): 26 tables — original articles, categories, tags, pages, menus, media, ads, settings, the RSS story cache, bookmarks, reading history, feed state, translations, bodies, overrides, revisions, assignments, notes, comments, contacts, subscribers, briefing log and push data — so a restore of this file is complete and lossless. Admin users, sessions, login history and audit logs are never exported at all (they carry secrets and audit trails); push subscriptions are exported empty (endpoint + p256dh/auth are push encryption keys that must never leave the server, so a restore only means readers re-opt-in); and any secret-looking admin_settings key is stripped. The export is returned as a JSON string for download; no file is written to disk.",
    request: z.object({ ...tokenField }),
    response: z.object({
      exportedAt: z.string(),
      formatVersion: z.number(),
      tables: z.record(z.string(), z.number()),
      data: z.string(),
      // H22: what was deliberately left out, so the panel can say so.
      excludedTables: z.array(z.string()),
      secretsStripped: z.boolean(),
    }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "backup.*");
      const db = ctx.db();
      const tables: Record<string, unknown[]> = {};
      // The export holds exactly the tables adminRestore accepts:
      // exporting a table that cannot be restored made every backup
      // unrestorable (the restore rejected the file for containing
      // it). Admin users, sessions, login history and audit logs are
      // deliberately absent — they carry secrets and audit trails
      // that must never be re-imported.
      tables["articles"] = await db.select().from(schema.articles);
      tables["bookmarks"] = await db.select().from(schema.bookmarks);
      tables["read_history"] = await db.select().from(schema.readHistory);
      tables["feed_state"] = await db.select().from(schema.feedState);
      tables["feed_status"] = await db.select().from(schema.feedStatus);
      tables["article_bodies"] = await db
        .select()
        .from(schema.articleBodies);
      tables["article_translations"] = await db
        .select()
        .from(schema.articleTranslations);
      tables["original_articles"] = await db
        .select()
        .from(schema.originalArticles);
      tables["article_revisions"] = await db
        .select()
        .from(schema.articleRevisions);
      tables["article_overrides"] = await db
        .select()
        .from(schema.articleOverrides);
      tables["categories"] = await db.select().from(schema.categories);
      tables["tags"] = await db.select().from(schema.tags);
      tables["original_article_tags"] = await db
        .select()
        .from(schema.originalArticleTags);
      tables["site_pages"] = await db.select().from(schema.sitePages);
      tables["menus"] = await db.select().from(schema.menus);
      tables["media_items"] = await db.select().from(schema.mediaItems);
      tables["ads"] = await db.select().from(schema.ads);
      tables["push_notifications"] = await db
        .select()
        .from(schema.pushNotifications);
      // H22: push_subscriptions are NEVER exported — endpoint +
      // p256dh/auth are the encryption keys for a reader's browser
      // push endpoint (RFC 8291). Anyone holding a backup with them
      // could send push messages as the site. Subscriptions are
      // re-registered by readers' browsers; losing them in a restore
      // only means readers re-opt-in. (Previously the full rows,
      // keys included, were exported.)
      tables["push_subscriptions"] = [];
      // H22: admin_settings are exported, but any secret-looking key
      // is stripped (defence in depth — today no secret lives in
      // settings, since VAPID / Resend / R2 keys are env vars, but a
      // future setting must never leak into a backup file).
      tables["admin_settings"] = (await db.select().from(schema.adminSettings))
        .filter((r) => !isSecretSettingKey(r.key))
        .map((r) => ({ key: r.key, value: r.value, updatedAt: r.updatedAt }));
      tables["story_assignments"] = await db
        .select()
        .from(schema.storyAssignments);
      tables["story_notes"] = await db.select().from(schema.storyNotes);
      tables["contact_messages"] = await db
        .select()
        .from(schema.contactMessages);
      tables["story_comments"] = await db
        .select()
        .from(schema.storyComments);
      tables["newsletter_subscribers"] = await db
        .select()
        .from(schema.newsletterSubscribers);
      tables["briefing_sends"] = await db
        .select()
        .from(schema.briefingSends);
      const counts: Record<string, number> = {};
      for (const [name, rows] of Object.entries(tables)) {
        counts[name] = rows.length;
      }
      const exportedAt = new Date();
      const data = JSON.stringify(
        {
          format: "tbt-admin-backup",
          version: 1,
          exportedAt: exportedAt.toISOString(),
          tables,
        },
        (_key, value: unknown) =>
          value instanceof Date ? value.toISOString() : value,
      );
      await writeAudit(ctx, actor.id, "admin_backup", null, null, {
        tables: counts,
        excludedTables: ["admin_users", "admin_sessions", "admin_login_history", "admin_audit_logs", "push_subscriptions"],
      });
      return {
        exportedAt: exportedAt.toISOString(),
        formatVersion: 1,
        tables: counts,
        data,
        excludedTables: ["admin_users", "admin_sessions", "admin_login_history", "admin_audit_logs", "push_subscriptions"],
        secretsStripped: true,
      };
    },
  }),

  adminRestore: definePortalAction({
    description:
      "Restores a tbt-admin-backup v1 JSON export. Every table adminBackup exports is imported, losslessly: rows are upserted by their unique key (slug / name / key / URL) and every field is restored — original articles keep their original status (published stays published) and their featured/breaking flags, categories keep their Bangla names and parents, menus keep their location, media keep their folders, ads keep their placement fields and counters, and tag links, revisions, overrides, bodies, translations, bookmarks, history, comments, assignments, notes, contacts, subscribers, briefing log and push data all come back. Explicit ids are never reused, so a restore can never overwrite an unrelated row; backup ids are remapped to the live rows they land on, so links between tables survive. Admin users, sessions, login history and audit logs are never imported (they carry secrets and audit trails) — a backup containing them has those tables skipped and listed, not rejected, so backups exported before this fix still restore. A file with a table that is neither restorable nor one of those known tables is rejected. A file whose restorable rows contain a secret-looking field (password hash, TOTP secret, recovery code, token hash, push key, API key) is refused outright, before anything is imported.",
    request: z.object({
      ...tokenField,
      // The Backup page sends the parsed JSON object; a raw string
      // still works.
      data: z.union([
        z.string().min(1, "Paste or upload a backup JSON document.").max(50_000_000),
        z.record(z.string(), z.unknown()),
      ]),
    }),
    response: z.object({
      imported: z.record(z.string(), z.number()),
      skipped: z.array(z.string()),
      // The Backup page reads `restored` + `ok`.
      restored: z.record(z.string(), z.number()),
      ok: z.boolean(),
    }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "backup.*");
      let parsed: unknown;
      if (typeof args.data === "string") {
        try {
          parsed = JSON.parse(args.data) as unknown;
        } catch {
          throw new Error("The backup is not valid JSON.");
        }
      } else {
        parsed = args.data;
      }
      const backup = z
        .object({
          format: z.string(),
          version: z.number(),
          tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
        })
        .parse(parsed);
      if (backup.format !== "tbt-admin-backup" || backup.version !== 1) {
        throw new Error(
          "Not a The Bangladesh Times admin backup (expected format tbt-admin-backup, version 1).",
        );
      }
      const rejected = Object.keys(backup.tables).filter(
        (t) =>
          !(RESTORABLE_TABLES as readonly string[]).includes(t) &&
          !(NEVER_RESTORABLE_TABLES as readonly string[]).includes(t),
      );
      // A table that is neither restorable nor one of the known
      // admin tables is rejected outright: the file cannot be
      // trusted. The known admin tables (users, sessions, login
      // history, audit logs) are skipped and listed below instead —
      // backups exported before this fix contain them, and the file
      // must still restore. A secret-bearing table is still refused
      // outright below, before anything is written.
      if (rejected.length > 0) {
        throw new Error(
          `This backup contains tables that cannot be restored: ${rejected.join(", ")}. Only ${RESTORABLE_TABLES.join(", ")} can be imported.`,
        );
      }
      // Refuse any file carrying secrets in a restorable table's rows
      // (F-75.4): password hashes, TOTP secrets, recovery codes,
      // token hashes, push keys, API keys. The check runs before any
      // row is imported.
      // push_subscriptions is exempt: its p256dh is public-key
      // material — the browser sends it in the clear, and it is
      // useless without the VAPID private key, which backups never
      // contain. Without the exemption every pre-H22 backup holding
      // push rows was refused in full, although the restore loop
      // below is written to import them.
      for (const table of RESTORABLE_TABLES as readonly string[]) {
        if (table === "push_subscriptions") continue;
        for (const row of backup.tables[table] ?? []) {
          for (const key of Object.keys(row)) {
            if (SECRET_KEY_RE.test(key)) {
              throw new Error(
                `This backup is refused: table "${table}" contains a secret-looking field ("${key}"). Backups must never contain secrets — export a fresh backup from the panel instead.`,
              );
            }
          }
        }
      }
      // Tables that are never imported (admin users, sessions, login
      // history, audit logs — secrets and audit trails) are skipped
      // and listed, not rejected: backups exported before this fix
      // contain them, and the file must still restore. Their rows are
      // never read past this point, so no secret can leak in.
      const skipped: string[] = Object.keys(backup.tables)
        .filter((t) =>
          (NEVER_RESTORABLE_TABLES as readonly string[]).includes(t),
        )
        .map((t) => `${t}: never imported (accounts, sessions or audit data) — skipped`);
      const db = ctx.db();
      const imported: Record<string, number> = {};
      const bump = (table: string) => {
        imported[table] = (imported[table] ?? 0) + 1;
      };
      const toDate = (value: unknown): Date | null => {
        if (typeof value === "string" && value) {
          const d = new Date(value);
          return Number.isNaN(d.getTime()) ? null : d;
        }
        return null;
      };
      const toStr = (value: unknown): string | null =>
        typeof value === "string" ? value : null;

      const adminIds = new Set(
        (await db.select({ id: schema.adminUsers.id }).from(schema.adminUsers)).map(
          (r) => r.id,
        ),
      );

      // Backup ids are never reused: every table below remaps the
      // backup's ids to the live rows its rows land on, so links
      // between tables (tag links, revisions, overrides, bodies,
      // comments, ...) survive the restore.
      const backupArticleIdToLiveId = new Map<number, number>();
      const backupTagIdToLiveId = new Map<number, number>();
      const backupCategoryIdToLiveId = new Map<number, number>();
      const backupCommentIdToLiveId = new Map<number, number>();

      // Original articles, upserted by slug. linkedId is resolved in
      // a second pass: the backup's ids are never reused, so a link
      // only survives when the target was imported in this same run.
      const originalRows = backup.tables["original_articles"] ?? [];
      const backupIdToLiveId = new Map<number, number>();
      const pendingLinks: { liveId: number; backupLinkedId: number }[] = [];
      for (const raw of originalRows) {
        const row = originalArticleRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`original_articles: invalid row (slug ${toStr(raw["slug"]) ?? "?"})`);
          continue;
        }
        const v = row.data;
        const authorId =
          v.authorId !== null && adminIds.has(v.authorId) ? v.authorId : null;
        // The status comes back exactly as backed up — published
        // stays published, scheduled stays scheduled, trashed stays
        // trashed — and the editorial flags come back with it. The
        // old restore dropped featured/breaking (and defaulted the
        // status to draft whenever the row failed validation).
        const values = {
          title: v.title,
          summary: v.summary ?? "",
          body: v.body ?? "",
          section: v.section,
          language: v.language ?? "en",
          status: v.status ?? "draft",
          authorId,
          authorName: v.authorName ?? null,
          imageUrl: v.imageUrl ?? null,
          seoTitle: v.seoTitle ?? null,
          seoDescription: v.seoDescription ?? null,
          featured: v.featured ?? 0,
          breaking: v.breaking ?? 0,
          scheduledAt: toDate(v.scheduledAt),
          publishedAt: toDate(v.publishedAt),
          views: v.views ?? 0,
          updatedAt: new Date(),
        };
        const createdAt = toDate(v.createdAt);
        const existing = await db
          .select({ id: schema.originalArticles.id })
          .from(schema.originalArticles)
          .where(eq(schema.originalArticles.slug, v.slug))
          .limit(1);
        let liveId: number;
        if (existing[0]) {
          liveId = existing[0].id;
          await db
            .update(schema.originalArticles)
            .set(values)
            .where(eq(schema.originalArticles.id, liveId));
        } else {
          const inserted = await db
            .insert(schema.originalArticles)
            .values({
              ...values,
              slug: v.slug,
              ...(createdAt ? { createdAt } : {}),
            })
            .returning({ id: schema.originalArticles.id });
          const created = inserted[0];
          if (!created) {
            skipped.push(`original_articles: could not import slug ${v.slug}`);
            continue;
          }
          liveId = created.id;
        }
        if (v.id !== null) backupIdToLiveId.set(v.id, liveId);
        if (v.linkedId !== null) {
          pendingLinks.push({ liveId, backupLinkedId: v.linkedId });
        }
        bump("original_articles");
      }
      for (const link of pendingLinks) {
        const target = backupIdToLiveId.get(link.backupLinkedId);
        if (target === undefined) continue;
        await db
          .update(schema.originalArticles)
          .set({ linkedId: target })
          .where(eq(schema.originalArticles.id, link.liveId));
      }

      // RSS story cache, upserted by URL (the cache is keyed on it).
      // Restoring the cache is what lets overrides, bodies,
      // translations, bookmarks and history below remap onto the
      // right stories instead of being dropped; a story that aged
      // out of the live cache comes back too. The cache rebuilds
      // from feeds on its own, so a row that fails validation here
      // is skipped, never fatal.
      for (const raw of backup.tables["articles"] ?? []) {
        const row = rssArticleRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`articles: invalid row (url ${toStr(raw["url"]) ?? "?"})`);
          continue;
        }
        const v = row.data;
        const publishedAt = toDate(v.publishedAt);
        const fetchedAt = toDate(v.fetchedAt);
        if (!publishedAt) {
          skipped.push(`articles: invalid row (url ${v.url} — no published_at)`);
          continue;
        }
        const values = {
          title: v.title,
          description: v.description ?? "",
          source: v.source,
          section: v.section,
          language: v.language ?? "en",
          author: v.author ?? null,
          imageUrl: v.imageUrl ?? null,
          topic: v.topic ?? null,
          views: v.views ?? 0,
          publishedAt,
          fetchedAt: fetchedAt ?? new Date(),
        };
        const existing = await db
          .select({ id: schema.articles.id })
          .from(schema.articles)
          .where(eq(schema.articles.url, v.url))
          .limit(1);
        let liveId: number;
        if (existing[0]) {
          liveId = existing[0].id;
          await db
            .update(schema.articles)
            .set(values)
            .where(eq(schema.articles.id, liveId));
        } else {
          const inserted = await db
            .insert(schema.articles)
            .values({ ...values, url: v.url })
            .returning({ id: schema.articles.id });
          const created = inserted[0];
          if (!created) {
            skipped.push(`articles: could not import url ${v.url}`);
            continue;
          }
          liveId = created.id;
        }
        if (v.id !== null) backupArticleIdToLiveId.set(v.id, liveId);
        bump("articles");
      }

      // Categories, upserted by slug. parentId is a backup id, so it
      // is resolved in a second pass against the map built here — the
      // old restore stored the backup id verbatim, which could point
      // at a different live category (or none).
      const pendingParents: { liveId: number; backupParentId: number | null }[] = [];
      for (const raw of backup.tables["categories"] ?? []) {
        const row = categoryRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`categories: invalid row (slug ${toStr(raw["slug"]) ?? "?"})`);
          continue;
        }
        const v = row.data;
        const existing = await db
          .select({ id: schema.categories.id })
          .from(schema.categories)
          .where(eq(schema.categories.slug, v.slug))
          .limit(1);
        const values = {
          name: v.name,
          description: v.description ?? null,
          nameBn: v.nameBn ?? null,
          sortOrder: v.sortOrder ?? 0,
        };
        let liveId: number;
        if (existing[0]) {
          liveId = existing[0].id;
          // Parent is set in the second pass below; leaving it out
          // here keeps the live row's parent until then.
          await db
            .update(schema.categories)
            .set(values)
            .where(eq(schema.categories.id, liveId));
        } else {
          const inserted = await db
            .insert(schema.categories)
            .values({ ...values, slug: v.slug, parentId: null })
            .returning({ id: schema.categories.id });
          const created = inserted[0];
          if (!created) {
            skipped.push(`categories: could not import slug ${v.slug}`);
            continue;
          }
          liveId = created.id;
        }
        if (v.id !== null) backupCategoryIdToLiveId.set(v.id, liveId);
        pendingParents.push({ liveId, backupParentId: v.parentId ?? null });
        bump("categories");
      }
      for (const link of pendingParents) {
        if (link.backupParentId === null) {
          await db
            .update(schema.categories)
            .set({ parentId: null })
            .where(eq(schema.categories.id, link.liveId));
          continue;
        }
        const target = backupCategoryIdToLiveId.get(link.backupParentId);
        if (target === undefined) {
          skipped.push(
            `categories: parent ${link.backupParentId} not found for category ${link.liveId} — parent left unchanged`,
          );
          continue;
        }
        await db
          .update(schema.categories)
          .set({ parentId: target })
          .where(eq(schema.categories.id, link.liveId));
      }

      for (const raw of backup.tables["tags"] ?? []) {
        const row = tagRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`tags: invalid row (slug ${toStr(raw["slug"]) ?? "?"})`);
          continue;
        }
        const v = row.data;
        const existing = await db
          .select({ id: schema.tags.id })
          .from(schema.tags)
          .where(eq(schema.tags.slug, v.slug))
          .limit(1);
        let liveId: number;
        if (existing[0]) {
          liveId = existing[0].id;
          await db
            .update(schema.tags)
            .set({ name: v.name })
            .where(eq(schema.tags.id, liveId));
        } else {
          const inserted = await db
            .insert(schema.tags)
            .values({ name: v.name, slug: v.slug })
            .returning({ id: schema.tags.id });
          const created = inserted[0];
          if (!created) {
            skipped.push(`tags: could not import slug ${v.slug}`);
            continue;
          }
          liveId = created.id;
        }
        if (v.id !== null) backupTagIdToLiveId.set(v.id, liveId);
        bump("tags");
      }

      // Original↔tag links. The old restore never imported this
      // table at all, so every restored article lost its tags.
      for (const raw of backup.tables["original_article_tags"] ?? []) {
        const row = originalArticleTagRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`original_article_tags: invalid row`);
          continue;
        }
        const v = row.data;
        const liveArticle = backupIdToLiveId.get(v.articleId);
        const liveTag = backupTagIdToLiveId.get(v.tagId);
        if (liveArticle === undefined || liveTag === undefined) {
          skipped.push(
            `original_article_tags: article ${v.articleId} or tag ${v.tagId} not restored — link skipped`,
          );
          continue;
        }
        await db
          .insert(schema.originalArticleTags)
          .values({ articleId: liveArticle, tagId: liveTag })
          .onConflictDoNothing();
        bump("original_article_tags");
      }

      for (const raw of backup.tables["site_pages"] ?? []) {
        const row = sitePageRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`site_pages: invalid row (slug ${toStr(raw["slug"]) ?? "?"})`);
          continue;
        }
        const v = row.data;
        const existing = await db
          .select({ id: schema.sitePages.id })
          .from(schema.sitePages)
          .where(eq(schema.sitePages.slug, v.slug))
          .limit(1);
        const values = {
          title: v.title,
          body: v.body ?? "",
          status: v.status ?? "draft",
          updatedAt: new Date(),
        };
        if (existing[0]) {
          await db
            .update(schema.sitePages)
            .set(values)
            .where(eq(schema.sitePages.id, existing[0].id));
        } else {
          await db
            .insert(schema.sitePages)
            .values({ ...values, slug: v.slug });
        }
        bump("site_pages");
      }

      for (const raw of backup.tables["menus"] ?? []) {
        const row = menuRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`menus: invalid row (name ${toStr(raw["name"]) ?? "?"})`);
          continue;
        }
        const v = row.data;
        const itemsJson =
          typeof v.items === "string" ? v.items : JSON.stringify(v.items ?? []);
        const existing = await db
          .select({ id: schema.menus.id })
          .from(schema.menus)
          .where(eq(schema.menus.name, v.name))
          .limit(1);
        if (existing[0]) {
          await db
            .update(schema.menus)
            .set({
              items: itemsJson,
              location: v.location ?? "header",
              updatedAt: new Date(),
            })
            .where(eq(schema.menus.id, existing[0].id));
        } else {
          await db
            .insert(schema.menus)
            .values({
              name: v.name,
              location: v.location ?? "header",
              items: itemsJson,
            });
        }
        bump("menus");
      }

      for (const raw of backup.tables["media_items"] ?? []) {
        const row = mediaRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`media_items: invalid row (url ${toStr(raw["url"]) ?? "?"})`);
          continue;
        }
        const v = row.data;
        const existing = await db
          .select({ id: schema.mediaItems.id })
          .from(schema.mediaItems)
          .where(eq(schema.mediaItems.url, v.url))
          .limit(1);
        const values = {
          filename: v.filename,
          mimeType: v.mimeType ?? null,
          size: v.size ?? null,
          altText: v.altText ?? null,
          folder: v.folder ?? null,
          uploadedBy:
            v.uploadedBy !== null &&
            v.uploadedBy !== undefined &&
            adminIds.has(v.uploadedBy)
              ? v.uploadedBy
              : null,
        };
        if (existing[0]) {
          await db
            .update(schema.mediaItems)
            .set(values)
            .where(eq(schema.mediaItems.id, existing[0].id));
        } else {
          await db
            .insert(schema.mediaItems)
            .values({ ...values, url: v.url });
        }
        bump("media_items");
      }

      for (const raw of backup.tables["ads"] ?? []) {
        const row = adRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`ads: invalid row (name ${toStr(raw["name"]) ?? "?"})`);
          continue;
        }
        const v = row.data;
        const existing = await db
          .select({ id: schema.ads.id })
          .from(schema.ads)
          .where(
            and(eq(schema.ads.name, v.name), eq(schema.ads.slot, v.slot)),
          )
          .limit(1);
        const values = {
          code: v.code ?? "",
          active: v.active === false ? 0 : 1,
          imageUrl: v.imageUrl ?? null,
          targetUrl: v.targetUrl ?? null,
          startsAt: toDate(v.startsAt),
          endsAt: toDate(v.endsAt),
          impressions: v.impressions ?? 0,
          clicks: v.clicks ?? 0,
          updatedAt: new Date(),
        };
        if (existing[0]) {
          await db
            .update(schema.ads)
            .set(values)
            .where(eq(schema.ads.id, existing[0].id));
        } else {
          await db.insert(schema.ads).values({
            name: v.name,
            slot: v.slot,
            code: values.code,
            active: values.active,
            imageUrl: values.imageUrl,
            targetUrl: values.targetUrl,
            startsAt: values.startsAt,
            endsAt: values.endsAt,
            impressions: values.impressions,
            clicks: values.clicks,
          });
        }
        bump("ads");
      }

      for (const raw of backup.tables["admin_settings"] ?? []) {
        const row = adminSettingRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`admin_settings: invalid row (key ${toStr(raw["key"]) ?? "?"})`);
          continue;
        }
        const v = row.data;
        if (!(SETTING_KEYS as readonly string[]).includes(v.key)) {
          skipped.push(`admin_settings: unknown key ${v.key} (not restored)`);
          continue;
        }
        await db
          .insert(schema.adminSettings)
          .values({ key: v.key, value: v.value, updatedAt: new Date() })
          .onConflictDoUpdate({
            target: schema.adminSettings.key,
            set: { value: v.value, updatedAt: new Date() },
          });
        bump("admin_settings");
      }

      // Full-text bodies fetched from publisher pages (one row per
      // article and language). The backup's article ids are remapped
      // to the live rows; a body whose story was not restored is
      // skipped with a note.
      for (const raw of backup.tables["article_bodies"] ?? []) {
        const row = articleBodyRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`article_bodies: invalid row`);
          continue;
        }
        const v = row.data;
        const liveArticle = backupArticleIdToLiveId.get(v.articleId);
        if (liveArticle === undefined) {
          skipped.push(
            `article_bodies: article ${v.articleId} not restored — body skipped`,
          );
          continue;
        }
        const fetchedAt = toDate(v.fetchedAt);
        await db
          .insert(schema.articleBodies)
          .values({
            articleId: liveArticle,
            lang: v.lang,
            paragraphs: v.paragraphs ?? "[]",
            status: v.status ?? "ok",
            fetchedAt: fetchedAt ?? new Date(),
          })
          .onConflictDoUpdate({
            target: [
              schema.articleBodies.articleId,
              schema.articleBodies.lang,
            ],
            set: {
              paragraphs: v.paragraphs ?? "[]",
              status: v.status ?? "ok",
              fetchedAt: fetchedAt ?? new Date(),
            },
          });
        bump("article_bodies");
      }

      for (const raw of backup.tables["article_translations"] ?? []) {
        const row = articleTranslationRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`article_translations: invalid row`);
          continue;
        }
        const v = row.data;
        const liveArticle = backupArticleIdToLiveId.get(v.articleId);
        if (liveArticle === undefined) {
          skipped.push(
            `article_translations: article ${v.articleId} not restored — translation skipped`,
          );
          continue;
        }
        await db
          .insert(schema.articleTranslations)
          .values({
            articleId: liveArticle,
            lang: v.lang,
            title: v.title,
            description: v.description ?? "",
            topic: v.topic ?? null,
          })
          .onConflictDoUpdate({
            target: [
              schema.articleTranslations.articleId,
              schema.articleTranslations.lang,
            ],
            set: {
              title: v.title,
              description: v.description ?? "",
              topic: v.topic ?? null,
            },
          });
        bump("article_translations");
      }

      // Per-story admin flags (hidden / featured / breaking /
      // archived). The old restore never imported these, so a
      // restored story lost its flags — a hidden story came back
      // visible, a breaking story lost its banner.
      for (const raw of backup.tables["article_overrides"] ?? []) {
        const row = articleOverrideRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`article_overrides: invalid row`);
          continue;
        }
        const v = row.data;
        const liveArticle = backupArticleIdToLiveId.get(v.articleId);
        if (liveArticle === undefined) {
          skipped.push(
            `article_overrides: article ${v.articleId} not restored — flags skipped`,
          );
          continue;
        }
        await db
          .insert(schema.articleOverrides)
          .values({
            articleId: liveArticle,
            hidden: v.hidden ?? 0,
            featured: v.featured ?? 0,
            breaking: v.breaking ?? 0,
            archived: v.archived ?? 0,
            updatedBy:
              v.updatedBy !== null &&
              v.updatedBy !== undefined &&
              adminIds.has(v.updatedBy)
                ? v.updatedBy
                : null,
          })
          .onConflictDoUpdate({
            target: schema.articleOverrides.articleId,
            set: {
              hidden: v.hidden ?? 0,
              featured: v.featured ?? 0,
              breaking: v.breaking ?? 0,
              archived: v.archived ?? 0,
              updatedBy:
                v.updatedBy !== null &&
                v.updatedBy !== undefined &&
                adminIds.has(v.updatedBy)
                  ? v.updatedBy
                  : null,
            },
          });
        bump("article_overrides");
      }

      // Revision snapshots of original articles. The backup's
      // article ids are remapped to the live originals.
      for (const raw of backup.tables["article_revisions"] ?? []) {
        const row = articleRevisionRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`article_revisions: invalid row`);
          continue;
        }
        const v = row.data;
        const liveArticle = backupIdToLiveId.get(v.articleId);
        if (liveArticle === undefined) {
          skipped.push(
            `article_revisions: article ${v.articleId} not restored — revision skipped`,
          );
          continue;
        }
        const createdAt = toDate(v.createdAt);
        const dupe = await db
          .select({ id: schema.articleRevisions.id })
          .from(schema.articleRevisions)
          .where(
            and(
              eq(schema.articleRevisions.articleId, liveArticle),
              eq(schema.articleRevisions.title, v.title),
              eq(schema.articleRevisions.body, v.body ?? ""),
              createdAt
                ? eq(schema.articleRevisions.createdAt, createdAt)
                : sql`1 = 0`,
            ),
          )
          .limit(1);
        if (dupe[0]) continue;
        await db.insert(schema.articleRevisions).values({
          articleId: liveArticle,
          title: v.title,
          summary: v.summary ?? "",
          body: v.body ?? "",
          note: v.note ?? null,
          changedBy:
            v.changedBy !== null &&
            v.changedBy !== undefined &&
            adminIds.has(v.changedBy)
              ? v.changedBy
              : null,
          ...(createdAt ? { createdAt } : {}),
        });
        bump("article_revisions");
      }

      // Saved stories and reading history. Both point at RSS rows,
      // so the backup article ids are remapped first.
      for (const raw of backup.tables["bookmarks"] ?? []) {
        const row = bookmarkRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`bookmarks: invalid row`);
          continue;
        }
        const v = row.data;
        const liveArticle = backupArticleIdToLiveId.get(v.articleId);
        if (liveArticle === undefined) {
          skipped.push(
            `bookmarks: article ${v.articleId} not restored — bookmark skipped`,
          );
          continue;
        }
        const createdAt = toDate(v.createdAt);
        // C4 (Batch C): restores are per-reader too — the dupe
        // check and the insert both scope to the row's clientId
        // (old backups carry none, so they restore under the
        // legacy sentinel and are never served to any reader).
        const rowClientId = v.clientId ?? schema.LEGACY_CLIENT_ID;
        const dupe = await db
          .select({ id: schema.bookmarks.id })
          .from(schema.bookmarks)
          .where(
            and(
              eq(schema.bookmarks.articleId, liveArticle),
              eq(schema.bookmarks.clientId, rowClientId),
            ),
          )
          .limit(1);
        if (dupe[0]) continue;
        await db.insert(schema.bookmarks).values({
          articleId: liveArticle,
          clientId: rowClientId,
          ...(createdAt ? { createdAt } : {}),
        });
        bump("bookmarks");
      }

      for (const raw of backup.tables["read_history"] ?? []) {
        const row = readHistoryRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`read_history: invalid row`);
          continue;
        }
        const v = row.data;
        const liveArticle = backupArticleIdToLiveId.get(v.articleId);
        if (liveArticle === undefined) {
          skipped.push(
            `read_history: article ${v.articleId} not restored — entry skipped`,
          );
          continue;
        }
        const readAt = toDate(v.readAt);
        await db
          .insert(schema.readHistory)
          .values({
            articleId: liveArticle,
            // C4 (Batch C): per-reader history — old backups carry
            // no clientId, so they restore under the legacy sentinel
            // and are never served to any reader.
            clientId: v.clientId ?? schema.LEGACY_CLIENT_ID,
            readAt: readAt ?? new Date(),
          })
          .onConflictDoUpdate({
            target: [
              schema.readHistory.clientId,
              schema.readHistory.articleId,
            ],
            set: { readAt: readAt ?? new Date() },
          });
        bump("read_history");
      }

      // Feed bookkeeping: the single feed_state row and one
      // feed_status row per feed URL.
      for (const raw of backup.tables["feed_state"] ?? []) {
        const row = feedStateRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`feed_state: invalid row`);
          continue;
        }
        const v = row.data;
        await db
          .insert(schema.feedState)
          .values({
            id: v.id,
            lastFetchedAt: toDate(v.lastFetchedAt),
          })
          .onConflictDoUpdate({
            target: schema.feedState.id,
            set: { lastFetchedAt: toDate(v.lastFetchedAt) },
          });
        bump("feed_state");
      }

      for (const raw of backup.tables["feed_status"] ?? []) {
        const row = feedStatusRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`feed_status: invalid row`);
          continue;
        }
        const v = row.data;
        await db
          .insert(schema.feedStatus)
          .values({
            url: v.url,
            source: v.source,
            lastSuccessAt: toDate(v.lastSuccessAt),
            lastError: v.lastError ?? null,
            lastErrorAt: toDate(v.lastErrorAt),
            lastCount: v.lastCount ?? 0,
          })
          .onConflictDoUpdate({
            target: schema.feedStatus.url,
            set: {
              source: v.source,
              lastSuccessAt: toDate(v.lastSuccessAt),
              lastError: v.lastError ?? null,
              lastErrorAt: toDate(v.lastErrorAt),
              lastCount: v.lastCount ?? 0,
            },
          });
        bump("feed_status");
      }

      // Editorial assignments and internal notes on RSS stories.
      for (const raw of backup.tables["story_assignments"] ?? []) {
        const row = storyAssignmentRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`story_assignments: invalid row`);
          continue;
        }
        const v = row.data;
        const liveArticle = backupArticleIdToLiveId.get(v.articleId);
        if (liveArticle === undefined || !adminIds.has(v.assigneeId)) {
          skipped.push(
            `story_assignments: article ${v.articleId} or assignee ${v.assigneeId} not found — assignment skipped`,
          );
          continue;
        }
        const createdAt = toDate(v.createdAt);
        const dupe = await db
          .select({ id: schema.storyAssignments.id })
          .from(schema.storyAssignments)
          .where(
            and(
              eq(schema.storyAssignments.articleId, liveArticle),
              eq(schema.storyAssignments.assigneeId, v.assigneeId),
              createdAt
                ? eq(schema.storyAssignments.createdAt, createdAt)
                : sql`1 = 0`,
            ),
          )
          .limit(1);
        if (dupe[0]) continue;
        await db.insert(schema.storyAssignments).values({
          articleId: liveArticle,
          assigneeId: v.assigneeId,
          assignedBy:
            v.assignedBy !== null &&
            v.assignedBy !== undefined &&
            adminIds.has(v.assignedBy)
              ? v.assignedBy
              : null,
          status: v.status ?? "assigned",
          note: v.note ?? null,
          ...(createdAt ? { createdAt } : {}),
        });
        bump("story_assignments");
      }

      for (const raw of backup.tables["story_notes"] ?? []) {
        const row = storyNoteRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`story_notes: invalid row`);
          continue;
        }
        const v = row.data;
        const liveArticle = backupArticleIdToLiveId.get(v.articleId);
        if (liveArticle === undefined) {
          skipped.push(
            `story_notes: article ${v.articleId} not restored — note skipped`,
          );
          continue;
        }
        const createdAt = toDate(v.createdAt);
        const dupe = await db
          .select({ id: schema.storyNotes.id })
          .from(schema.storyNotes)
          .where(
            and(
              eq(schema.storyNotes.articleId, liveArticle),
              eq(schema.storyNotes.body, v.body),
              createdAt
                ? eq(schema.storyNotes.createdAt, createdAt)
                : sql`1 = 0`,
            ),
          )
          .limit(1);
        if (dupe[0]) continue;
        await db.insert(schema.storyNotes).values({
          articleId: liveArticle,
          authorId:
            v.authorId !== null &&
            v.authorId !== undefined &&
            adminIds.has(v.authorId)
              ? v.authorId
              : null,
          body: v.body,
          ...(createdAt ? { createdAt } : {}),
        });
        bump("story_notes");
      }

      // Guest comments. parentId is a backup comment id, resolved in
      // a second pass against the map built here, like linkedId
      // above; a reply whose parent was not restored stays
      // top-level rather than pointing at a wrong comment.
      const pendingCommentParents: { liveId: number; backupParentId: number }[] = [];
      for (const raw of backup.tables["story_comments"] ?? []) {
        const row = storyCommentRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`story_comments: invalid row`);
          continue;
        }
        const v = row.data;
        const liveArticle = backupArticleIdToLiveId.get(v.articleId);
        if (liveArticle === undefined) {
          skipped.push(
            `story_comments: article ${v.articleId} not restored — comment skipped`,
          );
          continue;
        }
        const createdAt = toDate(v.createdAt);
        const dupe = await db
          .select({ id: schema.storyComments.id })
          .from(schema.storyComments)
          .where(
            and(
              eq(schema.storyComments.articleId, liveArticle),
              eq(schema.storyComments.authorName, v.authorName),
              eq(schema.storyComments.body, v.body),
              createdAt
                ? eq(schema.storyComments.createdAt, createdAt)
                : sql`1 = 0`,
            ),
          )
          .limit(1);
        if (dupe[0]) {
          if (v.id !== null) backupCommentIdToLiveId.set(v.id, dupe[0].id);
          continue;
        }
        const inserted = await db
          .insert(schema.storyComments)
          .values({
            articleId: liveArticle,
            parentId: null,
            authorName: v.authorName,
            authorEmail: v.authorEmail ?? null,
            body: v.body,
            clientId: v.clientId,
            status: v.status ?? "visible",
            ...(createdAt ? { createdAt } : {}),
          })
          .returning({ id: schema.storyComments.id });
        const created = inserted[0];
        if (!created) {
          skipped.push(`story_comments: could not import comment`);
          continue;
        }
        if (v.id !== null) backupCommentIdToLiveId.set(v.id, created.id);
        if (v.parentId !== null && v.parentId !== undefined) {
          pendingCommentParents.push({ liveId: created.id, backupParentId: v.parentId });
        }
        bump("story_comments");
      }
      for (const link of pendingCommentParents) {
        const target = backupCommentIdToLiveId.get(link.backupParentId);
        if (target === undefined) continue;
        await db
          .update(schema.storyComments)
          .set({ parentId: target })
          .where(eq(schema.storyComments.id, link.liveId));
      }

      // Contact-form messages. No unique key exists, so a re-restore
      // dedupes on the full content instead of duplicating rows.
      for (const raw of backup.tables["contact_messages"] ?? []) {
        const row = contactMessageRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`contact_messages: invalid row`);
          continue;
        }
        const v = row.data;
        const createdAt = toDate(v.createdAt);
        const dupe = await db
          .select({ id: schema.contactMessages.id })
          .from(schema.contactMessages)
          .where(
            and(
              eq(schema.contactMessages.name, v.name),
              eq(schema.contactMessages.email, v.email),
              eq(schema.contactMessages.subject, v.subject),
              eq(schema.contactMessages.message, v.message),
              createdAt
                ? eq(schema.contactMessages.createdAt, createdAt)
                : sql`1 = 0`,
            ),
          )
          .limit(1);
        if (dupe[0]) continue;
        await db.insert(schema.contactMessages).values({
          name: v.name,
          email: v.email,
          subject: v.subject,
          message: v.message,
          status: v.status ?? "new",
          reply: v.reply ?? null,
          repliedAt: toDate(v.repliedAt),
          ...(createdAt ? { createdAt } : {}),
        });
        bump("contact_messages");
      }

      // Newsletter subscribers, upserted by email.
      for (const raw of backup.tables["newsletter_subscribers"] ?? []) {
        const row = newsletterSubscriberRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`newsletter_subscribers: invalid row`);
          continue;
        }
        const v = row.data;
        const createdAt = toDate(v.createdAt);
        await db
          .insert(schema.newsletterSubscribers)
          .values({
            email: v.email.toLowerCase(),
            topics: v.topics ?? null,
            ...(createdAt ? { createdAt } : {}),
          })
          .onConflictDoUpdate({
            target: schema.newsletterSubscribers.email,
            set: { topics: v.topics ?? null },
          });
        bump("newsletter_subscribers");
      }

      // One briefing-send row per Dhaka day, upserted by date key.
      for (const raw of backup.tables["briefing_sends"] ?? []) {
        const row = briefingSendRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`briefing_sends: invalid row`);
          continue;
        }
        const v = row.data;
        const sentAt = toDate(v.sentAt);
        await db
          .insert(schema.briefingSends)
          .values({
            dateKey: v.dateKey,
            recipients: v.recipients,
            sentAt: sentAt ?? new Date(),
          })
          .onConflictDoUpdate({
            target: schema.briefingSends.dateKey,
            set: {
              recipients: v.recipients,
              sentAt: sentAt ?? new Date(),
            },
          });
        bump("briefing_sends");
      }

      // Push notifications composed in the panel. A re-restore
      // dedupes on title + body + time instead of duplicating rows.
      for (const raw of backup.tables["push_notifications"] ?? []) {
        const row = pushNotificationRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`push_notifications: invalid row`);
          continue;
        }
        const v = row.data;
        const createdAt = toDate(v.createdAt);
        const dupe = await db
          .select({ id: schema.pushNotifications.id })
          .from(schema.pushNotifications)
          .where(
            and(
              eq(schema.pushNotifications.title, v.title),
              eq(schema.pushNotifications.body, v.body ?? ""),
              createdAt
                ? eq(schema.pushNotifications.createdAt, createdAt)
                : sql`1 = 0`,
            ),
          )
          .limit(1);
        if (dupe[0]) continue;
        await db.insert(schema.pushNotifications).values({
          title: v.title,
          body: v.body ?? "",
          url: v.url ?? null,
          status: v.status ?? "draft",
          recipients: v.recipients ?? 0,
          sentAt: toDate(v.sentAt),
          createdBy:
            v.createdBy !== null &&
            v.createdBy !== undefined &&
            adminIds.has(v.createdBy)
              ? v.createdBy
              : null,
          ...(createdAt ? { createdAt } : {}),
        });
        bump("push_notifications");
      }

      // Push subscriptions, upserted by endpoint (one row per
      // browser). The keys are needed to deliver pushes, so they
      // are restored — they are the site's own delivery keys, not
      // admin credentials.
      for (const raw of backup.tables["push_subscriptions"] ?? []) {
        const row = pushSubscriptionRowSchema.safeParse(raw);
        if (!row.success) {
          skipped.push(`push_subscriptions: invalid row`);
          continue;
        }
        const v = row.data;
        const createdAt = toDate(v.createdAt);
        const lastSeenAt = toDate(v.lastSeenAt);
        await db
          .insert(schema.pushSubscriptions)
          .values({
            endpoint: v.endpoint,
            p256dh: v.p256dh,
            auth: v.auth,
            userAgent: v.userAgent ?? null,
            ...(createdAt ? { createdAt } : {}),
            lastSeenAt: lastSeenAt ?? new Date(),
          })
          .onConflictDoUpdate({
            target: schema.pushSubscriptions.endpoint,
            set: {
              p256dh: v.p256dh,
              auth: v.auth,
              userAgent: v.userAgent ?? null,
              lastSeenAt: lastSeenAt ?? new Date(),
            },
          });
        bump("push_subscriptions");
      }

      await writeAudit(ctx, actor.id, "admin_restore", null, null, {
        imported,
        skippedCount: skipped.length,
      });
      return { imported, skipped, restored: imported, ok: true };
    },
  }),

  adminSetMaintenance: definePortalAction({
    description:
      "Turns maintenance mode on or off. This is the legacy on/off switch for the single site mode (see adminSetSiteMode): ON means the \"maintenance\" mode, OFF means \"normal\". It only moves between those two — while the site is in Under Attack or Freeze mode the switch refuses, instead of silently dropping that mode, and points at the Maintenance page's mode switch. The public site reads the mode via getSiteSettings and shows a maintenance notice when on.",
    request: z.object({
      ...tokenField,
      enabled: z.boolean(),
      message: z.string().trim().max(500).optional(),
    }),
    response: z.object({
      maintenanceMode: z.boolean(),
      maintenanceMessage: z.string().nullable(),
      siteMode: z.enum(["normal", "maintenance", "under_attack", "freeze"]),
      ok: z.boolean(),
    }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "settings.*");
      // The toggle only owns the normal ↔ maintenance move. Turning
      // it ON while the site is under attack or frozen used to
      // silently replace that mode with maintenance (and turning it
      // OFF there left the mode in place while reporting maintenance
      // off) — both are refused with a pointer to the mode switch,
      // which owns those transitions.
      const current = await getSiteMode(ctx);
      if (current !== "normal" && current !== "maintenance") {
        throw new Error(
          `The site is in ${current} mode — change the site mode from the Maintenance page instead of the maintenance switch.`,
        );
      }
      const next: SiteMode = args.enabled ? "maintenance" : "normal";
      await setSiteMode(ctx, next);
      let message: string | null = null;
      if (args.message !== undefined) {
        await setSetting(ctx, "maintenance_message", args.message);
        message = args.message;
      } else {
        const settings = await getAllSettings(ctx);
        message = settings["maintenance_message"] ?? null;
      }
      await writeAudit(ctx, actor.id, "admin_set_maintenance", "settings", null, {
        enabled: args.enabled,
        mode: next,
      });
      return {
        maintenanceMode: next === "maintenance",
        maintenanceMessage: message,
        siteMode: next,
        ok: true,
      };
    },
  }),

  adminSetSiteMode: definePortalAction({
    description:
      "Switches the site mode (normal / maintenance / under_attack / freeze), stored server-side in admin_settings so it applies to every visitor. Only one mode is active at a time; switching never deletes news, comments or settings. The public site reads it via getSiteSettings.",
    request: z.object({
      ...tokenField,
      mode: z.enum(["normal", "maintenance", "under_attack", "freeze"]),
    }),
    response: z.object({
      siteMode: z.enum(["normal", "maintenance", "under_attack", "freeze"]),
      maintenanceMode: z.boolean(),
      ok: z.boolean(),
    }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token, "settings.*");
      const mode: SiteMode = args.mode;
      await setSiteMode(ctx, mode);
      await writeAudit(ctx, actor.id, "admin_set_site_mode", "settings", null, {
        mode,
      });
      return {
        siteMode: mode,
        maintenanceMode: mode === "maintenance",
        ok: true,
      };
    },
  }),

  getSiteSettings: definePortalAction({
    description:
      "Public settings for the reader site: the site name, the active site mode (normal / maintenance / under_attack / freeze), the site-wide SEO defaults (empty means the built-in front-page title/description apply), the admin-set logo, social links and homepage config (featured/breaking story ids, section order, hero count), and the GA4 Measurement ID when a valid one is saved (null otherwise — the public site loads the GA4 script only for that value) — so a change saved in Admin → Settings / Homepage actually shows on the public site. No token required; nothing else is exposed.",
    request: z.object({}),
    response: z.object({
      siteName: z.string(),
      maintenanceMode: z.boolean(),
      maintenanceMessage: z.string().nullable(),
      siteMode: z.enum(["normal", "maintenance", "under_attack", "freeze"]),
      seoTitle: z.string(),
      seoDescription: z.string(),
      seoOgImage: z.string(),
      logoUrl: z.string().nullable(),
      socialLinks: z.object({
        facebook: z.string().nullable(),
        x: z.string().nullable(),
        youtube: z.string().nullable(),
        instagram: z.string().nullable(),
      }),
      homepage: z.object({
        featuredArticleId: z.number().nullable(),
        breakingArticleId: z.number().nullable(),
        heroCount: z.number(),
        sections: z.array(
          z.object({
            key: z.string(),
            title: z.string(),
            enabled: z.boolean(),
          }),
        ),
      }),
      // H21: the GA4 Measurement ID, only when a valid G-… ID is
      // saved in Settings. The public site loads the GA4 script for
      // exactly this value; null means no GA4 script loads at all.
      ga4MeasurementId: z.string().nullable(),
    }),
    async handler(ctx) {
      const settings = await getAllSettings(ctx);
      const mode = parseSiteMode(
        settings["site_mode"] ??
          (settings["maintenance_mode"] === "1" ? "maintenance" : null),
      );
      const toId = (raw: string | undefined): number | null => {
        if (!raw) return null;
        const n = Number(raw);
        return Number.isInteger(n) && n > 0 ? n : null;
      };
      const heroRaw = settings["homepage.hero_count"];
      const heroCount = heroRaw ? Number(heroRaw) : 5;
      return {
        siteName: settings["site_name"] ?? "The Bangladesh Times",
        maintenanceMode: mode === "maintenance",
        maintenanceMessage: settings["maintenance_message"] ?? null,
        siteMode: mode,
        seoTitle: settings["seo_default_title"] ?? "",
        seoDescription: settings["seo_default_description"] ?? "",
        seoOgImage: settings["seo_og_image"] ?? "",
        logoUrl: settings["logo_url"] || null,
        socialLinks: {
          facebook: settings["social_facebook"] || null,
          x: settings["social_twitter"] || null,
          youtube: settings["social_youtube"] || null,
          instagram: settings["social_instagram"] || null,
        },
        homepage: {
          featuredArticleId: toId(settings["homepage.featured_article_id"]),
          breakingArticleId: toId(settings["homepage.breaking_article_id"]),
          heroCount:
            Number.isFinite(heroCount) && heroCount > 0 ? heroCount : 5,
          sections: parseHomepageSections(
            settings["homepage.sections"] ?? null,
          ),
        },
        ga4MeasurementId: validGa4IdFromSettings(settings),
      };
    },
  }),
};

/* ------------------------- restore row validation ------------------------- */

const RESTORABLE_TABLES = [
  "articles",
  "bookmarks",
  "read_history",
  "feed_state",
  "feed_status",
  "article_bodies",
  "article_translations",
  "original_articles",
  "article_revisions",
  "article_overrides",
  "categories",
  "tags",
  "original_article_tags",
  "site_pages",
  "menus",
  "media_items",
  "ads",
  "push_notifications",
  "push_subscriptions",
  "admin_settings",
  "story_assignments",
  "story_notes",
  "contact_messages",
  "story_comments",
  "newsletter_subscribers",
  "briefing_sends",
] as const;

// Tables a backup may contain that are never imported: admin
// accounts, sessions and history carry secrets (password hashes,
// TOTP secrets, recovery codes, session token hashes) and audit
// trails. A restore skips them and says so, instead of rejecting
// the whole file — backups exported before this fix contain them,
// and they must still restore.
const NEVER_RESTORABLE_TABLES = [
  "admin_users",
  "admin_sessions",
  "admin_login_history",
  "admin_audit_logs",
] as const;

const SETTING_KEYS = [
  "site_name",
  "logo_url",
  "favicon_url",
  "social_facebook",
  "social_twitter",
  "social_youtube",
  "social_instagram",
  "contact_email",
  "contact_phone",
  "contact_address",
  "ga4_id",
  "maintenance_mode",
  "maintenance_message",
  "site_mode",
  "seo_default_title",
  "seo_default_description",
  "seo_og_image",
  "resend_confirmed_at",
  "briefing_enabled",
] as const;

const originalArticleRowSchema = z.object({
  id: z.number().int().nullable().optional().default(null),
  title: z.string().min(1).max(500),
  slug: z.string().min(1).max(300),
  summary: z.string().max(20000).nullable().optional(),
  body: z.string().nullable().optional(),
  section: z.string().min(1).max(120),
  language: z.string().max(10).nullable().optional(),
  status: z
    .enum(["draft", "pending", "published", "scheduled", "archived", "trashed"])
    .nullable()
    .optional(),
  authorId: z.number().int().nullable().optional().default(null),
  authorName: z.string().max(200).nullable().optional(),
  imageUrl: z.string().max(2000).nullable().optional(),
  seoTitle: z.string().max(500).nullable().optional(),
  seoDescription: z.string().max(1000).nullable().optional(),
  linkedId: z.number().int().nullable().optional().default(null),
  // Editorial flags (featured / breaking) used to be dropped by the
  // restore — a published original came back unflagged. They are
  // 0/1 in the backup, like the table.
  featured: z.number().int().nullable().optional(),
  breaking: z.number().int().nullable().optional(),
  scheduledAt: z.string().nullable().optional(),
  publishedAt: z.string().nullable().optional(),
  createdAt: z.string().nullable().optional(),
  views: z.number().int().nullable().optional(),
});

const categoryRowSchema = z.object({
  id: z.number().int().nullable().optional().default(null),
  name: z.string().min(1).max(200),
  slug: z.string().min(1).max(300),
  description: z.string().max(5000).nullable().optional(),
  // Bangla display name — dropped by the old restore.
  nameBn: z.string().max(200).nullable().optional(),
  parentId: z.number().int().nullable().optional(),
  sortOrder: z.number().int().nullable().optional(),
});

const tagRowSchema = z.object({
  id: z.number().int().nullable().optional().default(null),
  name: z.string().min(1).max(200),
  slug: z.string().min(1).max(300),
});

const sitePageRowSchema = z.object({
  slug: z.string().min(1).max(300),
  title: z.string().min(1).max(500),
  body: z.string().nullable().optional(),
  status: z.enum(["draft", "published"]).nullable().optional(),
});

const menuRowSchema = z.object({
  name: z.string().min(1).max(200),
  // Placement location (header / footer / ...) — dropped by the old
  // restore, so every restored menu came back as a header menu.
  location: z.string().max(120).nullable().optional(),
  items: z
    .union([
      z.string(),
      z.array(z.object({ label: z.string(), url: z.string() })),
    ])
    .nullable()
    .optional(),
});

const mediaRowSchema = z.object({
  filename: z.string().min(1).max(500),
  url: z.string().min(1).max(2000),
  mimeType: z.string().max(200).nullable().optional(),
  size: z.number().int().nullable().optional(),
  altText: z.string().max(1000).nullable().optional(),
  // Library folder — dropped by the old restore, so every restored
  // item landed in Uncategorized.
  folder: z.string().max(500).nullable().optional(),
  uploadedBy: z.number().int().nullable().optional(),
});

const adRowSchema = z.object({
  name: z.string().min(1).max(200),
  slot: z.string().min(1).max(120),
  code: z.string().max(50000).nullable().optional(),
  active: z.boolean().nullable().optional(),
  // Placement-ad fields and counters — all dropped by the old
  // restore, so a restored placement ad lost its image, target,
  // flight dates and its recorded impressions/clicks.
  imageUrl: z.string().max(2000).nullable().optional(),
  targetUrl: z.string().max(2000).nullable().optional(),
  startsAt: z.string().nullable().optional(),
  endsAt: z.string().nullable().optional(),
  impressions: z.number().int().nullable().optional(),
  clicks: z.number().int().nullable().optional(),
});

const adminSettingRowSchema = z.object({
  key: z.string().min(1).max(200),
  value: z.string().max(5000),
});

// Row schemas for the tables the old restore never imported at all.
// Every one is validated the same way: unknown keys are stripped,
// bad rows are skipped with a note, never fatal.
const rssArticleRowSchema = z.object({
  id: z.number().int().nullable().optional().default(null),
  url: z.string().min(1).max(2000),
  title: z.string().min(1).max(2000),
  description: z.string().max(20000).nullable().optional(),
  source: z.string().min(1).max(500),
  section: z.string().min(1).max(120),
  language: z.string().max(10).nullable().optional(),
  author: z.string().max(500).nullable().optional(),
  imageUrl: z.string().max(2000).nullable().optional(),
  topic: z.string().max(500).nullable().optional(),
  views: z.number().int().nullable().optional(),
  publishedAt: z.string().nullable().optional(),
  fetchedAt: z.string().nullable().optional(),
});

const articleBodyRowSchema = z.object({
  articleId: z.number().int(),
  lang: z.string().min(1).max(10),
  paragraphs: z.string().nullable().optional(),
  status: z.enum(["ok", "failed"]).nullable().optional(),
  fetchedAt: z.string().nullable().optional(),
});

const articleTranslationRowSchema = z.object({
  articleId: z.number().int(),
  lang: z.string().min(1).max(10),
  title: z.string().min(1).max(2000),
  description: z.string().max(20000).nullable().optional(),
  topic: z.string().max(500).nullable().optional(),
});

const articleOverrideRowSchema = z.object({
  articleId: z.number().int(),
  hidden: z.number().int().nullable().optional(),
  featured: z.number().int().nullable().optional(),
  breaking: z.number().int().nullable().optional(),
  archived: z.number().int().nullable().optional(),
  updatedBy: z.number().int().nullable().optional(),
});

const articleRevisionRowSchema = z.object({
  articleId: z.number().int(),
  title: z.string().min(1).max(500),
  summary: z.string().max(20000).nullable().optional(),
  body: z.string().nullable().optional(),
  note: z.string().max(2000).nullable().optional(),
  changedBy: z.number().int().nullable().optional(),
  createdAt: z.string().nullable().optional(),
});

const originalArticleTagRowSchema = z.object({
  articleId: z.number().int(),
  tagId: z.number().int(),
});

const bookmarkRowSchema = z.object({
  articleId: z.number().int(),
  clientId: z.string().optional(),
  createdAt: z.string().nullable().optional(),
});

const readHistoryRowSchema = z.object({
  articleId: z.number().int(),
  clientId: z.string().optional(),
  readAt: z.string().nullable().optional(),
});

const feedStateRowSchema = z.object({
  id: z.number().int(),
  lastFetchedAt: z.string().nullable().optional(),
});

const feedStatusRowSchema = z.object({
  url: z.string().min(1).max(2000),
  source: z.string().min(1).max(500),
  lastSuccessAt: z.string().nullable().optional(),
  lastError: z.string().max(5000).nullable().optional(),
  lastErrorAt: z.string().nullable().optional(),
  lastCount: z.number().int().nullable().optional(),
});

const storyAssignmentRowSchema = z.object({
  articleId: z.number().int(),
  assigneeId: z.number().int(),
  assignedBy: z.number().int().nullable().optional(),
  status: z.enum(["assigned", "in_progress", "done"]).nullable().optional(),
  note: z.string().max(5000).nullable().optional(),
  createdAt: z.string().nullable().optional(),
});

const storyNoteRowSchema = z.object({
  articleId: z.number().int(),
  authorId: z.number().int().nullable().optional(),
  body: z.string().min(1).max(10000),
  createdAt: z.string().nullable().optional(),
});

const storyCommentRowSchema = z.object({
  id: z.number().int().nullable().optional().default(null),
  articleId: z.number().int(),
  parentId: z.number().int().nullable().optional(),
  authorName: z.string().min(1).max(200),
  authorEmail: z.string().max(254).nullable().optional(),
  body: z.string().min(1).max(10000),
  clientId: z.string().min(1).max(128),
  status: z.enum(["visible", "hidden", "deleted"]).nullable().optional(),
  createdAt: z.string().nullable().optional(),
});

const contactMessageRowSchema = z.object({
  name: z.string().min(1).max(200),
  email: z.string().min(1).max(254),
  subject: z.string().min(1).max(500),
  message: z.string().min(1).max(10000),
  status: z.string().max(50).nullable().optional(),
  reply: z.string().max(10000).nullable().optional(),
  repliedAt: z.string().nullable().optional(),
  createdAt: z.string().nullable().optional(),
});

const newsletterSubscriberRowSchema = z.object({
  email: z.string().min(1).max(254),
  topics: z.string().nullable().optional(),
  createdAt: z.string().nullable().optional(),
});

const briefingSendRowSchema = z.object({
  dateKey: z.string().min(1).max(20),
  recipients: z.number().int(),
  sentAt: z.string().nullable().optional(),
});

const pushNotificationRowSchema = z.object({
  title: z.string().min(1).max(500),
  body: z.string().max(5000).nullable().optional(),
  url: z.string().max(2000).nullable().optional(),
  status: z.enum(["draft", "sent", "not_configured"]).nullable().optional(),
  recipients: z.number().int().nullable().optional(),
  sentAt: z.string().nullable().optional(),
  createdBy: z.number().int().nullable().optional(),
  createdAt: z.string().nullable().optional(),
});

const pushSubscriptionRowSchema = z.object({
  endpoint: z.string().min(1).max(2000),
  p256dh: z.string().min(1).max(1000),
  auth: z.string().min(1).max(1000),
  userAgent: z.string().max(1000).nullable().optional(),
  createdAt: z.string().nullable().optional(),
  lastSeenAt: z.string().nullable().optional(),
});

/** Dhaka calendar day for the briefing log: key YYYY-MM-DD and a
 *  human label ("Friday, 4 December 2026"). */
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

/* --------------------------- verified emails ------------------------------ */

// Admin-approved verified commenter emails (Batch B2). The public
// comment list flags a comment verified only when its stored email
// is in the `verified_emails` table (see loadVerifiedEmails in
// server/src/actions.ts); approving an address here is what grants
// the badge + owner photo, removing it revokes both at once. Super
// Admin only — a moderator who could approve any address could hand
// the founder's badge to anyone, so `comments.*` is deliberately
// NOT enough here. Every mutation writes one audit row. Seeded with
// the founder's address by migration 0026.
function requireSuperAdminForVerified(
  actor: { id: number; role: string },
): void {
  if (actor.role !== "super_admin") {
    throw new Error("Only a Super Admin can approve verified emails.");
  }
}

const verifiedEmailRow = z.object({
  id: z.number(),
  email: z.string(),
  label: z.string(),
  approvedBy: z.number().nullable(),
  createdAt: z.string(),
});

export const verifiedEmailAdminActions: Record<string, PortalActionDef> = {
  adminListVerifiedEmails: definePortalAction({
    description:
      "Lists every admin-approved verified commenter email: the address, its label (who it belongs to), who approved it and when. Super Admin only.",
    request: z.object({ ...tokenField }),
    response: z.object({ emails: z.array(verifiedEmailRow) }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token);
      requireSuperAdminForVerified(actor);
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.verifiedEmails)
        .orderBy(desc(schema.verifiedEmails.createdAt));
      return {
        emails: rows.map((r) => ({
          id: r.id,
          email: r.email,
          label: r.label,
          approvedBy: r.approvedBy,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  adminApproveVerifiedEmail: definePortalAction({
    description:
      "Approves one email address as verified: from then on, a guest comment posted with that address renders with the verified badge and the owner's photo. Any other email gets neither. Super Admin only; the address is stored lowercased so the check is case-insensitive.",
    request: z.object({
      ...tokenField,
      email: z.string().trim().min(3).max(254).email("Enter a valid email address."),
      label: z.string().trim().max(120).default(""),
    }),
    response: z.object({
      ok: z.boolean(),
      email: z.string(),
      alreadyApproved: z.boolean(),
    }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token);
      requireSuperAdminForVerified(actor);
      const db = ctx.db();
      const email = args.email.trim().toLowerCase();
      const existing = await db
        .select()
        .from(schema.verifiedEmails)
        .where(eq(schema.verifiedEmails.email, email))
        .limit(1);
      if (existing[0]) {
        if (args.label) {
          await db
            .update(schema.verifiedEmails)
            .set({ label: args.label, approvedBy: actor.id })
            .where(eq(schema.verifiedEmails.id, existing[0].id));
        }
        await writeAudit(ctx, actor.id, "admin_approve_verified_email", "verified_email", existing[0].id, {
          email,
          alreadyApproved: true,
        });
        return { ok: true, email, alreadyApproved: true };
      }
      const inserted = await db
        .insert(schema.verifiedEmails)
        .values({ email, label: args.label, approvedBy: actor.id })
        .returning({ id: schema.verifiedEmails.id });
      await writeAudit(ctx, actor.id, "admin_approve_verified_email", "verified_email", inserted[0]?.id ?? null, {
        email,
        alreadyApproved: false,
      });
      return { ok: true, email, alreadyApproved: false };
    },
  }),

  adminRemoveVerifiedEmail: definePortalAction({
    description:
      "Removes one email address from the verified list: comments posted with it lose the verified badge and the owner's photo at once. Super Admin only.",
    request: z.object({
      ...tokenField,
      email: z.string().trim().min(3).max(254).email("Enter a valid email address."),
    }),
    response: z.object({ ok: z.boolean(), removed: z.boolean() }),
    async handler(ctx, args) {
      const { user: actor } = await requireAdmin(ctx, args.token);
      requireSuperAdminForVerified(actor);
      const db = ctx.db();
      const email = args.email.trim().toLowerCase();
      const existing = await db
        .select()
        .from(schema.verifiedEmails)
        .where(eq(schema.verifiedEmails.email, email))
        .limit(1);
      if (!existing[0]) return { ok: true, removed: false };
      await db
        .delete(schema.verifiedEmails)
        .where(eq(schema.verifiedEmails.id, existing[0].id));
      await writeAudit(ctx, actor.id, "admin_remove_verified_email", "verified_email", existing[0].id, {
        email,
      });
      return { ok: true, removed: true };
    },
  }),
};
