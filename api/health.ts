// GET /api/health — deployment + database health check.
//
// Reports the public origin, primary/backup database status
// (configured, kind, last success, last error cause), which
// backend is serving, and whether the fallback circuit breaker is
// open. It never prints secret values — only set / not-set, and
// error causes are sanitized (no URLs, no credentials).
//
// Default probe is SELECT 1 on each configured backend (reads no
// table rows, costs no quota). ?deep=1 additionally reads one real
// row from `articles` on each backend — SELECT 1 alone stayed
// green through the 2026-12-07 D1 quota outage, so the deep probe
// is the one that proves table reads work. `ok` is true when at
// least one backend answers; `degraded` is true when the primary
// is down / the breaker is open and the backup is serving.

import {
  databaseConfigured,
  dbStatus,
  probeBackend,
} from "../deploy/db.js";
import { siteOrigin, type VercelReq, type VercelRes } from "./_lib.js";

export default async function handler(req: VercelReq, res: VercelRes) {
  const url = new URL(req.url ?? "/api/health", "http://localhost");
  const deep = url.searchParams.get("deep") === "1";
  const before = dbStatus();
  const [primaryProbe, backupProbe] = await Promise.all([
    before.primary.configured
      ? probeBackend("primary", deep)
      : Promise.resolve(null),
    before.backup.configured
      ? probeBackend("backup", deep)
      : Promise.resolve(null),
  ]);
  const status = dbStatus();
  const anyOk = Boolean(primaryProbe?.ok || backupProbe?.ok);
  const database = !databaseConfigured()
    ? "not_configured"
    : anyOk
      ? "ok"
      : "unreachable";
  const degraded = Boolean(
    status.breakerOpen ||
      (primaryProbe && !primaryProbe.ok && backupProbe?.ok),
  );
  res.setHeader("cache-control", "no-store");
  res.status(200).json({
    ok: database === "ok",
    degraded,
    service: "the-bangladesh-times",
    origin: siteOrigin(),
    database,
    serving: degraded && status.backup.configured ? "backup" : status.serving,
    breaker: {
      open: status.breakerOpen,
      openUntil: status.breakerOpenUntil,
      fallbackCount: status.fallbackCount,
      lastFallbackAt: status.lastFallbackAt,
    },
    primary: {
      ...status.primary,
      probe: primaryProbe
        ? { ok: primaryProbe.ok, error: primaryProbe.error, deep }
        : null,
    },
    backup: {
      ...status.backup,
      probe: backupProbe
        ? { ok: backupProbe.ok, error: backupProbe.error, deep }
        : null,
    },
    cronSecret: process.env.CRON_SECRET ? "set" : "not_set",
    actionsEndpoint: process.env.ACTIONS_ENDPOINT ? "set" : "not_set",
    resendApiKey: process.env.RESEND_API_KEY ? "set" : "not_set",
    supportkoriWebhook: process.env.SUPPORTKORI_WEBHOOK_SECRET
      ? "set"
      : "not_set",
    time: new Date().toISOString(),
  });
}
