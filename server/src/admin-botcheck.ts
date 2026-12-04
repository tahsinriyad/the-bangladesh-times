// The site's own bot/robot check for the admin login and first-time
// setup pages — no third-party widget, no paid key.
//
// How it works:
//   1. The client calls the `adminBotChallenge` action. The server
//      generates a small arithmetic question (e.g. "What is 14 + 9?"),
//      stores ONLY the SHA-256 hashes of a random challenge token and
//      of the answer, and returns the token + the question text. The
//      answer is never sent to the client.
//   2. The human ticks an "I'm not a robot" checkbox and types the
//      answer. The login/setup action receives the token + answer.
//   3. The server looks the token hash up, checks it is unused and
//      unexpired (10 minutes), checks the answer hash with a
//      timing-safe comparison, and consumes (deletes) the challenge
//      on the first verification attempt — right or wrong — so one
//      challenge can never be replayed or brute-forced answer by
//      answer. A client-side boolean is never trusted.
//
// Brute-force protection lives here too: failed login attempts are
// counted per IP in `admin_login_history` (the table the Login
// History page already reads). After 5 failed attempts from one IP
// in 15 minutes, further login/setup attempts from that IP are
// rejected with `too_many_attempts` until the oldest of those
// failures ages out of the window. Rate-limited rejections are
// logged with reason "rate_limited" but are NOT counted towards the
// limit, so hammering a locked-out IP cannot extend the lockout
// forever. Bot-check failures ARE logged (reason
// "bot_check_failed") and DO count, so a bot hammering the challenge
// locks itself out as well.
//
// The challenge table is created by migration 0015, and
// `ensureChallengeTable` below also creates it on first use, so a
// missed migration can never break the admin login.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, sql } from "drizzle-orm";
import type { PortalCtx } from "./portal-context.js";
import { logLoginAttempt } from "./admin-auth.js";
import * as schema from "./schema.js";

/** A challenge lives 10 minutes; a human needs seconds, a replayed
 *  token needs longer than that to be useful. */
export const BOT_CHALLENGE_TTL_MS = 10 * 60 * 1000;
/** A challenge solved suspiciously fast (< 1 s after issue) is
 *  rejected — a human still has to read the question and type. The
 *  challenge is normally fetched when the page loads, so a real
 *  sign-in is seconds old by submit time. */
export const BOT_CHALLENGE_MIN_AGE_MS = 1000;
/** Failed attempts from one IP inside this window before lockout. */
export const LOGIN_FAIL_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILED_LOGINS_PER_IP = 5;

export type BotChallenge = {
  token: string;
  question: string;
  expiresInSeconds: number;
};

function hashValue(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

async function ensureChallengeTable(ctx: PortalCtx): Promise<void> {
  const db = ctx.db();
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS admin_bot_challenges (
      id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
      token_hash text NOT NULL,
      answer_hash text NOT NULL,
      ip text,
      used integer NOT NULL DEFAULT 0,
      created_at integer NOT NULL,
      expires_at integer NOT NULL
    )
  `);
  await db.run(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS admin_bot_challenges_token_hash_unique
    ON admin_bot_challenges (token_hash)
  `);
}

/** Generates one arithmetic question. Subtraction never goes
 *  negative and multiplication stays small enough to do in your
 *  head; the answer is always a small non-negative integer. */
function makeQuestion(): { question: string; answer: string } {
  const pick = (min: number, max: number) =>
    min + Math.floor(Math.random() * (max - min + 1));
  const op = pick(0, 2);
  if (op === 0) {
    const a = pick(2, 19);
    const b = pick(2, 19);
    return { question: `What is ${a} + ${b}?`, answer: String(a + b) };
  }
  if (op === 1) {
    const a = pick(5, 29);
    const b = pick(2, a);
    return { question: `What is ${a} − ${b}?`, answer: String(a - b) };
  }
  const a = pick(2, 9);
  const b = pick(2, 9);
  return { question: `What is ${a} × ${b}?`, answer: String(a * b) };
}

/** Issues a fresh challenge for the caller's IP. */
export async function issueBotChallenge(
  ctx: PortalCtx,
  ip: string | null,
): Promise<BotChallenge> {
  await ensureChallengeTable(ctx);
  const db = ctx.db();
  const now = new Date();
  // Drop expired challenges so the table never grows unboundedly.
  await db
    .delete(schema.adminBotChallenges)
    .where(sql`${schema.adminBotChallenges.expiresAt} < ${now.getTime()}`);
  const { question, answer } = makeQuestion();
  const token = randomBytes(32).toString("hex");
  await db.insert(schema.adminBotChallenges).values({
    tokenHash: hashValue(token),
    answerHash: hashValue(answer),
    ip: ip ?? null,
    used: 0,
    createdAt: now,
    expiresAt: new Date(now.getTime() + BOT_CHALLENGE_TTL_MS),
  });
  return {
    token,
    question,
    expiresInSeconds: BOT_CHALLENGE_TTL_MS / 1000,
  };
}

/** Verifies one challenge token + answer. Single-use: the row is
 *  deleted on the first verification attempt, right or wrong, so a
 *  stolen token or a guessed answer cannot be retried. Returns false
 *  for unknown, expired, already-used, too-fast, or wrong answers. */
