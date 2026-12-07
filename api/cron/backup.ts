// Daily database backup + warm-standby sync (Vercel Cron target,
// declared in vercel.json: 20:00 UTC = 02:00 Asia/Dhaka, free
// Hobby tier allows daily crons). Also callable by an external
// scheduler with the same CRON_SECRET bearer as the other crons.
//
// Exports a gzipped JSON snapshot of every table to R2 and syncs
// the rows into the Turso backup database so automatic fallback
// serves fresh news. See deploy/backup.ts + docs/BACKUP-RESTORE.md.
// The JSON report names statuses only — never secret values.

import { runBackup } from "../../deploy/backup.js";
import { sanitizeDbError } from "../../deploy/db.js";
import { isAuthorizedCron, type VercelReq, type VercelRes } from "../_lib.js";

export const config = { maxDuration: 300 };

export default async function handler(req: VercelReq, res: VercelRes) {
  if (!isAuthorizedCron(req)) {
    res.status(401).json({ ok: false, error: "Missing or wrong cron secret." });
    return;
  }
  try {
    const report = await runBackup();
    res.setHeader("cache-control", "no-store");
    res.status(report.ok ? 200 : 500).json(report);
  } catch (err) {
    res.setHeader("cache-control", "no-store");
    res.status(500).json({
      ok: false,
      error: `Backup failed: ${sanitizeDbError(err)}`,
      time: new Date().toISOString(),
    });
  }
}
