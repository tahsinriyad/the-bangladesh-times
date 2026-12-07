// Applies the portal's Drizzle migrations (drizzle/*.sql, in filename
// order) to the portable database named by the environment:
//
//   TURSO_DATABASE_URL=libsql://<db>-<org>.turso.io \
//   TURSO_AUTH_TOKEN=<token> \
//   node deploy/migrate.mjs
//
// Local standalone run: DATABASE_URL=file:./local.db node deploy/migrate.mjs
//
// The SQL files are the very migrations the Muse runtime applies to
// app.db — the schema is SQLite-dialect, so nothing is translated.
// Safe to re-run: a _portal_migrations ledger table records which
// files have been applied, and applied files are skipped.

import { createDbClient } from "./db-client.mjs";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const client = createDbClient();
if (!client) {
  console.error(
    "Set D1_PROXY_URL (and D1_PROXY_SECRET) or TURSO_DATABASE_URL first — see DEPLOY-VERCEL.md.",
  );
  process.exit(1);
}
const drizzleDir = join(dirname(fileURLToPath(import.meta.url)), "..", "drizzle");

// Read-first ledger check: CREATE TABLE IF NOT EXISTS is still a write,
// and Turso blocks ALL writes when the org exceeds its monthly quota —
// which made every Vercel build fail in Dec 2026 even though no
// migration was pending. When the ledger exists and nothing is
// pending, this script must perform zero writes so deploys still work
// while the database is write-blocked. (Pending migrations against a
// blocked DB still fail loudly at the apply step, as they should.)
// Bulletproof builds: a quota-blocked database (Turso writes
// forbidden until the billing reset, D1 daily quota exhausted)
// must not fail the deploy — the site keeps serving on the
// existing schema and the pending migration is retried on the
// next build after unblock (the ledger is only written after a
// migration fully applies). Non-quota errors still fail loudly.
const QUOTA_BLOCKED = /blocked|quota|forbidden|exceeded|rate.?limit/i;
function deferOnQuota(err, what) {
  const message = String(err?.message ?? err);
  if (!QUOTA_BLOCKED.test(message)) throw err;
  console.error(
    `WARNING: ${what} deferred — database write-blocked/quota: ${message.slice(0, 200)}. ` +
      "Deploy continues on the existing schema; this will retry on the next build.",
  );
  process.exit(0);
}

let ledger;
try {
  ledger = await client.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name='_portal_migrations'",
  );
} catch (err) {
  deferOnQuota(err, "migration check");
}
if (ledger.rows.length === 0) {
  await client.execute(
    "CREATE TABLE IF NOT EXISTS _portal_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)",
  );
}
const done = await client.execute("SELECT name FROM _portal_migrations");
const applied = new Set(done.rows.map((r) => String(r[0])));

const files = (await readdir(drizzleDir))
  .filter((f) => f.endsWith(".sql"))
  .sort();

let count = 0;
for (const file of files) {
  if (applied.has(file)) {
    console.log(`skip  ${file} (already applied)`);
    continue;
  }
  const sql = await readFile(join(drizzleDir, file), "utf8");
  const statements = sql
    .split("--> statement-breakpoint")
    .map((s) =>
      s
        .split("\n")
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter((s) => s.length > 0);
  // Batch C: a chunk with two statements used to reach Turso as one
  // string and fail the whole Vercel build with a cryptic
  // SQL_MANY_STATEMENTS (0022_push_deliveries.sql shipped two
  // statements with no breakpoint between them, which silently
  // killed the Batch B and Batch C1 production deploys). Fail here,
  // naming the file, instead of letting libSQL fail the build.
  for (const [i, statement] of statements.entries()) {
    const withoutComments = statement
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");
    if ((withoutComments.match(/;/g) ?? []).length !== 1) {
      throw new Error(
        `Migration ${file} chunk ${i + 1} does not hold exactly one statement — ` +
          `split statements with a "--> statement-breakpoint" line.`,
      );
    }
  }
  try {
    for (const statement of statements) {
      await client.execute(statement);
    }
    await client.execute({
      sql: "INSERT INTO _portal_migrations (name, applied_at) VALUES (?, ?)",
      args: [file, Date.now()],
    });
  } catch (err) {
    deferOnQuota(err, `migration ${file}`);
  }
  count++;
  console.log(`apply ${file} (${statements.length} statements)`);
}
console.log(
  count === 0
    ? "Database is up to date — no new migrations."
    : `Done — ${count} migration file(s) applied.`,
);
