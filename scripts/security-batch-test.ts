// SECURITY batch functional test — The Bangladesh Times.
//
// Drives the real server action handlers (admin-auth, admin-ops and
// the public listActiveAds) against a throwaway local SQLite file —
// no live site, no live database, no email is ever sent. Each check
// prints PASS/FAIL and the process exits non-zero on any failure.
//
// Usage:
//   bun scripts/security-batch-test.ts
//
// The script rebuilds /tmp/tbt-security-test.db from the repo's
// drizzle migrations (including 0017, the pending-TOTP-secret
// column) and then exercises the C1/C2/C3/H1/H2/H3/H4/H5/H6/H17
// fixes plus the brute-force lockout and the first-admin setup guard.

import { execSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import * as schema from "../server/src/schema.js";
import { hashPassword } from "../server/src/admin-auth.ts";
import { authAdminActions } from "../server/src/admin-actions-auth.ts";
import { opsAdminActions } from "../server/src/admin-actions-ops.ts";
import { Actions } from "../server/src/actions.ts";

const DB_PATH = "/tmp/tbt-security-test.db";
const WORKTREE = new URL("..", import.meta.url).pathname;

/* ------------------------------ test utils ------------------------------ */

let failures = 0;
let passes = 0;

function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    passes++;
    console.log(`PASS ${name}`);
  } else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function expectThrow(
  name: string,
  fn: () => Promise<unknown>,
  match?: RegExp,
): Promise<void> {
  try {
    await fn();
    check(name, false, "expected an error, got success");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    check(name, match ? match.test(msg) : true, `threw: ${msg}`);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* --------------------------- TOTP (RFC 6238) ---------------------------- */

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Decode(input: string): Buffer {
  const clean = input.replace(/=+$/g, "").toUpperCase();
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of clean) {
    const idx = BASE32.indexOf(char);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

function totpCode(secret: string, when = Date.now()): string {
  const key = base32Decode(secret);
  const counter = Math.floor(when / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const code =
    (((hmac[offset]! & 0x7f) << 24) |
      ((hmac[offset + 1]! & 0xff) << 16) |
      ((hmac[offset + 2]! & 0xff) << 8) |
      (hmac[offset + 3]! & 0xff)) %
    1_000_000;
  return String(code).padStart(6, "0");
}

/* ------------------------------ DB + ctx -------------------------------- */

if (existsSync(DB_PATH)) rmSync(DB_PATH);
execSync("node deploy/migrate.mjs", {
  cwd: WORKTREE,
  env: { ...process.env, DATABASE_URL: `file:${DB_PATH}` },
  stdio: "pipe",
});

const client = createClient({ url: `file:${DB_PATH}` });
const db = drizzle(client, { schema });

// Captured "sent" emails (the privileged stub records them; the
// test reads the reset code out of the body).
const sentEmails: { recipients: string[]; subject: string; body: string }[] = [];
let emailShouldSucceed = false;

function makeCtx(ip: string) {
  return {
    db: () => db,
    inference: {
      complete: async (): Promise<never> => {
        throw new Error("no inference in tests");
      },
    },
    executePrivileged: async (_contract: "sendBriefingEmail", args: {
      recipients: string[];
      subject: string;
      body: string;
    }) => {
      if (!emailShouldSucceed) {
        return { ok: false, sentCount: 0, error: "not_configured" };
      }
      sentEmails.push({ ...args });
      return { ok: true, sentCount: args.recipients.length, error: null };
    },
    invalidateQueries: () => {},
    clientIp: ip,
    userAgent: "security-test/1.0",
  } as Parameters<typeof authAdminActions.adminLogin.handler>[0];
}

/** Fetches a bot challenge, solves the arithmetic, waits out the
 *  1-second minimum age, and returns the token + answer. */
async function solveBot(ip: string): Promise<{
  botChallengeToken: string;
  botChallengeAnswer: string;
}> {
  const ctx = makeCtx(ip);
  const res = await authAdminActions.adminBotChallenge.handler(ctx, {});
  const token = res.challengeToken;
  const q = res.question ?? "";
  if (!token) throw new Error("no challenge issued");
  const m = /What is (\d+) ([+−×]) (\d+)\?/.exec(q);
  if (!m) throw new Error(`unparsable challenge: ${q}`);
  const a = Number(m[1]);
  const b = Number(m[3]);
  const answer = String(m[2] === "+" ? a + b : m[2] === "−" ? a - b : a * b);
  await sleep(1100);
  return { botChallengeToken: token, botChallengeAnswer: answer };
}

async function loginPassword(
  ip: string,
  email: string,
  password: string,
) {
  const bot = await solveBot(ip);
  return authAdminActions.adminLogin.handler(makeCtx(ip), {
    email,
    password,
    ...bot,
  });
}

async function verifyTotp(
  ip: string,
  email: string,
  password: string,
  code: string,
) {
  const bot = await solveBot(ip);
  return authAdminActions.adminVerifyTotp.handler(makeCtx(ip), {
    email,
    password,
    code,
    ...bot,
  });
}

async function userRow(email: string) {
  const rows = await db
    .select()
    .from(schema.adminUsers)
    .where(eq(schema.adminUsers.email, email))
    .limit(1);
  return rows[0] ?? null;
}

async function sessionCount(userId: number): Promise<number> {
  const rows = await db
    .select()
    .from(schema.adminSessions)
    .where(eq(schema.adminSessions.userId, userId));
  return rows.length;
}

/* --------------------------------- run ---------------------------------- */

const OWNER_IP = "10.0.1.1";
const ADMIN_IP = "10.0.1.2";
const EDITOR_IP = "10.0.1.3";
const LOCKOUT_IP = "10.0.1.9";
const FORGOT_IP = "10.0.1.10";
const OWNER = { email: "owner@example.com", password: "OwnerPass123!" };
const ADMIN = { email: "admin@example.com", password: "AdminPass123!" };
const EDITOR = { email: "editor@example.com", password: "EditorPass123!" };

console.log("== setup: first Super Admin ==");
{
  const status = await authAdminActions.adminSetupStatus.handler(makeCtx(OWNER_IP), {});
  check("F-01 setup required on a fresh DB", status.setupComplete === false);
  const bot = await solveBot(OWNER_IP);
  const setup = await authAdminActions.adminSetup.handler(makeCtx(OWNER_IP), {
    email: OWNER.email,
    username: "owner",
    name: "Owner",
    password: OWNER.password,
    ...bot,
  });
  check("F-02 first setup succeeds + returns TOTP secret + 8 codes", Boolean(
    setup.ok && setup.token && setup.totpSecret && setup.recoveryCodes.length === 8,
  ));
  const owner = await userRow(OWNER.email);
  check("setup stores secret unenrolled (totpEnabled=0)", Boolean(
    owner && owner.totpSecret && owner.totpEnabled === 0,
  ));
  const bot2 = await solveBot(OWNER_IP);
  const second = await authAdminActions.adminSetup.handler(makeCtx(OWNER_IP), {
    email: "second@example.com",
    username: "second",
    name: "Second",
    password: "SecondPass123!",
    ...bot2,
  });
  check("F-02 second setup refused", second.ok === false && second.error === "setup_already_complete");
  const status2 = await authAdminActions.adminSetupStatus.handler(makeCtx(OWNER_IP), {});
  check("F-01 setup no longer offered", status2.setupComplete === true);
}

console.log("== H4: password alone never logs in ==");
let ownerToken = "";
let ownerSecret = "";
{
  const owner = await userRow(OWNER.email);
  ownerSecret = owner?.totpSecret ?? "";
  const login = await loginPassword(OWNER_IP, OWNER.email, OWNER.password);
  check("H4 login with password alone creates NO session", Boolean(
    login.ok && login.requiresTotp === true && login.token === null,
  ));
  check("H4 never-enrolled account reports requiresTotpSetup=false when a secret exists", login.requiresTotpSetup === false);
  const wrong = await verifyTotp(OWNER_IP, OWNER.email, OWNER.password, "000000");
  check("F-04 wrong TOTP code rejected, no session", wrong.ok === false && wrong.token === null);
  const good = await verifyTotp(OWNER_IP, OWNER.email, OWNER.password, totpCode(ownerSecret));
  check("F-04 correct TOTP code logs in AND enrols TOTP", Boolean(
    good.ok && good.token && good.user?.totpEnabled === true,
  ));
  ownerToken = good.token ?? "";
  const enrolled = await userRow(OWNER.email);
  check("H4 first valid TOTP flips totpEnabled on", enrolled?.totpEnabled === 1);
  const login2 = await loginPassword(OWNER_IP, OWNER.email, OWNER.password);
  check("H4 second login still needs TOTP", login2.requiresTotp === true && login2.token === null);
}

console.log("== H3: TOTP rotation cannot disable 2FA ==");
{
  const before = await userRow(OWNER.email);
  const oldSecret = before?.totpSecret ?? "";
  const setupRes = await authAdminActions.adminSetupTotp.handler(makeCtx(OWNER_IP), { token: ownerToken });
  check("F-08 setup returns a fresh secret", Boolean(setupRes.ok && setupRes.secret && setupRes.secret !== oldSecret));
  const during = await userRow(OWNER.email);
  check("H3 starting setup leaves live secret + totpEnabled untouched", Boolean(
    during && during.totpSecret === oldSecret && during.totpEnabled === 1 && during.pendingTotpSecret === setupRes.secret,
  ));
  // Old secret still logs in while the rotation is pending.
  const login = await loginPassword(OWNER_IP, OWNER.email, OWNER.password);
  const stillOld = await verifyTotp(OWNER_IP, OWNER.email, OWNER.password, totpCode(oldSecret));
  check("H3 old authenticator still works until the new one is confirmed", Boolean(stillOld.ok && stillOld.token));
  void login;
  const wrongEnable = await authAdminActions.adminEnableTotp.handler(makeCtx(OWNER_IP), {
    token: ownerToken,
    code: "000000",
  });
  check("F-09 wrong enable code does not enable/rotate", wrongEnable.ok === false);
  const afterWrong = await userRow(OWNER.email);
  check("H3 wrong enable leaves old secret in place", afterWrong?.totpSecret === oldSecret);
  const newSecret = setupRes.secret ?? "";
  const enable = await authAdminActions.adminEnableTotp.handler(makeCtx(OWNER_IP), {
    token: ownerToken,
    code: totpCode(newSecret),
  });
  check("F-09 correct code for the NEW secret enables it", enable.ok === true);
  const after = await userRow(OWNER.email);
  check("H3 enable promotes pending secret, clears pending", Boolean(
    after && after.totpSecret === newSecret && after.pendingTotpSecret === null && after.totpEnabled === 1,
  ));
  ownerSecret = newSecret;
  const oldCodeNow = await verifyTotp(OWNER_IP, OWNER.email, OWNER.password, totpCode(oldSecret));
  check("H3 old code no longer works after rotation", oldCodeNow.ok === false);
}

console.log("== users: create admin + editor ==");
let adminToken = "";
let adminSecret = "";
let editorToken = "";
let editorSecret = "";
{
  const created = await opsAdminActions.adminCreateUser.handler(makeCtx(OWNER_IP), {
    token: ownerToken,
    email: ADMIN.email,
    username: "plainadmin",
    name: "Plain Admin",
    password: ADMIN.password,
    role: "admin",
    permissions: [],
  });
  check("owner creates an Admin (returns TOTP secret + codes once)", Boolean(
    created.totpSecret && created.recoveryCodes.length === 8,
  ));
  adminSecret = created.totpSecret ?? "";
  const login = await loginPassword(ADMIN_IP, ADMIN.email, ADMIN.password);
  const verified = await verifyTotp(ADMIN_IP, ADMIN.email, ADMIN.password, totpCode(adminSecret));
  check("created admin enrols on first TOTP login", Boolean(verified.ok && verified.token));
  adminToken = verified.token ?? "";
  const createdEd = await opsAdminActions.adminCreateUser.handler(makeCtx(OWNER_IP), {
    token: ownerToken,
    email: EDITOR.email,
    username: "ed",
    name: "Ed",
    password: EDITOR.password,
    role: "editor",
    permissions: [],
  });
  editorSecret = createdEd.totpSecret ?? "";
  const edLogin = await loginPassword(EDITOR_IP, EDITOR.email, EDITOR.password);
  const edVerified = await verifyTotp(EDITOR_IP, EDITOR.email, EDITOR.password, totpCode(editorSecret));
  editorToken = edVerified.token ?? "";
  check("created editor logs in via TOTP enrolment", Boolean(edVerified.ok && editorToken));
  void login;
  void edLogin;
}

console.log("== C1: permissions / role escalation ==");
{
  const adminUser = await userRow(ADMIN.email);
  const editorUser = await userRow(EDITOR.email);
  await expectThrow(
    "C1 plain admin cannot create a Super Admin",
    () => opsAdminActions.adminCreateUser.handler(makeCtx(ADMIN_IP), {
      token: adminToken, email: "x1@example.com", username: "x1", name: "X1",
      password: "X1Pass123!", role: "super_admin", permissions: [],
    }),
    /Only a Super Admin/,
  );
  await expectThrow(
    "C1 plain admin cannot create an Admin",
    () => opsAdminActions.adminCreateUser.handler(makeCtx(ADMIN_IP), {
      token: adminToken, email: "x2@example.com", username: "x2", name: "X2",
      password: "X2Pass123!", role: "admin", permissions: [],
    }),
    /Only a Super Admin/,
  );
  await expectThrow(
    "C1 plain admin cannot create a user with a permissions override",
    () => opsAdminActions.adminCreateUser.handler(makeCtx(ADMIN_IP), {
      token: adminToken, email: "x3@example.com", username: "x3", name: "X3",
      password: "X3Pass123!", role: "reporter", permissions: ["*"],
    }),
    /Only a Super Admin/,
  );
  await expectThrow(
    "C1 plain admin cannot grant THEMSELVES '*' via update",
    () => opsAdminActions.adminUpdateUser.handler(makeCtx(ADMIN_IP), {
      token: adminToken, id: adminUser!.id, permissions: ["*"],
    }),
    /Only a Super Admin/,
  );
  await expectThrow(
    "C1 plain admin cannot change their own role",
    () => opsAdminActions.adminUpdateUser.handler(makeCtx(ADMIN_IP), {
      token: adminToken, id: adminUser!.id, role: "editor",
    }),
    /Only a Super Admin/,
  );
  await expectThrow(
    "C1 plain admin cannot set another user's permissions",
    () => opsAdminActions.adminUpdateUser.handler(makeCtx(ADMIN_IP), {
      token: adminToken, id: editorUser!.id, permissions: ["news.*"],
    }),
    /Only a Super Admin/,
  );
  await expectThrow(
    "C1 unknown permission key rejected even by Super Admin",
    () => opsAdminActions.adminUpdateUser.handler(makeCtx(OWNER_IP), {
      token: ownerToken, id: editorUser!.id, permissions: ["bogus.*"],
    }),
    /Unknown permission key/,
  );
  const ok = await opsAdminActions.adminUpdateUser.handler(makeCtx(OWNER_IP), {
    token: ownerToken, id: editorUser!.id, permissions: ["news.*"],
  });
  check("C1 Super Admin CAN set a permissions override", ok.ok === true);
  const selfRole = await userRow(OWNER.email);
  await expectThrow(
    "C1 Super Admin cannot change their OWN role either",
    () => opsAdminActions.adminUpdateUser.handler(makeCtx(OWNER_IP), {
      token: ownerToken, id: selfRole!.id, role: "admin",
    }),
    /own role or permissions/,
  );
}

console.log("== C2: password resets by other admins ==");
{
  const ownerUser = await userRow(OWNER.email);
  const editorUser = await userRow(EDITOR.email);
  const adminUser = await userRow(ADMIN.email);
  await expectThrow(
    "C2 plain admin cannot reset the Super Admin password",
    () => opsAdminActions.adminUpdateUser.handler(makeCtx(ADMIN_IP), {
      token: adminToken, id: ownerUser!.id, password: "PwnedPass123!",
    }),
    /Only a Super Admin/,
  );
  await expectThrow(
    "C2 plain admin cannot reset their OWN password via updateUser",
    () => opsAdminActions.adminUpdateUser.handler(makeCtx(ADMIN_IP), {
      token: adminToken, id: adminUser!.id, password: "NewPass123!",
    }),
    /Only a Super Admin/,
  );
  await expectThrow(
    "C2 Super Admin cannot reset ANOTHER Super Admin password either",
    () => opsAdminActions.adminUpdateUser.handler(makeCtx(OWNER_IP), {
      token: ownerToken, id: ownerUser!.id, password: "NewPass123!",
    }),
    /own password|Super Admin's password/,
  );
  // Super Admin resetting a non-Super Admin's password works — and
  // revokes all of that user's sessions (H1).
  const beforeSessions = await sessionCount(editorUser!.id);
  check("H1 editor has a live session before reset", beforeSessions >= 1);
  const reset = await opsAdminActions.adminUpdateUser.handler(makeCtx(OWNER_IP), {
    token: ownerToken, id: editorUser!.id, password: "EditorNew123!",
  });
  check("C2 Super Admin CAN reset a non-Super Admin password", reset.ok === true);
  const afterSessions = await sessionCount(editorUser!.id);
  check("H1 password reset revokes the target's sessions", afterSessions === 0);
  await expectThrow(
    "H1 old editor token rejected after reset",
    () => authAdminActions.adminMe.handler(makeCtx(EDITOR_IP), { token: editorToken }),
    /Invalid or expired/,
  );
  // Editor logs back in with the new password.
  const login = await loginPassword(EDITOR_IP, EDITOR.email, "EditorNew123!");
  const verified = await verifyTotp(EDITOR_IP, EDITOR.email, "EditorNew123!", totpCode(editorSecret));
  editorToken = verified.token ?? "";
  check("editor logs in with the reset password + TOTP", Boolean(verified.ok && editorToken));
  void login;
}

console.log("== H1: change password revokes OTHER sessions ==");
{
  const editorUser = await userRow(EDITOR.email);
  const login2 = await loginPassword(EDITOR_IP, EDITOR.email, "EditorNew123!");
  const verified2 = await verifyTotp(EDITOR_IP, EDITOR.email, "EditorNew123!", totpCode(editorSecret));
  const secondToken = verified2.token ?? "";
  void login2;
  check("editor has 2 live sessions", (await sessionCount(editorUser!.id)) === 2);
  const wrongPw = await authAdminActions.adminChangePassword.handler(makeCtx(EDITOR_IP), {
    token: editorToken,
    currentPassword: "wrong-password",
    newPassword: "EditorNewer123!",
  });
  check("F-07 wrong current password rejected", wrongPw.ok === false && wrongPw.error === "wrong_current_password");
  const changed = await authAdminActions.adminChangePassword.handler(makeCtx(EDITOR_IP), {
    token: editorToken,
    currentPassword: "EditorNew123!",
    newPassword: "EditorNewer123!",
  });
  check("F-07 change password succeeds", changed.ok === true);
  check("H1 other session revoked, current session kept", (await sessionCount(editorUser!.id)) === 1);
  await expectThrow(
    "H1 revoked session token no longer works",
    () => authAdminActions.adminMe.handler(makeCtx(EDITOR_IP), { token: secondToken }),
    /Invalid or expired/,
  );
  const me = await authAdminActions.adminMe.handler(makeCtx(EDITOR_IP), { token: editorToken });
  check("H1 current session still works after its own password change", Boolean(me.ok && me.user));
  // Editor's password is now EditorNewer123! for the rest of the run.
  const relogin = await loginPassword(EDITOR_IP, EDITOR.email, "EditorNewer123!");
  const reverified = await verifyTotp(EDITOR_IP, EDITOR.email, "EditorNewer123!", totpCode(editorSecret));
  editorToken = reverified.token ?? "";
  void relogin;
}

console.log("== C3 + H2: suspend / demote Super Admin, session revoke on suspend ==");
{
  // Second Super Admin, so last-admin protection can be tested.
  const created2 = await opsAdminActions.adminCreateUser.handler(makeCtx(OWNER_IP), {
    token: ownerToken,
    email: "super2@example.com",
    username: "super2",
    name: "Super Two",
    password: "Super2Pass123!",
    role: "super_admin",
    permissions: [],
  });
  const super2Secret = created2.totpSecret ?? "";
  const s2Login = await loginPassword(ADMIN_IP, "super2@example.com", "Super2Pass123!");
  const s2Verified = await verifyTotp(ADMIN_IP, "super2@example.com", "Super2Pass123!", totpCode(super2Secret));
  const super2Token = s2Verified.token ?? "";
  void s2Login;
  const ownerUser = await userRow(OWNER.email);
  const super2User = await userRow("super2@example.com");
  await expectThrow(
    "C3 plain admin cannot suspend the Super Admin",
    () => opsAdminActions.adminSuspendUser.handler(makeCtx(ADMIN_IP), {
      token: adminToken, id: ownerUser!.id, suspended: true,
    }),
    /Only a Super Admin/,
  );
  await expectThrow(
    "C3 plain admin cannot demote the Super Admin via updateUser",
    () => opsAdminActions.adminUpdateUser.handler(makeCtx(ADMIN_IP), {
      token: adminToken, id: ownerUser!.id, role: "reporter",
    }),
    /Only a Super Admin/,
  );
  await expectThrow(
    "C3 plain admin cannot suspend Super Admin via updateUser either",
    () => opsAdminActions.adminUpdateUser.handler(makeCtx(ADMIN_IP), {
      token: adminToken, id: ownerUser!.id, suspended: true,
    }),
    /Only a Super Admin/,
  );
  await expectThrow(
    "C3 an admin cannot suspend their own account",
    () => opsAdminActions.adminSuspendUser.handler(makeCtx(OWNER_IP), {
      token: ownerToken, id: ownerUser!.id, suspended: true,
    }),
    /own account/,
  );
  // Super2 (a Super Admin) tries to suspend/demote the owner while
  // the owner is the last ACTIVE Super Admin — super2 is active too
  // at this point, so instead: suspend super2, then owner is last.
  const susp2 = await opsAdminActions.adminSuspendUser.handler(makeCtx(OWNER_IP), {
    token: ownerToken, id: super2User!.id, suspended: true,
  });
  check("C3 Super Admin CAN suspend another Super Admin (not last)", susp2.ok === true);
  check("H2 suspended super2 sessions revoked", (await sessionCount(super2User!.id)) === 0);
  await expectThrow(
    "H2 revoked super2 token rejected",
    () => authAdminActions.adminMe.handler(makeCtx(ADMIN_IP), { token: super2Token }),
    /Invalid or expired|suspended/,
  );
  const s2LoginAfter = await loginPassword(ADMIN_IP, "super2@example.com", "Super2Pass123!");
  check("S-6 suspended user cannot log in", s2LoginAfter.ok === false);
  // Reinstate super2, then demote them: the owner is left as the
  // ONLY Super Admin, and every direction of attack on that last
  // account must then fail.
  const reinstated = await opsAdminActions.adminSuspendUser.handler(makeCtx(OWNER_IP), {
    token: ownerToken, id: super2User!.id, suspended: false,
  });
  check("reinstate works", reinstated.ok === true);
  const s2b = await verifyTotp(ADMIN_IP, "super2@example.com", "Super2Pass123!", totpCode(super2Secret));
  const super2Token2 = s2b.token ?? "";
  void s2b;
  const demoted = await opsAdminActions.adminUpdateUser.handler(makeCtx(OWNER_IP), {
    token: ownerToken, id: super2User!.id, role: "admin",
  });
  check("C3 Super Admin CAN demote another Super Admin when one remains", demoted.ok === true);
  // Now the owner is the only Super Admin. The (now plain) super2
  // cannot touch the owner at all:
  await expectThrow(
    "C3 last Super Admin cannot be demoted by a lower role",
    () => opsAdminActions.adminUpdateUser.handler(makeCtx(ADMIN_IP), {
      token: super2Token2, id: ownerUser!.id, role: "reporter",
    }),
    /Only a Super Admin/,
  );
  // And the owner cannot demote themself (self rule) — the last
  // Super Admin is protected from every direction.
  await expectThrow(
    "C3 owner cannot demote themself (last Super Admin)",
    () => opsAdminActions.adminUpdateUser.handler(makeCtx(OWNER_IP), {
      token: ownerToken, id: ownerUser!.id, role: "admin",
    }),
    /own role/,
  );
  void super2Token2;
}

console.log("== H2: suspend revokes sessions immediately ==");
{
  const editorUser = await userRow(EDITOR.email);
  check("editor has a live session before suspend", (await sessionCount(editorUser!.id)) >= 1);
  const susp = await opsAdminActions.adminSuspendUser.handler(makeCtx(OWNER_IP), {
    token: ownerToken, id: editorUser!.id, suspended: true,
  });
  check("suspend succeeds", susp.ok === true);
  check("H2 suspend revokes ALL sessions at once", (await sessionCount(editorUser!.id)) === 0);
  await expectThrow(
    "H2 suspended editor token rejected immediately",
    () => authAdminActions.adminMe.handler(makeCtx(EDITOR_IP), { token: editorToken }),
    /Invalid or expired|suspended/,
  );
  const reinstated = await opsAdminActions.adminSuspendUser.handler(makeCtx(OWNER_IP), {
    token: ownerToken, id: editorUser!.id, suspended: false,
  });
  check("reinstate editor for later checks", reinstated.ok === true);
  const relogin = await loginPassword(EDITOR_IP, EDITOR.email, "EditorNewer123!");
  const reverified = await verifyTotp(EDITOR_IP, EDITOR.email, "EditorNewer123!", totpCode(editorSecret));
  editorToken = reverified.token ?? "";
  check("reinstated editor can log in again", Boolean(reverified.ok && editorToken));
  void relogin;
}

console.log("== H5: forgot-password reveals nothing ==");
{
  const countResets = async () => {
    const rows = await db.select().from(schema.passwordResets);
    return rows.length;
  };
  const before = await countResets();
  const botA = await solveBot(FORGOT_IP);
  const t0 = Date.now();
  const unknown = await authAdminActions.adminForgotPassword.handler(makeCtx(FORGOT_IP), {
    email: "nobody@example.com",
    ...botA,
  });
  const unknownMs = Date.now() - t0;
  check("H5 unknown email gets the same generic success", unknown.ok === true && unknown.error === null);
  check("H5 unknown email creates NO reset row", (await countResets()) === before);
  check("H5 unknown-email path takes >=400ms (timing floor)", unknownMs >= 400, `${unknownMs}ms`);
  check("H5 no email sent for unknown address", sentEmails.length === 0);
  // Known email, email NOT configured: generic success, no lingering row.
  emailShouldSucceed = false;
  const botB = await solveBot(FORGOT_IP);
  const t1 = Date.now();
  const knownFail = await authAdminActions.adminForgotPassword.handler(makeCtx(FORGOT_IP), {
    email: EDITOR.email,
    ...botB,
  });
  const knownMs = Date.now() - t1;
  check("H5 known email, send failing, still generic success", knownFail.ok === true && knownFail.error === null);
  check("H5 failed send leaves NO reset row behind", (await countResets()) === before);
  check("H5 known-email path also takes >=400ms", knownMs >= 400, `${knownMs}ms`);
  // Known email, email configured: a row is created and the code is emailed.
  emailShouldSucceed = true;
  const botC = await solveBot(FORGOT_IP);
  const knownOk = await authAdminActions.adminForgotPassword.handler(makeCtx(FORGOT_IP), {
    email: EDITOR.email,
    ...botC,
  });
  check("H5 known email, send ok, generic success", knownOk.ok === true);
  check("H5 one reset row created for the real account", (await countResets()) === before + 1);
  const mailed = sentEmails.find((e) => e.recipients.includes(EDITOR.email));
  check("H5 reset email sent to the real address only", Boolean(mailed));
  const codeMatch = /(\d{6})/.exec(mailed?.body ?? "");
  const resetCode = codeMatch?.[1] ?? "";
  check("H5 emailed code is 6 digits", resetCode.length === 6);
  const botD = await solveBot(FORGOT_IP);
  const wrongCode = await authAdminActions.adminResetPassword.handler(makeCtx(FORGOT_IP), {
    email: EDITOR.email,
    code: "000000",
    newPassword: "EditorReset123!",
    ...botD,
  });
  check("F-12 wrong reset code rejected with generic invalid_code", wrongCode.ok === false && wrongCode.error === "invalid_code");
  const botE = await solveBot(FORGOT_IP);
  const goodReset = await authAdminActions.adminResetPassword.handler(makeCtx(FORGOT_IP), {
    email: EDITOR.email,
    code: resetCode,
    newPassword: "EditorReset123!",
    ...botE,
  });
  check("F-12 correct reset code works", goodReset.ok === true);
  check("H1 reset revokes all sessions", (await sessionCount((await userRow(EDITOR.email))!.id)) === 0);
  const botF = await solveBot(FORGOT_IP);
  const reuse = await authAdminActions.adminResetPassword.handler(makeCtx(FORGOT_IP), {
    email: EDITOR.email,
    code: resetCode,
    newPassword: "EditorReset123!",
    ...botF,
  });
  check("F-12 used reset code cannot be reused", reuse.ok === false && reuse.error === "invalid_code");
  // Editor's password is now EditorReset123! — log back in.
  const relogin = await loginPassword(EDITOR_IP, EDITOR.email, "EditorReset123!");
  const reverified = await verifyTotp(EDITOR_IP, EDITOR.email, "EditorReset123!", totpCode(editorSecret));
  editorToken = reverified.token ?? "";
  check("editor logs in with the reset password", Boolean(reverified.ok && editorToken));
  void relogin;
}

console.log("== H6: disable TOTP + Super Admin TOTP reset ==");
{
  const editorUser = await userRow(EDITOR.email);
  const disableWrong = await authAdminActions.adminDisableTotp.handler(makeCtx(EDITOR_IP), {
    token: editorToken,
    password: "EditorReset123!",
    code: "000000",
  });
  check("H6 disable with a wrong code is refused", disableWrong.ok === false);
  const disabled = await authAdminActions.adminDisableTotp.handler(makeCtx(EDITOR_IP), {
    token: editorToken,
    password: "EditorReset123!",
    code: totpCode(editorSecret),
  });
  check("H6 disable with password + valid TOTP code works", disabled.ok === true);
  const afterDisable = await userRow(EDITOR.email);
  check("H6 disable clears secret + totpEnabled", Boolean(
    afterDisable && !afterDisable.totpSecret && afterDisable.totpEnabled === 0,
  ));
  const loginNoTotp = await loginPassword(EDITOR_IP, EDITOR.email, "EditorReset123!");
  check("H6 disabled account reports requiresTotpSetup", loginNoTotp.requiresTotpSetup === true && loginNoTotp.token === null);
  const verifyNoTotp = await verifyTotp(EDITOR_IP, EDITOR.email, "EditorReset123!", totpCode(editorSecret));
  check("H6 verify with no secret fails totp_not_setup", verifyNoTotp.ok === false && verifyNoTotp.error === "totp_not_setup");
  // Super Admin resets the editor's 2FA; the editor enrols with the new secret.
  const resetTotp = await authAdminActions.adminResetUserTotp.handler(makeCtx(OWNER_IP), {
    token: ownerToken,
    id: editorUser!.id,
  });
  check("H6 Super Admin TOTP reset returns a fresh secret + codes", Boolean(
    resetTotp.ok && resetTotp.secret && resetTotp.recoveryCodes.length === 8,
  ));
  const newSecret = resetTotp.secret ?? "";
  const reLogin = await loginPassword(EDITOR_IP, EDITOR.email, "EditorReset123!");
  const reVerified = await verifyTotp(EDITOR_IP, EDITOR.email, "EditorReset123!", totpCode(newSecret));
  check("H6 editor enrols with the reset secret on next login", Boolean(reVerified.ok && reVerified.token));
  editorToken = reVerified.token ?? "";
  editorSecret = newSecret;
  void reLogin;
  // Non-Super Admin cannot reset someone else's 2FA (the action
  // answers ok:false rather than throwing — same envelope style as
  // the other auth actions).
  const nonSuperReset = await authAdminActions.adminResetUserTotp.handler(makeCtx(ADMIN_IP), {
    token: adminToken,
    id: editorUser!.id,
  });
  check("H6 plain admin cannot reset another user's 2FA", nonSuperReset.ok === false && nonSuperReset.error === "only_super_admin");
  // Recovery codes regenerate: old ones die.
  const regen = await authAdminActions.adminRegenerateRecoveryCodes.handler(makeCtx(EDITOR_IP), {
    token: editorToken,
  });
  check("F-10 regenerate returns 8 fresh codes", regen.ok === true && regen.recoveryCodes.length === 8);
}

console.log("== H17: ad HTML injection ==");
{
  const evil = `<script>alert(1)</script><iframe src="https://evil.example/"></iframe><a href="https://example.com" onclick="alert(2)">x</a><img src="https://example.com/a.png" onerror="alert(3)">`;
  await expectThrow(
    "H17 plain admin cannot save custom ad HTML",
    () => opsAdminActions.adminSaveAd.handler(makeCtx(ADMIN_IP), {
      token: adminToken,
      name: "Evil ad",
      placement: "sidebar",
      code: evil,
    }),
    /Only a Super Admin/,
  );
  const saved = await opsAdminActions.adminSaveAd.handler(makeCtx(OWNER_IP), {
    token: ownerToken,
    name: "Owner ad",
    placement: "sidebar",
    code: evil,
  });
  check("H17 Super Admin save succeeds but code is sanitised", Boolean(saved.ok));
  check("H17 stored code has no script/iframe/on* handlers", !/script|iframe|onerror|onclick/i.test(saved.ad.code) && /example\.com/.test(saved.ad.code));
  await expectThrow(
    "H17 javascript: target URL rejected for every role",
    () => opsAdminActions.adminSaveAd.handler(makeCtx(OWNER_IP), {
      token: ownerToken,
      name: "JS link",
      placement: "footer",
      targetUrl: "javascript:alert(1)",
    }),
    /Target URL/,
  );
  await expectThrow(
    "H17 data: image URL rejected",
    () => opsAdminActions.adminSaveAd.handler(makeCtx(OWNER_IP), {
      token: ownerToken,
      name: "Data img",
      placement: "footer",
      imageUrl: "data:image/svg+xml,<svg onload=alert(1)>",
    }),
    /Image URL/,
  );
  // Legacy malicious row written straight to the DB (pre-fix data):
  // the PUBLIC read path must still neutralise it.
  const legacy = await db.insert(schema.ads).values({
    name: "Legacy evil",
    slot: "homepage-top",
    code: `<script>steal(document.cookie)</script><a href="javascript:alert(1)">click</a>`,
    imageUrl: "javascript:alert(1)",
    targetUrl: "https://example.com",
    active: 1,
  }).returning();
  const legacyId = legacy[0]!.id;
  void legacyId;
  const pub = await Actions.listActiveAds.handler(makeCtx("127.0.0.1"), {});
  const legacyPub = pub.ads.find((a) => a.name === "Legacy evil");
  check("H17 public read sanitises a legacy malicious row", Boolean(
    legacyPub && !/script|javascript:/i.test(legacyPub.code) && legacyPub.imageUrl === null,
  ));
  const ownerPub = pub.ads.find((a) => a.name === "Owner ad");
  check("H17 public read serves the sanitised Super Admin ad", Boolean(
    ownerPub && !/script|iframe|onerror|onclick/i.test(ownerPub.code),
  ));
  // Non-Super Admin toggle (re-sending the stored code unchanged) still works.
  const toggle = await opsAdminActions.adminSaveAd.handler(makeCtx(ADMIN_IP), {
    token: adminToken,
    id: saved.ad.id,
    name: saved.ad.name,
    slot: saved.ad.slot,
    code: saved.ad.code,
    active: 0,
  });
  check("H17 plain admin can still disable an ad (unchanged code re-sent)", toggle.ok === true && toggle.ad.enabled === false);
}

console.log("== lockout + audit trail ==");
{
  // 5 wrong passwords from one IP, then even the right one is locked out.
  for (let i = 0; i < 5; i++) {
    const attempt = await loginPassword(LOCKOUT_IP, EDITOR.email, "WrongPass123!");
    check(`S-1 wrong password ${i + 1}/5 rejected`, attempt.ok === false && attempt.error === "invalid_credentials");
  }
  const locked = await loginPassword(LOCKOUT_IP, EDITOR.email, "EditorReset123!");
  check("brute-force lockout: 6th attempt from the IP is too_many_attempts", locked.ok === false && locked.error === "too_many_attempts");
  const history = await db.select().from(schema.adminLoginHistory);
  check("S-8 failed attempts are in login history", history.filter((h) => h.success === 0).length >= 5);
  const audit = await db.select().from(schema.adminAuditLogs);
  const actionsSeen = new Set(audit.map((a) => a.action));
  check("S-8 mutations wrote audit rows (create/change/suspend/save_ad)", Boolean(
    actionsSeen.has("admin_create_user") &&
    actionsSeen.has("admin.change_password") &&
    actionsSeen.has("admin_suspend_user") &&
    actionsSeen.has("admin_save_ad"),
  ));
}

console.log("== H5 (cont): never-enrolled account recovers via reset ==");
{
  // Simulate a pre-change account: password set, no TOTP secret at all.
  const legacy = await db.insert(schema.adminUsers).values({
    email: "legacy@example.com",
    username: "legacy",
    name: "Legacy",
    passwordHash: hashPassword("LegacyPass123!"),
    role: "reporter",
    permissions: null,
    totpSecret: null,
    totpEnabled: 0,
    recoveryCodes: null,
    suspended: 0,
  }).returning();
  void legacy;
  emailShouldSucceed = true;
  const bot = await solveBot(FORGOT_IP);
  await authAdminActions.adminForgotPassword.handler(makeCtx(FORGOT_IP), {
    email: "legacy@example.com",
    ...bot,
  });
  const mailed = sentEmails.find((e) => e.recipients.includes("legacy@example.com"));
  const codeMatch = /(\d{6})/.exec(mailed?.body ?? "");
  const bot2 = await solveBot(FORGOT_IP);
  const reset = await authAdminActions.adminResetPassword.handler(makeCtx(FORGOT_IP), {
    email: "legacy@example.com",
    code: codeMatch?.[1] ?? "000000",
    newPassword: "LegacyNew123!",
    ...bot2,
  });
  check("H4/H5 reset for a never-enrolled account returns a fresh TOTP secret + codes", Boolean(
    reset.ok && reset.totpSecret && reset.recoveryCodes.length === 8,
  ));
  const login = await loginPassword(FORGOT_IP, "legacy@example.com", "LegacyNew123!");
  check("legacy account now requires TOTP (not password-only)", login.requiresTotp === true && login.token === null);
  const verified = await verifyTotp(FORGOT_IP, "legacy@example.com", "LegacyNew123!", totpCode(reset.totpSecret ?? ""));
  check("legacy account enrols with the recovery secret", Boolean(verified.ok && verified.token));
  void login;
}

console.log(`\n${passes} passed, ${failures} failed`);
if (failures > 0) process.exit(1);
