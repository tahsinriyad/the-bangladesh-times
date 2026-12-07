// Daily database backup + warm-standby sync (bulletproof-backup).
//
// Run by api/cron/backup.ts once a day (Vercel Cron, free tier).
// Two independent safety nets, both free:
//
// 1. EXPORT: every table of the serving database is dumped to a
//    gzipped JSON snapshot in the portal's existing R2 bucket
//    (same R2_* env vars as admin uploads — no new secrets, and
//    NOT the SECRET SERVER bucket) under
//    backups/tbt-db/YYYY-MM-DD.json.gz, plus a small
//    backups/tbt-db/latest.json manifest. The snapshot from 31
//    days ago is deleted after a successful upload, so retention
//    is ~30 daily snapshots. If R2 is not configured the export
//    is reported as skipped, never faked.
// 2. SYNC: the same rows are copied into the backup database
//    (Turso) so automatic fallback (deploy/db.ts) serves fresh
//    news, not a frozen copy. Content tables use INSERT OR
//    REPLACE (primary wins); user-data tables use INSERT OR
//    IGNORE (union — a subscriber/donation that landed on the
//    backup during a primary outage is never overwritten).
//    While Turso writes are quota-blocked (until 2027-01-01) the
//    sync reports "blocked" and skips gracefully; it resumes by
//    itself once writes unblock. No manual step either way.
//
// Quota cost: one full read of every table per day (~tens of
// thousands of rows-read at current size, against D1's 5M/day)
// and, once unblocked, a similar number of Turso rows-written per
// day (~1M/month worst case, against the 10M/month free quota).
//
// Restore: scripts/restore-backup.mjs + docs/BACKUP-RESTORE.md.

import { gzipSync } from "node:zlib";
import {
  dbStatus,
  rawBatchOn,
  rawOn,
  sanitizeDbError,
  type BackendName,
} from "./db.js";
import { deleteFromR2, getR2Config, uploadToR2 } from "../server/src/r2.js";

/** Tables whose rows are user data: union-sync, never overwrite. */
const UNION_TABLES = new Set([
  "newsletter_subscribers",
  "supporters",
  "donations",
  "push_subscriptions",
  "story_comments",
  "contact_messages",
  "verified_emails",
  "read_history",
  "bookmarks",
  "briefing_sends",
  "admin_users",
  "admin_sessions",
]);

export type BackupReport = {
  ok: boolean;
  source: BackendName | null;
  sourceKind: string | null;
  tables: number;
  rows: number;
  export: {
    status: "uploaded" | "skipped_not_configured" | "failed";
    key?: string;
    bytes?: number;
    prunedKey?: string;
    error?: string;
    missing?: string[];
  };
  sync: {
    status:
      | "synced"
      | "blocked"
      | "skipped_no_backup"
      | "skipped_source_is_backup"
      | "failed";
    rowsWritten?: number;
    error?: string;
  };
  time: string;
};

type TableDump = { columns: string[]; rows: unknown[][] };

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

async function listTables(source: BackendName): Promise<string[]> {
  const rows = await rawOn(
    source,
    "SELECT name FROM sqlite_master WHERE type='table' " +
      "AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name",
  );
  return rows.map((r) => String(r[0]));
}

async function dumpTable(
  source: BackendName,
  table: string,
): Promise<TableDump> {
  const info = await rawOn(source, `PRAGMA table_info(${quoteIdent(table)})`);
  const columns = info.map((r) => String(r[1]));
  const rows = await rawOn(source, `SELECT * FROM ${quoteIdent(table)}`);
  return { columns, rows };
}

function dateKey(date: Date): string {
  return `backups/tbt-db/${date.toISOString().slice(0, 10)}.json.gz`;
}

