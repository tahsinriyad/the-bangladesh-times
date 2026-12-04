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

import { createClient } from "@libsql/client";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const url = process.env.TURSO_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error(
    "Set TURSO_DATABASE_URL (and TURSO_AUTH_TOKEN) or DATABASE_URL first — see DEPLOY-VERCEL.md.",
  );
  process.exit(1);
}

const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
const drizzleDir = join(dirname(fileURLToPath(import.meta.url)), "..", "drizzle");

await client.execute(
  "CREATE TABLE IF NOT EXISTS _portal_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)",
);
const done = await client.execute("SELECT name FROM _portal_migrations");
const applied = new Set(done.rows.map((r) => String(r.name)));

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
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  for (const statement of statements) {
    await client.execute(statement);
  }
  await client.execute({
    sql: "INSERT INTO _portal_migrations (name, applied_at) VALUES (?, ?)",
    args: [file, Date.now()],
  });
  count++;
  console.log(`apply ${file} (${statements.length} statements)`);
}
console.log(
  count === 0
    ? "Database is up to date — no new migrations."
    : `Done — ${count} migration file(s) applied.`,
);