export async function verifyBotChallenge(
  ctx: PortalCtx,
  token: string | undefined,
  answer: string | undefined,
): Promise<boolean> {
  if (!token || !answer) return false;
  const cleanAnswer = answer.trim();
  if (!/^-?\d+$/.test(cleanAnswer)) return false;
  try {
    await ensureChallengeTable(ctx);
  } catch {
    return false;
  }
  const db = ctx.db();
  const rows = await db
    .select()
    .from(schema.adminBotChallenges)
    .where(sql`${schema.adminBotChallenges.tokenHash} = ${hashValue(token)}`)
    .limit(1);
  const row = rows[0];
  if (!row) return false;
  // Consume first, then judge — no second attempt on this challenge.
  await db
    .delete(schema.adminBotChallenges)
    .where(sql`${schema.adminBotChallenges.id} = ${row.id}`);
  const now = Date.now();
  if (row.used === 1) return false;
  if (row.expiresAt.getTime() <= now) return false;
  if (now - row.createdAt.getTime() < BOT_CHALLENGE_MIN_AGE_MS) return false;
  const expected = Buffer.from(row.answerHash, "hex");
  const actual = Buffer.from(hashValue(cleanAnswer), "hex");
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

/* --------------------------- brute-force guard ---------------------------- */

/** The IP the request really came from: the transport-supplied
 *  address (Vercel sets it from x-forwarded-for) wins over anything
 *  the client claims in its args, which is spoofable. */
export function requestIp(ctx: PortalCtx, claimedIp?: string | null): string {
  const serverIp = ctx.clientIp?.trim();
  if (serverIp) return serverIp;
  return claimedIp?.trim() ?? "";
}

/** How many failed login attempts came from this IP inside the
 *  window? Rate-limited rejections themselves are excluded (see the
 *  header comment), as are successful attempts. */
export async function countRecentFailedLogins(
  ctx: PortalCtx,
  ip: string,
): Promise<number> {
  if (!ip) return 0;
  const db = ctx.db();
  const since = new Date(Date.now() - LOGIN_FAIL_WINDOW_MS);
  const rows = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.adminLoginHistory)
    .where(
      and(
        sql`${schema.adminLoginHistory.ip} = ${ip}`,
        sql`${schema.adminLoginHistory.success} = 0`,
        sql`${schema.adminLoginHistory.createdAt} >= ${since.getTime()}`,
        // Parenthesised: without the parens SQL's AND-beats-OR
        // precedence would make the reason test global and count
        // every IP's failures against this one. Forgot-password
        // requests are excluded: they test no credential, and
        // counting them here would let anyone lock the real admin
        // out of login by spamming forgot-password with their
        // email (forgot requests have their own throttle).
        sql`(${schema.adminLoginHistory.reason} IS NULL OR (${schema.adminLoginHistory.reason} != 'rate_limited' AND ${schema.adminLoginHistory.reason} NOT LIKE 'forgot_password%'))`,
      ),
    );
  return rows[0]?.n ?? 0;
}

/** Seconds until the lockout lifts, from the oldest failure still
 *  inside the window (0 when not locked out). */
export async function lockoutRetryAfterSeconds(
  ctx: PortalCtx,
  ip: string,
): Promise<number> {
  if (!ip) return 0;
  const failed = await countRecentFailedLogins(ctx, ip);
  if (failed < MAX_FAILED_LOGINS_PER_IP) return 0;
  const db = ctx.db();
  const since = new Date(Date.now() - LOGIN_FAIL_WINDOW_MS);
  const rows = await db
    .select({ createdAt: schema.adminLoginHistory.createdAt })
    .from(schema.adminLoginHistory)
    .where(
      and(
        sql`${schema.adminLoginHistory.ip} = ${ip}`,
        sql`${schema.adminLoginHistory.success} = 0`,
        sql`${schema.adminLoginHistory.createdAt} >= ${since.getTime()}`,
        // Parenthesised — see countRecentFailedLogins. Forgot-password
        // requests are excluded here too (own throttle, see above).
        sql`(${schema.adminLoginHistory.reason} IS NULL OR (${schema.adminLoginHistory.reason} != 'rate_limited' AND ${schema.adminLoginHistory.reason} NOT LIKE 'forgot_password%'))`,
      ),
    )
    .orderBy(schema.adminLoginHistory.createdAt)
    .limit(1);
  const oldest = rows[0]?.createdAt;
  if (!oldest) return LOGIN_FAIL_WINDOW_MS / 1000;
  const liftsAt =
    oldest.getTime() + LOGIN_FAIL_WINDOW_MS - Date.now();
  return Math.max(1, Math.ceil(liftsAt / 1000));
}

/**
 * The gate every login/setup attempt must pass, in order:
 *   1. IP lockout — 5 failed attempts in 15 minutes.
 *   2. The bot challenge — server-issued, single-use, time-limited.
 * A failed bot check is logged to admin_login_history (reason
 * "bot_check_failed", with time + IP) so the admin sees it on the
 * Login History page; a lockout rejection is logged the same way
 * (reason "rate_limited") but does not extend the lockout.
 */
export async function enforceBotCheck(
  ctx: PortalCtx,
  args: { botChallengeToken?: string; botChallengeAnswer?: string },
  email: string,
  ip: string,
  device: string,
): Promise<
  | { ok: true }
  | { ok: false; error: "too_many_attempts" | "bot_check_failed"; retryAfterSeconds: number }
> {
  const retryAfter = await lockoutRetryAfterSeconds(ctx, ip);
  if (retryAfter > 0) {
    if (ip) {
      await logLoginAttempt(ctx, null, email, false, "rate_limited", ip, device);
    }
    return { ok: false, error: "too_many_attempts", retryAfterSeconds: retryAfter };
  }
  const passed = await verifyBotChallenge(
    ctx,
    args.botChallengeToken,
    args.botChallengeAnswer,
  );
  if (!passed) {
    await logLoginAttempt(ctx, null, email, false, "bot_check_failed", ip, device);
    return { ok: false, error: "bot_check_failed", retryAfterSeconds: 0 };
  }
  return { ok: true };
}
