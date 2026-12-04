// Admin API — typed wrapper over the existing `./api` proxy
// (client/src/api.ts). Admin actions live in the same `Actions` object
// on the server, so `api.adminLogin(...)` etc. just work.
//
// CONTRACT (2026-12-05, reconciled against worker A's server code):
// the request/response shapes below match the zod schemas in
// server/src/admin-actions-auth.ts (auth), admin-actions-news.ts
// (adminListArticles), admin-actions-content.ts (adminListPages,
// adminAnalytics), admin-actions-ops.ts (adminListUsers,
// adminListComments), and the adminDashboard fallback in
// server/src/admin-actions.ts. Responses are enveloped
// ({ ok, error, ... }) — the proxy in ../api throws an Error carrying
// the server's error string whenever ok is false, so callers handle
// failures in .catch and treat a resolved value as success.
// IDs are NUMBERS everywhere the server returns them (users, articles,
// comments, pages, dashboard rows) — see the consistency note in
// adminGlobalSearch. adminDashboard is the lead fallback in
// server/src/admin-actions.ts (no module owns it per the spec).
//
// No password or token is ever logged here. The only credential stored
// client-side is the session token under TOKEN_KEY, per the plan.

import { api } from "../api";

/** localStorage key for the admin session token (per ADMIN-PLAN.md). */
export const ADMIN_TOKEN_KEY = "tbt-admin-token";

export function getAdminToken(): string | null {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token: string): void {
  try {
    localStorage.setItem(ADMIN_TOKEN_KEY, token);
  } catch {
    /* private mode: the session lasts for this visit only */
  }
}

export function clearAdminToken(): void {
  try {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    /* nothing to clear */
  }
}

/* ------------------------------ shared types ----------------------------- */

