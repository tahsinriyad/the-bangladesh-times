// Admin auth actions for The Bangladesh Times admin panel.
//
// This is the auth half of the admin actions (see ADMIN-PLAN.md). It
// exports `authAdminActions`, a record of PortalActionDef definitions
// in the same definePortalAction / zod pattern as server/src/actions.ts.
// The Sector A lead merges it into `Actions` alongside the rest of
// server/src/admin-actions.ts.
//
// Auth logic itself lives in ./admin-auth.ts (scrypt passwords,
// sessions, TOTP, recovery codes, audit log); this file only wires
// those helpers to action definitions and the admin_* tables in
// ./schema.ts. Passwords and codes are never logged, never stored in
// plaintext, and never returned except where the plan explicitly says
// so (TOTP secret + recovery codes, shown once at setup).
//
// Note: this file deliberately uses definePortalAction + explicit
// requireAdmin / auditLog calls rather than the defineAdminAction
// wrapper in admin-auth.ts, because the wrapper writes the action's
// args (minus the token) into the audit log — and these actions'
// args contain passwords and codes, which must never reach the audit
// log. Audit details here are hand-picked and secret-free.

import { z } from "zod";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import {
  definePortalAction,
  type PortalActionDef,
  type PortalCtx,
} from "./portal-context.js";
import {
  auditLog,
  consumeRecoveryCode,
  createAdminSession,
  ensurePendingTotpColumn,
  generateRecoveryCodes,
  generateResetCode,
  generateTotpSecret,
  hashPassword,
  hashResetCode,
  logLoginAttempt,
  parseRecoveryHashes,
  publicAdminUser,
  requireAdmin,
  revokeAdminSessions,
  totpUri,
  verifyPassword,
  verifyTotp,
  verifyTotpStep,
  type AdminContext,
} from "./admin-auth.js";
import {
  enforceBotCheck,
  issueBotChallenge,
  requestIp,
} from "./admin-botcheck.js";
import * as schema from "./schema.js";

type AdminUserRow = typeof schema.adminUsers.$inferSelect;

/* --------------------------------- helpers -------------------------------- */

// Forgot-password attempts are throttled separately from login
// failures: a reset request tests no credential, so counting it
// towards the login lockout would let anyone lock the real admin
// out of login by spamming forgot-password with their email.
// The throttle below counts only these rows (reason
// "forgot_password", success 0) in the last 15 minutes.
const FORGOT_WINDOW_MS = 15 * 60 * 1000;
const MAX_FORGOT_PER_EMAIL = 5;
const MAX_FORGOT_PER_IP = 10;

async function countRecentForgotAttempts(
  ctx: PortalCtx,
  ip: string,
  email: string,
): Promise<{ byIp: number; byEmail: number }> {
  const db = ctx.db();
  const since = new Date(Date.now() - FORGOT_WINDOW_MS);
  const base = and(
    sql`${schema.adminLoginHistory.success} = 0`,
    sql`${schema.adminLoginHistory.reason} = 'forgot_password'`,
    sql`${schema.adminLoginHistory.createdAt} >= ${since.getTime()}`,
  );
  const countRows = async (extra: ReturnType<typeof sql>) => {
    const rows = await db
      .select({ n: sql<number>`count(*)` })
      .from(schema.adminLoginHistory)
      .where(and(base, extra));
    return rows[0]?.n ?? 0;
  };
  const byIp = ip
    ? await countRows(sql`${schema.adminLoginHistory.ip} = ${ip}`)
    : 0;
  const byEmail = await countRows(
    sql`${schema.adminLoginHistory.email} = ${email}`,
  );
  return { byIp, byEmail };
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

async function findUserByEmail(
  ctx: PortalCtx,
  email: string,
): Promise<AdminUserRow | null> {
  const db = ctx.db();
  const rows = await db
    .select()
    .from(schema.adminUsers)
    .where(eq(schema.adminUsers.email, email.toLowerCase().trim()))
    .limit(1);
  return rows[0] ?? null;
}

// Loads the full account row (password hash, TOTP secret, recovery
// hashes) for a session that requireAdmin already validated.
// requireAdmin returns only the public profile, which is not enough
// for password / TOTP checks.
async function loadUserRow(
  ctx: PortalCtx,
  admin: AdminContext,
): Promise<AdminUserRow | null> {
  const db = ctx.db();
  const rows = await db
    .select()
    .from(schema.adminUsers)
    .where(eq(schema.adminUsers.id, admin.user.id))
    .limit(1);
  return rows[0] ?? null;
}

async function countAdmins(ctx: PortalCtx): Promise<number> {
  const db = ctx.db();
  const rows = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.adminUsers);
  return rows[0]?.n ?? 0;
}

// Creates a session for a verified login, stamps the last-login time,
// and audits the login. The token is returned to the caller; only its
// hash ever reaches the database (see createAdminSession).
async function issueSession(
  ctx: PortalCtx,
  user: AdminUserRow,
  device: string,
  ip: string,
): Promise<string> {
  const db = ctx.db();
  const { token } = await createAdminSession(ctx, user.id, device, ip);
  await db
    .update(schema.adminUsers)
    .set({ lastLoginAt: new Date(), updatedAt: new Date() })
    .where(eq(schema.adminUsers.id, user.id));
  await auditLog(ctx, user.id, "admin.login", "admin_user", user.id, {
    email: user.email,
  });
  return token;
}