async function syncToBackup(
  dump: Record<string, TableDump>,
): Promise<BackupReport["sync"]> {
  let rowsWritten = 0;
  try {
    for (const [table, { columns, rows }] of Object.entries(dump)) {
      if (rows.length === 0 || columns.length === 0) continue;
      const verb = UNION_TABLES.has(table)
        ? "INSERT OR IGNORE"
        : "INSERT OR REPLACE";
      const colList = columns.map(quoteIdent).join(", ");
      // Chunk by parameter count (libSQL/D1 both cap ~100-999
      // bound params; 90 is the proven-safe chunk in this repo).
      const perRow = columns.length;
      const chunkRows = Math.max(1, Math.floor(90 / perRow));
      for (let i = 0; i < rows.length; i += chunkRows) {
        const slice = rows.slice(i, i + chunkRows);
        const placeholders = slice
          .map(() => `(${columns.map(() => "?").join(", ")})`)
          .join(", ");
        await rawBatchOn("backup", [
          {
            sql: `${verb} INTO ${quoteIdent(table)} (${colList}) VALUES ${placeholders}`,
            params: slice.flat(),
          },
        ]);
        rowsWritten += slice.length;
      }
    }
    return { status: "synced", rowsWritten };
  } catch (err) {
    const message = sanitizeDbError(err);
    // Turso quota block (Dec 2026): expected until 2027-01-01.
    // Report it plainly and let the next daily run retry.
    if (/blocked|quota|forbidden/i.test(message)) {
      return { status: "blocked", rowsWritten, error: message };
    }
    return { status: "failed", rowsWritten, error: message };
  }
}

export async function runBackup(now = new Date()): Promise<BackupReport> {
  const status = dbStatus();
  const report: BackupReport = {
    ok: false,
    source: null,
    sourceKind: null,
    tables: 0,
    rows: 0,
    export: { status: "failed" },
    sync: { status: "failed" },
    time: now.toISOString(),
  };

  // Read from the primary; if it is down, export the backup
  // instead — a snapshot of the standby is still a snapshot.
  let source: BackendName = "primary";
  let tables: string[];
  try {
    tables = await listTables("primary");
  } catch (err) {
    if (!status.backup.configured) throw err;
    source = "backup";
    tables = await listTables("backup");
  }
  report.source = source;
  report.sourceKind =
    source === "primary" ? status.primary.kind : status.backup.kind;

  const dump: Record<string, TableDump> = {};
  for (const table of tables) {
    dump[table] = await dumpTable(source, table);
    report.rows += dump[table].rows.length;
  }
  report.tables = tables.length;

  // 1) Export snapshot to R2.
  const r2 = getR2Config();
  if ("missing" in r2) {
    report.export = {
      status: "skipped_not_configured",
      missing: r2.missing,
    };
  } else {
    try {
      const payload = gzipSync(
        Buffer.from(
          JSON.stringify({
            format: "tbt-db-backup-v1",
            createdAt: now.toISOString(),
            source,
            sourceKind: report.sourceKind,
            tables: dump,
          }),
          "utf8",
        ),
      );
      const key = dateKey(now);
      await uploadToR2(r2.config, key, payload, "application/gzip");
      const manifest = Buffer.from(
        JSON.stringify({
          latest: key,
          createdAt: now.toISOString(),
          tables: report.tables,
          rows: report.rows,
          bytes: payload.length,
        }),
        "utf8",
      );
      await uploadToR2(
        r2.config,
        "backups/tbt-db/latest.json",
        manifest,
        "application/json",
      );
      report.export = { status: "uploaded", key, bytes: payload.length };
      // Retention: drop the snapshot from 31 days ago.
      const pruneDate = new Date(now.getTime() - 31 * 24 * 60 * 60 * 1000);
      const pruneKey = dateKey(pruneDate);
      try {
        await deleteFromR2(r2.config, pruneKey);
        report.export.prunedKey = pruneKey;
      } catch {
        // Pruning is best-effort; a failed delete never fails backup.
      }
    } catch (err) {
      report.export = { status: "failed", error: sanitizeDbError(err) };
    }
  }

  // 2) Warm-standby sync into the backup database.
  if (!status.backup.configured) {
    report.sync = { status: "skipped_no_backup" };
  } else if (source === "backup") {
    report.sync = { status: "skipped_source_is_backup" };
  } else {
    report.sync = await syncToBackup(dump);
  }

  report.ok =
    report.export.status !== "failed" && report.sync.status !== "failed";
  return report;
}