/** Matches userShape in server/src/admin-actions-auth.ts. */
export interface AdminUser {
  id: number;
  email: string;
  username: string;
  name: string;
  role: "super_admin" | "admin" | "editor" | "reporter" | "moderator";
  permissions: string[] | null;
  totpEnabled: boolean;
  suspended: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

/** Matches dashboardResponse in server/src/admin-actions.ts. */
export interface DashboardData {
  counts: {
    rssArticles: number;
    originals: {
      total: number;
      published: number;
      draft: number;
      pending: number;
      scheduled: number;
      archived: number;
      trashed: number;
    };
    subscribers: number;
    comments: number;
    contactsNew: number;
    users: number;
    mediaItems: number;
  };
  popular: {
    id: number;
    title: string;
    source: string;
    views: number;
    publishedAt: string;
  }[];
  recentActivity: {
    id: number;
    userId: number | null;
    action: string;
    entity: string | null;
    entityId: string | null;
    createdAt: string;
  }[];
  /** Reads per day, last 7 days — the field is `reads`, not `views`. */
  trafficByDay: { date: string; reads: number }[];
  totalViews: number;
  ga4Configured: boolean;
}

export interface GlobalSearchHit {
  id: string;
  kind: "news" | "user" | "comment" | "page";
  title: string;
  subtitle?: string;
}

/* --------------------------- admin action types -------------------------- */
/* Action names are exactly the ones in ADMIN-PLAN.md / worker A's code.  */

export interface AdminActions {
  /** Issues one bot/robot challenge: a small sum + a single-use
   *  token (10-minute expiry). The answer is never sent to the
   *  client — the server stores only its hash. */
  adminBotChallenge: (args: Record<string, never>) => Promise<{
    ok: boolean;
    challengeToken: string | null;
    question: string | null;
    expiresInSeconds: number;
  }>;
  adminSetupStatus: (args: Record<string, never>) => Promise<{
    setupComplete: boolean;
  }>;
  adminSetup: (args: {
    email: string;
    username: string;
    name: string;
    password: string;
    /** Server-issued bot-check token + the answer to its question. */
    botChallengeToken: string;
    botChallengeAnswer: string;
  }) => Promise<{
    ok: boolean;
    error: string | null;
    user: AdminUser | null;
    /** Session token — the setup wizard uses it to enable TOTP. */
    token: string | null;
    /** Base32 TOTP secret, shown once (null on failure). */
    totpSecret: string | null;
    /** otpauth:// URL for the authenticator app, shown once. */
    otpauthUrl: string | null;
    /** Recovery codes, shown once. */
    recoveryCodes: string[];
    /** Seconds until an IP lockout lifts; null when not locked out. */
    retryAfterSeconds: number | null;
  }>;
  adminLogin: (args: {
    /** Email only — the server looks the account up by email. */
    email: string;
    password: string;
    device?: string;
    ip?: string;
    /** Server-issued bot-check token + the answer to its question. */
    botChallengeToken: string;
    botChallengeAnswer: string;
  }) => Promise<{
    ok: boolean;
    error: string | null;
    requiresTotp: boolean;
    /** True when the account has no authenticator at all yet: the
     *  TOTP step cannot pass until a Super Admin resets 2FA for the
     *  account or the owner recovers via Forgot password. */
    requiresTotpSetup: boolean;
    token: string | null;
    user: AdminUser | null;
    /** Seconds until an IP lockout lifts; null when not locked out. */
    retryAfterSeconds: number | null;
  }>;
  adminVerifyTotp: (args: {
    email: string;
    /** Re-checked by the server together with the code. */
    password: string;
    /** 6-digit authenticator code, or a recovery code. */
    code: string;
    device?: string;
    ip?: string;
    /** Fresh server-issued bot-check token + answer (the TOTP step
     *  is a second login attempt, so it needs its own challenge). */
    botChallengeToken: string;
    botChallengeAnswer: string;
  }) => Promise<{
    ok: boolean;
    error: string | null;
    token: string | null;
    user: AdminUser | null;
    usedRecoveryCode: boolean;
    /** Seconds until an IP lockout lifts; null when not locked out. */
    retryAfterSeconds: number | null;
  }>;
  adminLogout: (args: { token: string }) => Promise<{ ok: boolean }>;
  adminMe: (args: { token: string }) => Promise<{
    ok: boolean;
    error: string | null;
    user: AdminUser | null;
  }>;
  /** Changes the signed-in admin's own password (checks the current
   *  one). All other sessions are revoked. */
  adminChangePassword: (args: {
    token: string;
    currentPassword: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; error: string | null }>;
  /** Starts TOTP setup / rotation: returns a fresh secret + otpauth
   *  URL. The live secret is untouched until adminEnableTotp
   *  verifies a code against the new one. */
  adminSetupTotp: (args: { token: string }) => Promise<{
    ok: boolean;
    error: string | null;
    secret: string | null;
    otpauthUrl: string | null;
  }>;
  /** Verifies a code against the secret from adminSetup/adminSetupTotp. */
  adminEnableTotp: (args: {
    token: string;
    code: string;
  }) => Promise<{ ok: boolean; error: string | null }>;
  /** Removes the signed-in admin's authenticator. Requires the
   *  current password + a valid TOTP or recovery code. */
  adminDisableTotp: (args: {
    token: string;
    password: string;
    code: string;
  }) => Promise<{ ok: boolean; error: string | null }>;
  /** Replaces the signed-in admin's recovery codes with a fresh set
   *  of 8, returned once. The old codes stop working at once. */
  adminRegenerateRecoveryCodes: (args: { token: string }) => Promise<{
    ok: boolean;
    error: string | null;
    recoveryCodes: string[];
  }>;
  /** Super Admin only: resets 2FA for one account (lost phone, or
   *  never enrolled). Returns a fresh secret + codes once. */
  adminResetUserTotp: (args: {
    token: string;
    id: number;
  }) => Promise<{
    ok: boolean;
    error: string | null;
    secret: string | null;
    otpauthUrl: string | null;
    recoveryCodes: string[];
  }>;
  adminForgotPassword: (args: {
    email: string;
    botChallengeToken: string;
    botChallengeAnswer: string;
  }) => Promise<{
    ok: boolean;
    /** Generic by design: the server returns the same { ok, error }
     *  for every email, so this never reveals account existence. */
    error: string | null;
  }>;
  adminResetPassword: (args: {
    email: string;
    code: string;
    newPassword: string;
    botChallengeToken: string;
    botChallengeAnswer: string;
  }) => Promise<{
    ok: boolean;
    error: string | null;
    /** Only set when the account had no authenticator at all: the
     *  fresh secret + codes, shown once, to enrol at next login. */
    totpSecret: string | null;
    otpauthUrl: string | null;
    recoveryCodes: string[];
  }>;
  adminDashboard: (args: { token: string }) => Promise<DashboardData>;
  adminListArticles: (args: {
    token: string;
    search?: string;
    page?: number;
    kind?: "all" | "rss" | "original";
  }) => Promise<{
    articles: {
      id: number;
      kind: "rss" | "original";
      title: string;
      section: string;
      status: string;
      views: number;
      publishedAt: string | null;
    }[];
    total: number;
  }>;
  adminListUsers: (args: {
    token: string;
    search?: string;
    page?: number;
  }) => Promise<{
    users: {
      id: number;
      name: string;
      email: string;
      username: string;
      role: string;
    }[];
    total: number;
  }>;
  adminListComments: (args: {
    token: string;
    search?: string;
    page?: number;
  }) => Promise<{
    comments: {
      id: number;
      authorName: string;
      body: string;
      articleTitle: string | null;
      status: string;
    }[];
    total: number;
  }>;
  adminListPages: (args: {
    token: string;
    search?: string;
    page?: number;
  }) => Promise<{
    pages: { id: number; title: string; slug: string }[];
    total: number;
  }>;
}

/**
 * The typed admin client. It IS the existing `api` proxy — the cast is
 * only needed until worker A's admin actions exist in the `Actions`
 * type, at which point this cast can be dropped and `api` used directly.
 */
export const adminApi: AdminActions = api as unknown as AdminActions;

/**
 * Run the four list actions for the shell's global search.
 *
 * ID CONSISTENCY (coordinator note, resolved): the server returns
 * NUMERIC ids for articles/users/comments/pages, and worker D's pages
 * use numbers throughout. Search hits keep a STRING id only because
 * B4's GlobalSearchTarget defines `id: string` — the numeric server
 * id is coerced with String() here, at this one boundary, and nothing
 * else in the admin client treats ids as strings.
 */
export async function adminGlobalSearch(
  token: string,
  query: string,
): Promise<GlobalSearchHit[]> {
  const q = query.trim();
  if (!q) return [];
  const [news, users, comments, pages] = await Promise.all([
    adminApi.adminListArticles({ token, search: q, page: 1 }),
    adminApi.adminListUsers({ token, search: q, page: 1 }),
    adminApi.adminListComments({ token, search: q, page: 1 }),
    adminApi.adminListPages({ token, search: q, page: 1 }),
  ]);
  const hits: GlobalSearchHit[] = [];
  for (const a of news.articles.slice(0, 5)) {
    hits.push({
      id: String(a.id),
      kind: "news",
      title: a.title,
      subtitle: a.section ?? a.status,
    });
  }
  for (const u of users.users.slice(0, 5)) {
    hits.push({
      id: String(u.id),
      kind: "user",
      title: u.name,
      subtitle: u.email,
    });
  }
  for (const c of comments.comments.slice(0, 5)) {
    hits.push({
      id: String(c.id),
      kind: "comment",
      title: c.body.slice(0, 80),
      subtitle: c.articleTitle ?? c.authorName,
    });
  }
  for (const p of pages.pages.slice(0, 5)) {
    hits.push({ id: String(p.id), kind: "page", title: p.title, subtitle: p.slug });
  }
  return hits;
}