/* ------------------------------ shared shapes ----------------------------- */

const tokenRequest = z.object({ token: z.string().min(1) });

// Matches publicAdminUser in admin-auth.ts: everything the client may
// show, and nothing secret (no password hash, TOTP secret, or
// recovery-code hashes). permissions is null when no override is
// stored and the role defaults apply.
const userShape = z.object({
  id: z.number(),
  email: z.string(),
  username: z.string(),
  name: z.string(),
  role: z.string(),
  permissions: z.array(z.string()).nullable(),
  totpEnabled: z.boolean(),
  suspended: z.boolean(),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
});

// The bot/robot check every login + setup attempt must carry
// (server/src/admin-botcheck.ts): the server-issued, single-use
// challenge token and the human's answer to its arithmetic question.
// A request without a valid pair is rejected before any password is
// checked — a client-side boolean is never trusted.
const botCheckRequest = {
  botChallengeToken: z.string().min(1),
  botChallengeAnswer: z.string().min(1).max(10),
};

// Seconds until an IP lockout lifts; null when not locked out.
const retryAfterField = z.number().nullable();

// The login / TOTP responses share this envelope: a failed credential
// check is an honest { ok: false, error } rather than a thrown error,
// so the client can show "wrong email or password" without a 500.
const authResult = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  requiresTotp: z.boolean(),
  /** True when the account has never enrolled an authenticator at
   *  all (no TOTP secret stored): the TOTP step cannot pass until a
   *  Super Admin resets 2FA for the account or the owner recovers
   *  via the forgot-password flow. */
  requiresTotpSetup: z.boolean(),
  token: z.string().nullable(),
  user: userShape.nullable(),
  retryAfterSeconds: retryAfterField,
});

/* ------------------------------ auth actions ------------------------------ */

