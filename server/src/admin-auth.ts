// Admin auth + shared helpers for The Bangladesh Times admin panel.
//
// This file is the interface every admin-actions module codes against
// (server/src/admin-actions-auth.ts, -news.ts, -content.ts, -ops.ts):
//
//   Passwords      hashPassword / verifyPassword (scrypt, node:crypto)
//   Sessions       createAdminSession / hashToken / SESSION_TTL_MS /
//                  INACTIVITY_MS
//   Guard          requireAdmin(ctx, token, permission?) — every admin
//                  action calls this first (or uses defineAdminAction,
//                  which calls it). Returns the admin's public
//                  profile flat (id, email, role, ...) plus .user
//                  (same profile) and .sessionId.
//   TOTP           generateTotpSecret / totpUri / verifyTotp /
//                  generateRecoveryCodes / consumeRecoveryCode
//   Reset codes    generateResetCode / hashResetCode
//   Audit          auditLog(ctx, userId, action, entity?, entityId?,
//                  details?) — one row per mutating admin action.
//   Action wrapper defineAdminAction — the standard way to define an
//                  admin action: guard + optional audit built in.
//   Settings       getSetting / setSetting / getAllSettings
//                  (admin_settings key/value). Known keys:
//                    site_name, logo_url, favicon_url, contact_email,
//                    contact_phone, contact_address,
//                    social_facebook, social_twitter, social_youtube,
//                    social_instagram, ga4_id, maintenance_mode
//                    ("1" = on, "0"/absent = off), homepage (JSON).
//   Misc           slugify, publicAdminUser (strips all secrets)
//
// Module convention: each module file exports ONE Record<string,
// PortalActionDef> (e.g. `export const authActions = {...}`);
// server/src/admin-actions.ts merges every exported record from the
// four modules, so the exact export name does not matter.
//
// Roles and permissions (checked in order: role default, then the
// user's `permissions` JSON override — a non-empty override replaces
// the role defaults entirely):
//   super_admin  * (everything)
//   admin        news.*, users.*, comments.*, newsletter.*, ads.*,
//                media.*, settings.*, seo.*, backup.*
//   editor       news.*, comments.*, media.*, seo.*
//   reporter     news.*
//   moderator    comments.*, newsletter.*
// A permission key like "news.create" matches "news.*" or "*".
// Suspended users are rejected by requireAdmin.
//
// No password, token, TOTP secret or recovery code is ever logged or
// returned by any helper here.

import {
  createHash,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
  createHmac,
} from "node:crypto";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import type { PortalActionDef, PortalCtx } from "./portal-context.js";
import * as schema from "./schema.js";

/* --------------------------------- roles ---------------------------------- */

export const ADMIN_ROLES = [
  "super_admin",
  "admin",
  "editor",
  "reporter",
  "moderator",
] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ROLE_PERMISSIONS: Record<AdminRole, string[]> = {
  super_admin: ["*"],
  admin: [
    "news.*",
    "users.*",
    "comments.*",
    "newsletter.*",
    "ads.*",
    "media.*",
    "settings.*",
    "seo.*",
    "backup.*",
  ],
  editor: ["news.*", "comments.*", "media.*", "seo.*"],
  reporter: ["news.*"],
  moderator: ["comments.*", "newsletter.*"],
};

/** Does one permission key (e.g. "news.create") match one granted
 *  pattern (e.g. "news.*" or "*")? */
export function permissionMatches(granted: string, wanted: string): boolean {
  if (granted === "*") return true;
  if (granted === wanted) return true;
  if (granted.endsWith(".*")) {
    return wanted.startsWith(granted.slice(0, -1));
  }
  return false;
}

/** The effective permission patterns for a user row: the stored JSON
 *  override when it is a non-empty array, else the role default. */
export function effectivePermissions(user: {
  role: string;
  permissions: string | null;
}): string[] {
  if (user.permissions) {
    try {
      const parsed: unknown = JSON.parse(user.permissions);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter(
          (p): p is string => typeof p === "string" && p.length > 0,
        );
      }
    } catch {
      // A corrupt override falls back to the role default rather
      // than locking the user out (or in).
    }
  }
  const role = user.role as AdminRole;
  return ROLE_PERMISSIONS[role] ?? [];
}

export function hasPermission(
  user: { role: string; permissions: string | null },
  wanted: string,
): boolean {
  return effectivePermissions(user).some((g) =>
    permissionMatches(g, wanted),
  );
}

/* -------------------------------- passwords ------------------------------- */

