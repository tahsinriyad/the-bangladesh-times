// Restore a daily backup snapshot (deploy/backup.ts) into a
// database. Usage:
//
//   # 1. Download the snapshot from R2 (Cloudflare dashboard →
//   #    R2 → the portal bucket → backups/tbt-db/YYYY-MM-DD.json.gz)
//   #    or with any S3 client using the R2_* credentials.
//   # 2. Dry-run (prints table/row counts, writes nothing):
//   node scripts/restore-backup.mjs ./2026-12-08.json.gz --dry-run
//   # 3. Restore into the target named by the environment —
//   #    D1 via D1_PROXY_URL + D1_PROXY_SECRET, or Turso/local via
//   #    TURSO_DATABASE_URL + TURSO_AUTH_TOKEN / DATABASE_URL=file:…:
//   TURSO_DATABASE_URL=libsql://… TURSO_AUTH_TOKEN=… \
//     node scripts/restore-backup.mjs ./2026-12-08.json.gz
//
// Rows are INSERT OR REPLACE'd in chunks (existing rows with the
// same primary key are overwritten; rows absent from the snapshot
// are left alone — restore into a fresh/empty database for an
// exact copy, after running `node deploy/migrate.mjs` to create
// the schema). See docs/BACKUP-RESTORE.md.

import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
// A restore must hit exactly the target named in the env — never
// the build-time fallback. Set before importing db-client.
process.env.DB_CLIENT_NO_FALLBACK = "1";
const { createDbClient } = await import("../deploy/db-client.mjs");

const file = process.argv[2];
const dryRun = process.argv.includes("--dry-run");
if (!file) {
  console.error(
    "Usage: node scripts/restore-backup.mjs <snapshot.json.gz> [--dry-run]",
  );
  process.exit(1);
}

const raw = await readFile(file);
const text = file.endsWith(".gz")
  ? gunzipSync(raw).toString("utf8")
  : raw.toString("utf8");
const snapshot = JSON.parse(text);
if (snapshot.format !== "tbt-db-backup-v1" || !snapshot.tables) {
  console.error("Not a tbt-db-backup-v1 snapshot.");
  process.exit(1);
}
console.log(
  `Snapshot created ${snapshot.createdAt} from ${snapshot.source} (${snapshot.sourceKind})`,
);
let totalRows = 0;
for (const [table, dump] of Object.entries(snapshot.tables)) {
  console.log(`  ${table}: ${dump.rows.length} rows`);
  totalRows += dump.rows.length;
}
console.log(`  TOTAL: ${totalRows} rows`);
if (dryRun) {
  console.log("Dry run — nothing written.");
  process.exit(0);
}

const client = createDbClient();
if (!client) {
  console.error(
    "No target database configured: set D1_PROXY_URL+D1_PROXY_SECRET or TURSO_DATABASE_URL(+TURSO_AUTH_TOKEN).",
  );
  process.exit(1);
}
console.log(`Restoring into ${client.kind} …`);
const quote = (name) => `"${name.replace(/"/g, '""')}"`;
for (const [table, { columns, rows }] of Object.entries(snapshot.tables)) {
  if (rows.length === 0 || columns.length === 0) continue;
  const chunkRows = Math.max(1, Math.floor(90 / columns.length));
  for (let i = 0; i < rows.length; i += chunkRows) {
    const slice = rows.slice(i, i + chunkRows);
    const placeholders = slice
      .map(() => `(${columns.map(() => "?").join(", ")})`)
      .join(", ");
    await client.execute({
      sql: `INSERT OR REPLACE INTO ${quote(table)} (${columns.map(quote).join(", ")}) VALUES ${placeholders}`,
      args: slice.flat(),
    });
  }
  console.log(`  ${table}: restored ${rows.length} rows`);
}
console.log("Restore complete.");