export const authAdminActions: Record<string, PortalActionDef> = {
  adminBotChallenge: definePortalAction({
    description:
      "Issues one bot/robot challenge for the admin login or setup page: a small arithmetic question the human answers. Returns the server-issued, single-use challenge token (10-minute expiry) and the question text. The answer is never sent to the client — only its hash is stored, and the challenge is consumed on the first verification attempt.",
    request: z.object({}),
    response: z.object({
      ok: z.boolean(),
      challengeToken: z.string().nullable(),
      question: z.string().nullable(),
      expiresInSeconds: z.number(),
    }),
    async handler(ctx) {
      const challenge = await issueBotChallenge(
        ctx,
        ctx.clientIp ?? null,
      );
      return {
        ok: true,
        challengeToken: challenge.token,
        question: challenge.question,
        expiresInSeconds: challenge.expiresInSeconds,
      };
    },
  }),

  adminSetupStatus: definePortalAction({
    description:
      "Reports whether the first admin account already exists. The setup page calls this on load: when setupComplete is false it shows the first-admin form, otherwise it redirects to login.",
    request: z.object({}),
    response: z.object({ setupComplete: z.boolean() }),
    async handler(ctx) {
      return { setupComplete: (await countAdmins(ctx)) > 0 };
    },
  }),

  adminSetup: definePortalAction({
    description:
      "Creates the first (Super Admin) account. Only works while admin_users is empty — afterwards it fails, so there is no way to mint a second super admin through this action. Returns the TOTP secret and recovery codes exactly once, plus a session token so the setup wizard can continue straight to enabling TOTP.",
    request: z.object({
      email: z.string().email(),
      username: z.string().min(3).max(50),
      name: z.string().min(1).max(100),
      password: z.string().min(8).max(128),
      ...botCheckRequest,
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      user: userShape.nullable(),
      token: z.string().nullable(),
      totpSecret: z.string().nullable(),
      otpauthUrl: z.string().nullable(),
      recoveryCodes: z.array(z.string()),
      retryAfterSeconds: retryAfterField,
    }),
    async handler(ctx, args) {
      const email = args.email.toLowerCase().trim();
      const ip = requestIp(ctx);
      const device = ctx.userAgent ?? "";
      // Bot check + IP lockout first: no setup attempt is accepted
      // without a passed challenge, even the first-admin one.
      const gate = await enforceBotCheck(ctx, args, email, ip, device);
      // NOTE: `gate.ok === false`, not `!gate.ok`: Vercel's function
      // typecheck runs without strictNullChecks, where negated-
      // discriminant narrowing fails and every access below errors
      // TS2339 (the build still succeeds, but the log fills with
      // phantom errors). `=== false` narrows under both modes.
      if (gate.ok === false) {
        return {
          ok: false,
          error: gate.error,
          user: null,
          token: null,
          totpSecret: null,
          otpauthUrl: null,
          recoveryCodes: [],
          retryAfterSeconds: gate.retryAfterSeconds,
        };
      }
      if ((await countAdmins(ctx)) > 0) {
        return {
          ok: false,
          error: "setup_already_complete",
          user: null,
          token: null,
          totpSecret: null,
          otpauthUrl: null,
          recoveryCodes: [],
          retryAfterSeconds: null,
        };
      }
      const db = ctx.db();
      const secret = generateTotpSecret();
      const otpauthUrl = totpUri(secret, email);
      const { codes: recoveryCodes, hashed } = generateRecoveryCodes();
      // Re-check immediately before the insert: two setup requests
      // racing each other must not mint two Super Admins.
      if ((await countAdmins(ctx)) > 0) {
        return {
          ok: false,
          error: "setup_already_complete",
          user: null,
          token: null,
          totpSecret: null,
          otpauthUrl: null,
          recoveryCodes: [],
          retryAfterSeconds: null,
        };
      }
      const inserted = await db
        .insert(schema.adminUsers)
        .values({
          email,
          username: args.username.trim(),
          name: args.name.trim(),
          passwordHash: hashPassword(args.password),
          role: "super_admin",
          permissions: null,
          totpSecret: secret,
          totpEnabled: 0,
          recoveryCodes: JSON.stringify(hashed),
          suspended: 0,
        })
        .returning();
      const user = inserted[0];
      if (!user) {
        return {
          ok: false,
          error: "setup_failed",
          user: null,
          token: null,
          totpSecret: null,
          otpauthUrl: null,
          recoveryCodes: [],
          retryAfterSeconds: null,
        };
      }
      // The TOTP secret is stored but not yet enabled: the setup
      // wizard enables it with adminEnableTotp using this token.
      const token = await issueSession(ctx, user, "setup", "");
      await auditLog(ctx, user.id, "admin.setup", "admin_user", user.id, {
        email: user.email,
        username: user.username,
      });
      return {
        ok: true,
        error: null,
        user: publicAdminUser(user),
        token,
        totpSecret: secret,
        otpauthUrl,
        recoveryCodes,
        retryAfterSeconds: null,
      };
    },
  }),

  adminLogin: definePortalAction({
    description:
      "Logs an admin in with email and password. A password alone NEVER creates a session: when the account has TOTP enabled the response says requiresTotp and the client must call adminVerifyTotp — and the same holds for an account that has never enrolled TOTP yet (a stored secret means the first TOTP verification enrols it; an account with no secret at all reports requiresTotpSetup and must be enrolled by a Super Admin or via the forgot-password recovery). Every attempt (success or failure) is written to admin_login_history. Suspended accounts are rejected. A bot/robot challenge (adminBotChallenge) must be passed first, and after 5 failed attempts from one IP in 15 minutes the IP is locked out.",
    request: z.object({
      email: z.string().email(),
      password: z.string().min(1).max(128),
      device: z.string().max(500).optional(),
      ip: z.string().max(100).optional(),
      ...botCheckRequest,
    }),
    response: authResult,
    async handler(ctx, args) {
      const email = args.email.toLowerCase().trim();
      // The transport-supplied IP wins over the client-claimed one;
      // the device falls back to the transport User-Agent.
      const ip = requestIp(ctx, args.ip);
      const device = ctx.userAgent ?? args.device ?? "";
      const fail = (
        reason: string,
        retryAfterSeconds: number | null = null,
      ): z.infer<typeof authResult> => ({
        ok: false,
        error: reason,
        requiresTotp: false,
        requiresTotpSetup: false,
        token: null,
        user: null,
        retryAfterSeconds,
      });
      // Bot check + IP lockout before any password is checked.
      const gate = await enforceBotCheck(ctx, args, email, ip, device);
      if (gate.ok === false) {
        return fail(gate.error, gate.retryAfterSeconds);
      }
      const user = await findUserByEmail(ctx, email);
      if (!user) {
        await logLoginAttempt(ctx, null, email, false, "unknown_email", ip, device);
        return fail("invalid_credentials");
      }
      if (user.suspended === 1) {
        await logLoginAttempt(ctx, user.id, email, false, "account_suspended", ip, device);
        // Generic error on purpose: "account_suspended" would tell
        // anyone probing that this email belongs to an admin.
        return fail("invalid_credentials");
      }
      if (!verifyPassword(args.password, user.passwordHash)) {
        await logLoginAttempt(ctx, user.id, email, false, "wrong_password", ip, device);
        return fail("invalid_credentials");
      }
      // H4: password alone never logs in — with TOTP enabled, with a
      // stored-but-unverified secret, or with no secret at all, no
      // session is created here. The second factor (TOTP code, or a
      // one-time recovery code) is always verified by adminVerifyTotp
      // first. The login only counts once that step succeeds.
      return {
        ok: true,
        error: null,
        requiresTotp: true,
        requiresTotpSetup: !user.totpSecret,
        token: null,
        user: publicAdminUser(user),
        retryAfterSeconds: null,
      };
    },
  }),

  adminVerifyTotp: definePortalAction({
    description:
      "Second step of login for every account: re-checks the password, then accepts either the current 6-digit TOTP code (±1 step window) or one of the account's recovery codes. A used recovery code is consumed — it can never be used again. On success a session is created. An account that has a stored TOTP secret but has never verified it enrols on the first valid TOTP code (totpEnabled flips on); an account with no secret at all is rejected with totp_not_setup and must be enrolled by a Super Admin (adminResetUserTotp) or via the forgot-password recovery. A fresh bot/robot challenge must be passed first, and the same 5-failed-attempts-per-IP lockout applies.",
    request: z.object({
      email: z.string().email(),
      password: z.string().min(1).max(128),
      code: z.string().min(6).max(64),
      device: z.string().max(500).optional(),
      ip: z.string().max(100).optional(),
      ...botCheckRequest,
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      token: z.string().nullable(),
      user: userShape.nullable(),
      usedRecoveryCode: z.boolean(),
      retryAfterSeconds: retryAfterField,
    }),
    async handler(ctx, args) {
      const email = args.email.toLowerCase().trim();
      const ip = requestIp(ctx, args.ip);
      const device = ctx.userAgent ?? args.device ?? "";
      const code = args.code.trim();
      const fail = (error: string, retryAfterSeconds: number | null = null) => ({
        ok: false,
        error,
        token: null,
        user: null,
        usedRecoveryCode: false,
        retryAfterSeconds,
      });
      // Fresh bot check + IP lockout before the password/code are checked.
      const gate = await enforceBotCheck(ctx, args, email, ip, device);
      if (gate.ok === false) {
        return fail(gate.error, gate.retryAfterSeconds);
      }
      const user = await findUserByEmail(ctx, email);
      if (!user || !verifyPassword(args.password, user.passwordHash)) {
        await logLoginAttempt(ctx, user?.id ?? null, email, false, "invalid_credentials", ip, device);
        return fail("invalid_credentials");
      }
      if (user.suspended === 1) {
        await logLoginAttempt(ctx, user.id, email, false, "account_suspended", ip, device);
        // Generic error on purpose: "account_suspended" would tell
        // anyone who already knows the password that the account
        // exists and is suspended.
        return fail("invalid_credentials");
      }
      if (!user.totpSecret) {
        // H4: no authenticator exists for this account, so there is
        // nothing to verify against — and no self-service enrolment
        // from a bare password, or a password-only attacker could
        // enrol their own authenticator and lock the real owner out.
        await logLoginAttempt(ctx, user.id, email, false, "totp_not_setup", ip, device);
        return fail("totp_not_setup");
      }
      let usedRecoveryCode = false;
      let usedTotpCode = false;
      const totpStep = verifyTotpStep(user.totpSecret, code);
      if (totpStep === null) {
        // Not a valid TOTP code — try the recovery codes.
        const remaining = consumeRecoveryCode(
          parseRecoveryHashes(user.recoveryCodes),
          code,
        );
        if (remaining === null) {
          await logLoginAttempt(ctx, user.id, email, false, "invalid_totp", ip, device);
          return fail("invalid_code");
        }
        // Consume the recovery code so it cannot be reused.
        const db = ctx.db();
        await db
          .update(schema.adminUsers)
          .set({
            recoveryCodes: JSON.stringify(remaining),
            updatedAt: new Date(),
          })
          .where(eq(schema.adminUsers.id, user.id));
        usedRecoveryCode = true;
      } else {
        // Replay guard: a code from this step (or earlier) was
        // already used to log in — one 6-digit code mints one
        // session. The authenticator's next code works normally.
        if (user.totpLastStep !== null && totpStep <= user.totpLastStep) {
          await logLoginAttempt(ctx, user.id, email, false, "invalid_totp", ip, device);
          return fail("invalid_code");
        }
        usedTotpCode = true;
        const db = ctx.db();
        await db
          .update(schema.adminUsers)
          .set({ totpLastStep: totpStep, updatedAt: new Date() })
          .where(eq(schema.adminUsers.id, user.id));
      }
      // First valid TOTP code for a never-enrolled account enrols it:
      // from here on the account is TOTP-enforced like any other.
      if (usedTotpCode && user.totpEnabled !== 1) {
        const db = ctx.db();
        await db
          .update(schema.adminUsers)
          .set({ totpEnabled: 1, updatedAt: new Date() })
          .where(eq(schema.adminUsers.id, user.id));
      }
      const token = await issueSession(ctx, user, device, ip);
      await logLoginAttempt(
        ctx,
        user.id,
        email,
        true,
        usedRecoveryCode ? "recovery_code" : null,
        ip,
        device,
      );
      return {
        ok: true,
        error: null,
        token,
        user: publicAdminUser({ ...user, totpEnabled: usedTotpCode ? 1 : user.totpEnabled }),
        usedRecoveryCode,
        retryAfterSeconds: null,
      };
    },
  }),

  adminLogout: definePortalAction({
    description:
      "Ends the session behind the given token. Idempotent: an already-invalid token still returns ok, so the client can always clear its local session.",
    request: tokenRequest,
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      try {
        const admin = await requireAdmin(ctx, args.token);
        const db = ctx.db();
        await db
          .delete(schema.adminSessions)
          .where(eq(schema.adminSessions.id, admin.sessionId));
        await auditLog(ctx, admin.user.id, "admin.logout", "admin_session", admin.sessionId, {});
      } catch {
        // Unknown or expired token: nothing to revoke, still ok.
      }
      return { ok: true };
    },
  }),

  adminMe: definePortalAction({
    description:
      "Returns the signed-in admin's own profile (role, permissions, TOTP state). Used by the admin shell on load to decide what the user may see.",
    request: tokenRequest,
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      user: userShape.nullable(),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      return { ok: true, error: null, user: admin.user };
    },
  }),

  adminChangePassword: definePortalAction({
    description:
      "Changes the signed-in admin's password after checking the current one. All other sessions are revoked, so a password change also signs the account out everywhere else.",
    request: z.object({
      token: z.string().min(1),
      currentPassword: z.string().min(1).max(128),
      newPassword: z.string().min(8).max(128),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      const user = await loadUserRow(ctx, admin);
      if (!user) {
        return { ok: false, error: "account_not_found" };
      }
      if (!verifyPassword(args.currentPassword, user.passwordHash)) {
        return { ok: false, error: "wrong_current_password" };
      }
      const db = ctx.db();
      await db
        .update(schema.adminUsers)
        .set({ passwordHash: hashPassword(args.newPassword), updatedAt: new Date() })
        .where(eq(schema.adminUsers.id, user.id));
      // Revoke every session except the one making this call (H1).
      await revokeAdminSessions(ctx, user.id, admin.sessionId);
      await auditLog(ctx, user.id, "admin.change_password", "admin_user", user.id, {});
      return { ok: true, error: null };
    },
  }),

  adminSetupTotp: definePortalAction({
    description:
      "Starts TOTP setup (or a rotation) for the signed-in admin: generates a fresh secret and otpauth:// URL (shown as a QR code plus the manual secret) and stores it as the PENDING secret only. The live secret and totpEnabled are never touched here, so starting setup can never switch 2FA off — an account with TOTP enabled stays enforced with its old secret until adminEnableTotp verifies a code against the new one (H3).",
    request: tokenRequest,
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      secret: z.string().nullable(),
      otpauthUrl: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      await ensurePendingTotpColumn(ctx);
      const secret = generateTotpSecret();
      const otpauthUrl = totpUri(secret, admin.user.email);
      const db = ctx.db();
      await db
        .update(schema.adminUsers)
        .set({ pendingTotpSecret: secret, updatedAt: new Date() })
        .where(eq(schema.adminUsers.id, admin.user.id));
      await auditLog(ctx, admin.user.id, "admin.totp_setup", "admin_user", admin.user.id, {});
      return { ok: true, error: null, secret, otpauthUrl };
    },
  }),

  adminEnableTotp: definePortalAction({
    description:
      "Finishes TOTP setup: verifies a code from the authenticator app against the PENDING secret stored by adminSetupTotp (or the live secret when no rotation is pending) and only then promotes the pending secret to the live secret and turns TOTP enforcement on. A wrong code enables nothing and leaves the previous 2FA state exactly as it was.",
    request: z.object({
      token: z.string().min(1),
      code: z.string().min(6).max(8),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      await ensurePendingTotpColumn(ctx);
      const user = await loadUserRow(ctx, admin);
      const secret = user?.pendingTotpSecret ?? user?.totpSecret;
      if (!user || !secret) {
        return { ok: false, error: "totp_not_started" };
      }
      if (!verifyTotp(secret, args.code.trim())) {
        return { ok: false, error: "invalid_code" };
      }
      const db = ctx.db();
      await db
        .update(schema.adminUsers)
        .set({
          totpSecret: secret,
          pendingTotpSecret: null,
          totpEnabled: 1,
          updatedAt: new Date(),
        })
        .where(eq(schema.adminUsers.id, user.id));
      await auditLog(ctx, user.id, "admin.totp_enable", "admin_user", user.id, {});
      return { ok: true, error: null };
    },
  }),

  adminDisableTotp: definePortalAction({
    description:
      "Removes the signed-in admin's authenticator (disable / replace 2FA). Requires the current password AND a valid TOTP code or a one-time recovery code, so a hijacked session alone cannot strip the second factor. The secret, any pending secret and the recovery codes are all cleared, other sessions are revoked, and the account must be re-enrolled with adminSetupTotp + adminEnableTotp before the next login can pass the TOTP step.",
    request: z.object({
      token: z.string().min(1),
      password: z.string().min(1).max(128),
      code: z.string().min(6).max(64),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      const user = await loadUserRow(ctx, admin);
      if (!user) {
        return { ok: false, error: "account_not_found" };
      }
      if (!verifyPassword(args.password, user.passwordHash)) {
        return { ok: false, error: "wrong_password" };
      }
      if (!user.totpSecret) {
        return { ok: false, error: "totp_not_enabled" };
      }
      let ok = verifyTotp(user.totpSecret, args.code.trim());
      let remaining: string[] | null = null;
      if (!ok) {
        remaining = consumeRecoveryCode(
          parseRecoveryHashes(user.recoveryCodes),
          args.code.trim(),
        );
        ok = remaining !== null;
      }
      if (!ok) {
        return { ok: false, error: "invalid_code" };
      }
      const db = ctx.db();
      await ensurePendingTotpColumn(ctx);
      await db
        .update(schema.adminUsers)
        .set({
          totpSecret: null,
          pendingTotpSecret: null,
          totpEnabled: 0,
          recoveryCodes: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.adminUsers.id, user.id));
      // A 2FA change is security-sensitive: every other session dies.
      await revokeAdminSessions(ctx, user.id, admin.sessionId);
      await auditLog(ctx, user.id, "admin.totp_disable", "admin_user", user.id, {});
      return { ok: true, error: null };
    },
  }),

  adminResetUserTotp: definePortalAction({
    description:
      "Super Admin only: resets two-factor authentication for one admin account (lost phone, or an account that never enrolled). Generates a fresh TOTP secret and 8 recovery codes, stores the secret unenrolled (totpEnabled off), and returns the secret + codes exactly once for the Super Admin to hand to the account owner over a trusted channel. The owner's next login verifies a code against the new secret, which enrols it. Revokes all of the target's sessions, so a lost phone's sessions die at once.",
    request: z.object({
      token: z.string().min(1),
      userId: z.number().int().positive().optional(),
      // The Users page sends `id`.
      id: z.number().int().positive().optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      secret: z.string().nullable(),
      otpauthUrl: z.string().nullable(),
      recoveryCodes: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      if (admin.user.role !== "super_admin") {
        return {
          ok: false,
          error: "only_super_admin",
          secret: null,
          otpauthUrl: null,
          recoveryCodes: [],
        };
      }
      const userId = args.userId ?? args.id;
      if (userId === undefined) {
        return {
          ok: false,
          error: "user_id_required",
          secret: null,
          otpauthUrl: null,
          recoveryCodes: [],
        };
      }
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.adminUsers)
        .where(eq(schema.adminUsers.id, userId))
        .limit(1);
      const target = rows[0];
      if (!target) {
        return {
          ok: false,
          error: "account_not_found",
          secret: null,
          otpauthUrl: null,
          recoveryCodes: [],
        };
      }
      await ensurePendingTotpColumn(ctx);
      const secret = generateTotpSecret();
      const { codes: recoveryCodes, hashed } = generateRecoveryCodes();
      await db
        .update(schema.adminUsers)
        .set({
          totpSecret: secret,
          pendingTotpSecret: null,
          totpEnabled: 0,
          recoveryCodes: JSON.stringify(hashed),
          updatedAt: new Date(),
        })
        .where(eq(schema.adminUsers.id, userId));
      await revokeAdminSessions(ctx, userId);
      await auditLog(ctx, admin.user.id, "admin.totp_reset_user", "admin_user", userId, {
        email: target.email,
      });
      return {
        ok: true,
        error: null,
        secret,
        otpauthUrl: totpUri(secret, target.email),
        recoveryCodes,
      };
    },
  }),

  adminRegenerateRecoveryCodes: definePortalAction({
    description:
      "Replaces the signed-in admin's recovery codes with a fresh set of 8. The old codes stop working at once; the new codes are returned exactly once and must be shown to the user to save.",
    request: tokenRequest,
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      recoveryCodes: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      const { codes: recoveryCodes, hashed } = generateRecoveryCodes();
      const db = ctx.db();
      await db
        .update(schema.adminUsers)
        .set({
          recoveryCodes: JSON.stringify(hashed),
          updatedAt: new Date(),
        })
        .where(eq(schema.adminUsers.id, admin.user.id));
      await auditLog(ctx, admin.user.id, "admin.recovery_codes_regenerate", "admin_user", admin.user.id, {});
      return { ok: true, error: null, recoveryCodes };
    },
  }),

  adminForgotPassword: definePortalAction({
    description:
      "Starts a password reset for an existing, active admin only. The response is ALWAYS the same generic { ok: true, error: null } — whether the email belongs to an admin or not, whether the account is suspended, and whether the email actually went out — so the action can never reveal whether an address has an account. Unknown or suspended emails get no code, no email, and no row; a real send failure for a real admin is logged internally instead of being returned (the panel's Resend status page is where the admin sees the sender is not configured). A bot/robot challenge must be passed first, and requests are throttled per IP and per email (5 per email / 10 per IP in 15 minutes) and logged to admin_login_history.",
    request: z.object({
      email: z.string().email(),
      ip: z.string().max(100).optional(),
      ...botCheckRequest,
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
    }),
    privileged: ["sendBriefingEmail"],
    async handler(ctx, args) {
      const startedAt = Date.now();
      const email = args.email.toLowerCase().trim();
      const ip = requestIp(ctx, args.ip);
      const device = ctx.userAgent ?? "";
      // Bot check + IP lockout before anything else. The gate's
      // errors are the same for every email, so they leak nothing.
      const gate = await enforceBotCheck(ctx, args, email, ip, device);
      if (gate.ok === false) {
        return { ok: false, error: gate.error };
      }
      // Per-email / per-IP throttle for reset requests.
      const attempts = await countRecentForgotAttempts(ctx, ip, email);
      if (
        attempts.byEmail >= MAX_FORGOT_PER_EMAIL ||
        attempts.byIp >= MAX_FORGOT_PER_IP
      ) {
        await logLoginAttempt(ctx, null, email, false, "rate_limited", ip, device);
        return { ok: false, error: "too_many_attempts" };
      }
      const user = await findUserByEmail(ctx, email);
      // One uniform log row for every request (admin-only history):
      // it records that a reset was requested, never the outcome.
      await logLoginAttempt(ctx, user?.id ?? null, email, false, "forgot_password", ip, device);
      if (!user || user.suspended === 1) {
        // No account, or a suspended one: no code, no row, no
        // email — ever. Burn roughly the same work as the real
        // path (a dummy hash + a short pause) so the timing does
        // not give away whether the address exists either.
        hashResetCode(generateResetCode());
        await sleep(500);
        return { ok: true, error: null };
      }
      const db = ctx.db();
      const code = generateResetCode();
      // Invalidate any earlier unused codes for this user first.
      await db
        .delete(schema.passwordResets)
        .where(
          and(
            eq(schema.passwordResets.userId, user.id),
            eq(schema.passwordResets.used, 0),
          ),
        );
      const inserted = await db
        .insert(schema.passwordResets)
        .values({
          userId: user.id,
          codeHash: hashResetCode(code),
          expiresAt: new Date(Date.now() + 15 * 60 * 1000),
          used: 0,
        })
        .returning();
      const resetRow = inserted[0];
      let result: { ok: boolean; error: string | null };
      try {
        result = await ctx.executePrivileged("sendBriefingEmail", {
          recipients: [user.email],
          subject: "Your Bangladesh Times admin password reset code",
          body:
            `Hello ${user.name},\n\n` +
            `Your password reset code for The Bangladesh Times admin panel is:\n\n${code}\n\n` +
            `It expires in 15 minutes and can be used once. If you did not ask for a password reset, ignore this email — your password has not changed.\n\n— The Bangladesh Times`,
        });
      } catch (err) {
        result = {
          ok: false,
          error: err instanceof Error ? err.message : "Email send failed",
        };
      }
      if (!result.ok) {
        // The code must not linger when the email never went out.
        if (resetRow) {
          await db
            .delete(schema.passwordResets)
            .where(eq(schema.passwordResets.id, resetRow.id));
        }
        // Logged internally only — the caller still gets the same
        // generic response, so a missing Resend key (or any send
        // failure) cannot be used to probe which emails are admins.
        await logLoginAttempt(ctx, user.id, email, false, "forgot_password_send_failed", ip, device);
      }
      // Timing floor (H5): the unknown-email branch sleeps 500 ms,
      // so the real branch pads to at least the same total — a fast
      // send failure must not make real accounts measurably quicker
      // than non-existent ones.
      const elapsed = Date.now() - startedAt;
      if (elapsed < 500) await sleep(500 - elapsed);
      return { ok: true, error: null };
    },
  }),

  adminResetPassword: definePortalAction({
    description:
      "Completes a password reset with the 6-digit code emailed by adminForgotPassword. The code must match the latest unused, unexpired code for the account; on success the password is set, the code is marked used, and every session for the account is revoked. Every failure — unknown email, no code, wrong code, expired code — returns the same single error \"invalid_code\", so the action never reveals whether an address has an account or a code exists for it. A fresh bot/robot challenge must be passed first, and failed attempts are logged and count towards the IP lockout. When the account never enrolled an authenticator (no TOTP secret at all), a fresh secret + recovery codes are returned once in the response so the owner can enrol TOTP at the next login instead of being locked out — this only ever happens after the emailed code proved ownership of the account.",
    request: z.object({
      email: z.string().email(),
      code: z.string().regex(/^\d{6}$/),
      newPassword: z.string().min(8).max(128),
      ip: z.string().max(100).optional(),
      ...botCheckRequest,
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      /** Only set when the account had no TOTP secret at all: the
       *  fresh secret + codes, shown once, to enrol at next login. */
      totpSecret: z.string().nullable(),
      otpauthUrl: z.string().nullable(),
      recoveryCodes: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const email = args.email.toLowerCase().trim();
      const ip = requestIp(ctx, args.ip);
      const device = ctx.userAgent ?? "";
      const gate = await enforceBotCheck(ctx, args, email, ip, device);
      if (gate.ok === false) {
        return { ok: false, error: gate.error, totpSecret: null, otpauthUrl: null, recoveryCodes: [] };
      }
      const user = await findUserByEmail(ctx, email);
      // One generic error for every failure below — unknown email,
      // no live code, and a wrong code are indistinguishable.
      const fail = async () => {
        await logLoginAttempt(ctx, user?.id ?? null, email, false, "password_reset_failed", ip, device);
        return { ok: false, error: "invalid_code", totpSecret: null, otpauthUrl: null, recoveryCodes: [] };
      };
      if (!user) {
        return fail();
      }
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.passwordResets)
        .where(
          and(
            eq(schema.passwordResets.userId, user.id),
            eq(schema.passwordResets.used, 0),
            gt(schema.passwordResets.expiresAt, new Date()),
          ),
        )
        .orderBy(desc(schema.passwordResets.createdAt))
        .limit(1);
      const resetRow = rows[0];
      if (!resetRow) {
        return fail();
      }
      if (resetRow.codeHash !== hashResetCode(args.code)) {
        return fail();
      }
      await db
        .update(schema.passwordResets)
        .set({ used: 1 })
        .where(eq(schema.passwordResets.id, resetRow.id));
      await db
        .update(schema.adminUsers)
        .set({ passwordHash: hashPassword(args.newPassword), updatedAt: new Date() })
        .where(eq(schema.adminUsers.id, user.id));
      await revokeAdminSessions(ctx, user.id);
      await auditLog(ctx, user.id, "admin.password_reset", "admin_user", user.id, {
        email: user.email,
      });
      // Never-enrolled account (no TOTP secret at all): hand the
      // owner a fresh secret + recovery codes once, so the next
      // login can enrol TOTP instead of dead-ending at
      // totp_not_setup. Accounts that already have a secret keep it
      // — a password reset never weakens an enrolled authenticator.
      if (!user.totpSecret) {
        const secret = generateTotpSecret();
        const { codes: recoveryCodes, hashed } = generateRecoveryCodes();
        await db
          .update(schema.adminUsers)
          .set({
            totpSecret: secret,
            totpEnabled: 0,
            recoveryCodes: JSON.stringify(hashed),
            updatedAt: new Date(),
          })
          .where(eq(schema.adminUsers.id, user.id));
        return {
          ok: true,
          error: null,
          totpSecret: secret,
          otpauthUrl: totpUri(secret, user.email),
          recoveryCodes,
        };
      }
      return { ok: true, error: null, totpSecret: null, otpauthUrl: null, recoveryCodes: [] };
    },
  }),

  adminListSessions: definePortalAction({
    description:
      "Lists the signed-in admin's own sessions (device, IP, created, last seen, expiry), newest first, marking which one is the current session.",
    request: tokenRequest,
    response: z.object({
      sessions: z.array(
        z.object({
          id: z.number(),
          userAgent: z.string().nullable(),
          ip: z.string().nullable(),
          createdAt: z.string(),
          lastSeenAt: z.string(),
          expiresAt: z.string(),
          current: z.boolean(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.adminSessions)
        .where(eq(schema.adminSessions.userId, admin.user.id))
        .orderBy(desc(schema.adminSessions.lastSeenAt));
      return {
        sessions: rows.map((row) => ({
          id: row.id,
          userAgent: row.userAgent,
          ip: row.ip,
          createdAt: row.createdAt.toISOString(),
          lastSeenAt: row.lastSeenAt.toISOString(),
          expiresAt: row.expiresAt.toISOString(),
          current: row.id === admin.sessionId,
        })),
      };
    },
  }),

  adminRevokeSession: definePortalAction({
    description:
      "Revokes one session by id. An admin may revoke their own sessions; a Super Admin may revoke any admin's session.",
    request: z.object({
      token: z.string().min(1),
      sessionId: z.number().int().positive().optional(),
      // The Sessions page sends `id`.
      id: z.number().int().positive().optional(),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      const sessionId = args.sessionId ?? args.id;
      if (sessionId === undefined) {
        return { ok: false, error: "session_id_required" };
      }
      const db = ctx.db();
      const rows = await db
        .select()
        .from(schema.adminSessions)
        .where(eq(schema.adminSessions.id, sessionId))
        .limit(1);
      const session = rows[0];
      if (!session) {
        return { ok: false, error: "session_not_found" };
      }
      if (session.userId !== admin.user.id && admin.user.role !== "super_admin") {
        return { ok: false, error: "not_allowed" };
      }
      await db
        .delete(schema.adminSessions)
        .where(eq(schema.adminSessions.id, sessionId));
      await auditLog(ctx, admin.user.id, "admin.session_revoke", "admin_session", sessionId, {
        revokedUserId: session.userId,
      });
      return { ok: true, error: null };
    },
  }),

  adminLoginHistory: definePortalAction({
    description:
      "Lists admin login attempts, newest first, paginated. Super Admins and Admins see every account's attempts; other roles see only their own. Failed attempts (wrong password, failed bot check, lockout) carry their reason, time and IP, so the admin can see brute-force attempts here.",
    request: z.object({
      token: z.string().min(1),
      page: z.number().int().positive().default(1),
      limit: z.number().int().min(1).max(100).default(50),
      success: z.boolean().optional(),
    }),
    response: z.object({
      entries: z.array(
        z.object({
          id: z.number(),
          userId: z.number().nullable(),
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
      limit: z.number(),
    }),
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token);
      const db = ctx.db();
      const canSeeAll =
        admin.user.role === "super_admin" || admin.user.role === "admin";
      const ownScope = canSeeAll
        ? undefined
        : eq(schema.adminLoginHistory.userId, admin.user.id);
      const successScope =
        args.success === undefined
          ? undefined
          : eq(schema.adminLoginHistory.success, args.success ? 1 : 0);
      const scope =
        ownScope && successScope
          ? and(ownScope, successScope)
          : (ownScope ?? successScope);
      const countRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.adminLoginHistory)
        .where(scope);
      const total = countRows[0]?.n ?? 0;
      const offset = (args.page - 1) * args.limit;
      const rows = await db
        .select()
        .from(schema.adminLoginHistory)
        .where(scope)
        .orderBy(desc(schema.adminLoginHistory.createdAt))
        .limit(args.limit)
        .offset(offset);
      return {
        entries: rows.map((row) => ({
          id: row.id,
          userId: row.userId,
          email: row.email,
          success: row.success === 1,
          reason: row.reason,
          ip: row.ip,
          userAgent: row.userAgent,
          createdAt: row.createdAt.toISOString(),
        })),
        total,
        page: args.page,
        limit: args.limit,
      };
    },
  }),
};