// scrypt with a random 16-byte salt, stored as `saltHex:hashHex`.
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const saltHex = parts[0];
  const hashHex = parts[1];
  if (!saltHex || !hashHex) return false;
  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(hashHex, "hex");
  if (salt.length === 0 || expected.length === 0) return false;
  const actual = scryptSync(password, salt, 64);
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

/** Revokes admin sessions for one user. With `exceptSessionId` the
 *  caller's own session survives (password change); without it every
 *  session for the account dies — used on suspend and on a password
 *  reset, so a compromised or ex-employee account is logged out
 *  everywhere at once (H1/H2). */
export async function revokeAdminSessions(
  ctx: PortalCtx,
  userId: number,
  exceptSessionId?: number | null,
): Promise<void> {
  const db = ctx.db();
  const conditions = [eq(schema.adminSessions.userId, userId)];
  if (exceptSessionId !== undefined && exceptSessionId !== null) {
    conditions.push(
      sql`${schema.adminSessions.id} != ${exceptSessionId}`,
    );
  }
  await db
    .delete(schema.adminSessions)
    .where(conditions.length > 1 ? and(...conditions) : conditions[0]);
}

/** How many active (not suspended) Super Admins exist. The last one
 *  may never be demoted or suspended (C3): at least one Super Admin
 *  must always remain to administer the panel. */
export async function countActiveSuperAdmins(ctx: PortalCtx): Promise<number> {
  const db = ctx.db();
  const rows = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.adminUsers)
    .where(
      and(
        eq(schema.adminUsers.role, "super_admin"),
        eq(schema.adminUsers.suspended, 0),
      ),
    );
  return rows[0]?.n ?? 0;
}

/** Creates the pending_totp_secret column when a database predates
 *  migration 0017 (same defensive pattern as ensureChallengeTable in
 *  admin-botcheck.ts): TOTP setup must never break on a missed
 *  migration. Safe to call on every setup/enable. */
export async function ensurePendingTotpColumn(ctx: PortalCtx): Promise<void> {
  const db = ctx.db();
  try {
    const info = await db.run(
      sql`PRAGMA table_info(admin_users)`,
    );
    const has = info.rows.some(
      (row) => String((row as Record<string, unknown>)["name"] ?? (row as unknown as unknown[])[1] ?? "") === "pending_totp_secret",
    );
    if (!has) {
      await db.run(
        sql`ALTER TABLE admin_users ADD COLUMN pending_totp_secret text`,
      );
    }
  } catch {
    // If the check itself fails the caller surfaces its own error;
    // a missing column here must not mask the real failure.
  }
}

/* -------------------------------- sessions -------------------------------- */

// Sessions live 30 days from creation; 60 minutes without any admin
// action ends the session (last_seen_at is refreshed by requireAdmin
// on every authenticated call).
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const INACTIVITY_MS = 60 * 60 * 1000;

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function createSessionToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("hex");
  return { token, tokenHash: hashToken(token) };
}

export async function createAdminSession(
  ctx: PortalCtx,
  userId: number,
  userAgent?: string | null,
  ip?: string | null,
): Promise<{ token: string; sessionId: number; expiresAt: Date }> {
  const db = ctx.db();
  const { token, tokenHash } = createSessionToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  const rows = await db
    .insert(schema.adminSessions)
    .values({
      userId,
      tokenHash,
      userAgent: userAgent ?? null,
      ip: ip ?? null,
      createdAt: now,
      lastSeenAt: now,
      expiresAt,
    })
    .returning({ id: schema.adminSessions.id });
  const sessionId = rows[0]?.id;
  if (!sessionId) throw new Error("Could not create an admin session.");
  return { token, sessionId, expiresAt };
}

/** The admin user as actions may return it — no password hash, TOTP
 *  secret, or recovery codes, ever. */
export type AdminUserPublic = {
  id: number;
  email: string;
  username: string;
  name: string;
  role: AdminRole;
  permissions: string[] | null;
  totpEnabled: boolean;
  suspended: boolean;
  lastLoginAt: string | null;
  createdAt: string;
};

export function publicAdminUser(
  row: typeof schema.adminUsers.$inferSelect,
): AdminUserPublic {
  let permissions: string[] | null = null;
  if (row.permissions) {
    try {
      const parsed: unknown = JSON.parse(row.permissions);
      if (Array.isArray(parsed)) {
        permissions = parsed.filter(
          (p): p is string => typeof p === "string",
        );
      }
    } catch {
      permissions = null;
    }
  }
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    name: row.name,
    role: row.role as AdminRole,
    permissions,
    totpEnabled: row.totpEnabled === 1,
    suspended: row.suspended === 1,
    lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export type AdminContext = AdminUserPublic & {
  /** The same profile, for callers that prefer the nested form. */
  user: AdminUserPublic;
  sessionId: number;
};

/**
 * Loads and validates an admin session token. Throws a plain Error
 * ("Invalid or expired admin session.", "This admin account is
 * suspended.", or "You do not have permission to do that.") on any
 * failure. Refreshes last_seen_at, so activity keeps the session
 * alive; 60 minutes of inactivity or 30 days total ends it.
 *
 * The returned context carries the admin's public profile BOTH flat
 * (context.id, .email, .role, ...) and nested (context.user), plus
 * .sessionId — the news and ops modules use the flat fields, the
 * auth module uses .user/.sessionId. The profile never contains
 * secrets; handlers that need the password hash or TOTP secret must
 * load the row themselves (see the auth module's loadUserRow).
 */
export async function requireAdmin(
  ctx: PortalCtx,
  token: string,
  permission?: string,
): Promise<AdminContext> {
  const db = ctx.db();
  if (!token) throw new Error("Invalid or expired admin session.");
  const sessions = await db
    .select()
    .from(schema.adminSessions)
    .where(eq(schema.adminSessions.tokenHash, hashToken(token)))
    .limit(1);
  const session = sessions[0];
  if (!session) throw new Error("Invalid or expired admin session.");
  const now = new Date();
  if (
    session.expiresAt.getTime() <= now.getTime() ||
    now.getTime() - session.lastSeenAt.getTime() > INACTIVITY_MS
  ) {
    await db
      .delete(schema.adminSessions)
      .where(eq(schema.adminSessions.id, session.id));
    throw new Error("Invalid or expired admin session.");
  }
  const users = await db
    .select()
    .from(schema.adminUsers)
    .where(eq(schema.adminUsers.id, session.userId))
    .limit(1);
  const user = users[0];
  if (!user) {
    await db
      .delete(schema.adminSessions)
      .where(eq(schema.adminSessions.id, session.id));
    throw new Error("Invalid or expired admin session.");
  }
  if (user.suspended === 1) {
    throw new Error("This admin account is suspended.");
  }
  if (permission && !hasPermission(user, permission)) {
    throw new Error("You do not have permission to do that.");
  }
  await db
    .update(schema.adminSessions)
    .set({ lastSeenAt: now })
    .where(eq(schema.adminSessions.id, session.id));
  const profile = publicAdminUser(user);
  return { ...profile, user: profile, sessionId: session.id };
}

/* ---------------------------------- TOTP ---------------------------------- */

// RFC 6238 TOTP: base32 secret, HMAC-SHA1, 30-second step, ±1 window.

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Buffer): string {
  let out = "";
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += BASE32_ALPHABET[(value >>> bits) & 31] ?? "";
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31] ?? "";
  }
  return out;
}

export function base32Decode(input: string): Buffer {
  const clean = input.replace(/=+$/g, "").toUpperCase();
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx < 0) throw new Error("Invalid base32 secret.");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

/** A fresh 20-byte secret (160 bits), base32 — the standard length. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function totpUri(
  secret: string,
  email: string,
  issuer = "The Bangladesh Times",
): string {
  return (
    `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}` +
    `?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`
  );
}

function totpCodeAt(secret: string, counter: number): string {
  const key = base32Decode(secret);
  const buffer = Buffer.alloc(8);
  // 64-bit big-endian counter; the high word is 0 for any realistic
  // counter value, so write only the low word.
  buffer.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buffer.writeUInt32BE(counter >>> 0, 4);
  const hmac = createHmac("sha1", key).update(buffer).digest();
  const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f;
  const code =
    (((hmac[offset] ?? 0) & 0x7f) << 24) |
    (((hmac[offset + 1] ?? 0) & 0xff) << 16) |
    (((hmac[offset + 2] ?? 0) & 0xff) << 8) |
    ((hmac[offset + 3] ?? 0) & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

/** The TOTP time-step a code belongs to (null when it matches no
 *  step in the window): the replay guard in adminVerifyTotp records
 *  this step and rejects any later code from the same or an earlier
 *  step, so one 6-digit code can never mint two sessions. */
export function verifyTotpStep(
  secret: string,
  code: string,
  window = 1,
): number | null {
  const clean = code.replace(/[\s-]/g, "");
  if (!/^\d{6}$/.test(clean)) return null;
  const step = Math.floor(Date.now() / 1000 / 30);
  for (let offset = -window; offset <= window; offset++) {
    try {
      if (timingSafeEqual(Buffer.from(totpCodeAt(secret, step + offset)), Buffer.from(clean))) {
        return step + offset;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function verifyTotp(
  secret: string,
  code: string,
  window = 1,
): boolean {
  return verifyTotpStep(secret, code, window) !== null;
}

/* ----------------------------- recovery codes ----------------------------- */

// 8 codes, shown once at setup. Stored only as SHA-256 hashes (JSON
// array); a code is consumed (removed) when used.

export function hashRecoveryCode(code: string): string {
  return createHash("sha256")
    .update(code.replace(/-/g, "").toUpperCase(), "utf8")
    .digest("hex");
}

export function generateRecoveryCodes(): {
  codes: string[];
  hashed: string[];
} {
  const codes: string[] = [];
  for (let i = 0; i < 8; i++) {
    const part = () =>
      randomBytes(2).toString("hex").toUpperCase().slice(0, 4);
    codes.push(`${part()}-${part()}`);
  }
  return { codes, hashed: codes.map(hashRecoveryCode) };
}

/**
 * Checks a recovery code against the stored hash list. Returns the
 * remaining hashes (with the used one removed) on success, or null
 * when the code does not match — the caller persists the remainder.
 */
export function consumeRecoveryCode(
  storedHashes: string[],
  code: string,
): string[] | null {
  const hash = hashRecoveryCode(code);
  const idx = storedHashes.indexOf(hash);
  if (idx < 0) return null;
  return storedHashes.filter((_, i) => i !== idx);
}

export function parseRecoveryHashes(stored: string | null): string[] {
  if (!stored) return [];
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter((p): p is string => typeof p === "string")
      : [];
  } catch {
    return [];
  }
}

/* ------------------------------ reset codes ------------------------------- */

// 6-digit password-reset codes, emailed once, stored only as SHA-256
// hashes with a 15-minute expiry (see password_resets).

export function generateResetCode(): string {
  // Cryptographic randomness: the old Math.random code shared its
  // seed space with every other Math.random caller, and a 6-digit
  // code with a per-IP-only lockout was guessable across IPs.
  return String(randomInt(100000, 1000000));
}

export function hashResetCode(code: string): string {
  return createHash("sha256").update(code.trim(), "utf8").digest("hex");
}

/* ------------------------------ audit + login ----------------------------- */

/** Appends one audit row. `details` must never contain secrets. */
export async function auditLog(
  ctx: PortalCtx,
  userId: number | null,
  action: string,
  entity?: string | null,
  entityId?: string | number | null,
  details?: Record<string, unknown> | null,
  ip?: string | null,
): Promise<void> {
  const db = ctx.db();
  await db.insert(schema.adminAuditLogs).values({
    userId,
    action,
    entity: entity ?? null,
    entityId:
      entityId === undefined || entityId === null
        ? null
        : String(entityId),
    details: details ? JSON.stringify(details) : null,
    ip: ip ?? null,
    createdAt: new Date(),
  });
}

/** Records one login attempt for the login-history page. */
export async function logLoginAttempt(
  ctx: PortalCtx,
  userId: number | null,
  email: string,
  success: boolean,
  reason?: string | null,
  ip?: string | null,
  userAgent?: string | null,
): Promise<void> {
  const db = ctx.db();
  await db.insert(schema.adminLoginHistory).values({
    userId,
    email,
    success: success ? 1 : 0,
    reason: reason ?? null,
    ip: ip ?? null,
    userAgent: userAgent ?? null,
    createdAt: new Date(),
  });
}

/* --------------------------- admin action wrapper ------------------------- */

// The standard way for the four admin-actions modules to define an
// action: the wrapper runs requireAdmin first (with the declared
// permission), then the handler, then writes one audit row when
// `audit` is true. Read-only actions pass audit: false (the
// default); every mutating action must pass audit: true.

export const tokenRequest = z.object({ token: z.string().min(1) });

/** Builds a request schema with the session token first, then the
 *  action's own fields. */
export function withToken<T extends z.ZodRawShape>(
  shape: T,
): z.ZodObject<{ token: z.ZodString } & T> {
  return z.object({ token: z.string().min(1), ...shape });
}

export function defineAdminAction<
  R extends z.ZodTypeAny,
  S extends z.ZodTypeAny,
>(opts: {
  name: string;
  description: string;
  permission?: string;
  request: R;
  response: S;
  audit?: boolean;
  auditEntity?: string;
  handler: (
    ctx: PortalCtx,
    admin: AdminContext,
    args: z.infer<R>,
  ) => Promise<z.infer<S>>;
}): PortalActionDef<R, S> {
  return {
    description: opts.description,
    request: opts.request,
    response: opts.response,
    async handler(ctx, args) {
      const parsed = args as { token: string };
      const admin = await requireAdmin(ctx, parsed.token, opts.permission);
      const result = await opts.handler(ctx, admin, args);
      if (opts.audit) {
        // The token is never written to the audit log.
        const { token: _token, ...rest } = args as Record<string, unknown>;
        void _token;
        await auditLog(
          ctx,
          admin.user.id,
          opts.name,
          opts.auditEntity ?? null,
          typeof rest["id"] === "number" || typeof rest["id"] === "string"
            ? (rest["id"] as string | number)
            : null,
          rest,
        );
      }
      return result;
    },
  };
}

/* -------------------------------- settings -------------------------------- */

export async function getSetting(
  ctx: PortalCtx,
  key: string,
): Promise<string | null> {
  const db = ctx.db();
  const rows = await db
    .select()
    .from(schema.adminSettings)
    .where(eq(schema.adminSettings.key, key))
    .limit(1);
  return rows[0]?.value ?? null;
}

export async function getAllSettings(
  ctx: PortalCtx,
): Promise<Record<string, string>> {
  const db = ctx.db();
  const rows = await db.select().from(schema.adminSettings);
  const out: Record<string, string> = {};
  for (const row of rows) out[row.key] = row.value;
  return out;
}

export async function setSetting(
  ctx: PortalCtx,
  key: string,
  value: string,
): Promise<void> {
  const db = ctx.db();
  await db
    .insert(schema.adminSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.adminSettings.key,
      set: { value, updatedAt: new Date() },
    });
}

/** "1" means maintenance mode is on; absent or anything else is off. */
export async function isMaintenanceMode(ctx: PortalCtx): Promise<boolean> {
  return (await getSetting(ctx, "maintenance_mode")) === "1";
}

/* ------------------------------- site modes ------------------------------- */

// Site modes (Admin → Maintenance / Settings). One mode is active at a
// time; the value lives in admin_settings under "site_mode" so it
// applies to every visitor, not just one browser. "maintenance_mode"
// is kept in sync for the older single-toggle readers: it is "1"
// exactly when the mode is "maintenance", "0" otherwise.
export const SITE_MODES = [
  "normal",
  "maintenance",
  "under_attack",
  "freeze",
] as const;

export type SiteMode = (typeof SITE_MODES)[number];

export function parseSiteMode(value: string | null | undefined): SiteMode {
  if (value && (SITE_MODES as readonly string[]).includes(value)) {
    return value as SiteMode;
  }
  return "normal";
}

/** The active site mode. A legacy "maintenance_mode" = "1" with no
 *  site_mode set reads back as "maintenance"; anything else is
 *  "normal". */
export async function getSiteMode(ctx: PortalCtx): Promise<SiteMode> {
  const raw = await getSetting(ctx, "site_mode");
  if (raw !== null) return parseSiteMode(raw);
  return (await getSetting(ctx, "maintenance_mode")) === "1"
    ? "maintenance"
    : "normal";
}

/** Stores a new mode and keeps maintenance_mode in sync. Switching
 *  modes never deletes news, comments or settings — it only changes
 *  what the public site shows and accepts. */
export async function setSiteMode(
  ctx: PortalCtx,
  mode: SiteMode,
): Promise<void> {
  await setSetting(ctx, "site_mode", mode);
  await setSetting(ctx, "maintenance_mode", mode === "maintenance" ? "1" : "0");
}

/** Freeze means the edition is paused: no new news may go live and
 *  no outbound mail or push may be triggered — not even by an admin.
 *  Draft edits and reads stay usable; only the actions that would
 *  publish or notify are refused, with the mode switch named as the
 *  way back. Maintenance keeps the panel usable (F-76), so this
 *  refuses Freeze only. */
export async function requireNotFrozen(ctx: PortalCtx): Promise<void> {
  const mode = await getSiteMode(ctx);
  if (mode === "freeze") {
    throw new Error(
      "The site is frozen right now — publishing and sending are paused. Switch the site mode back to Normal in Admin → Settings → Maintenance first.",
    );
  }
}

/* --------------------------------- misc ----------------------------------- */

export function slugify(input: string): string {
  const slug = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug.slice(0, 120) : "item";
}

