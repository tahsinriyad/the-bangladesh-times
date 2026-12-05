// GET /api/health — deployment health check.
//
// Reports whether the Vercel deployment is configured: the public
// origin it serves, whether the portable database is reachable, and
// whether the cron secret and the actions endpoint are set. It never
// prints secret values — only set / not-set.

import { getClient } from "../deploy/db.js";
import { siteOrigin, type VercelReq, type VercelRes } from "./_lib.js";

export default async function handler(_req: VercelReq, res: VercelRes) {
  let database: "ok" | "not_configured" | "unreachable" = "not_configured";
  if (process.env.TURSO_DATABASE_URL ?? process.env.DATABASE_URL) {
    try {
      await getClient().execute("SELECT 1");
      database = "ok";
    } catch {
      database = "unreachable";
    }
  }
  res.status(200).json({
    ok: true,
    service: "the-bangladesh-times",
    origin: siteOrigin(),
    database,
    cronSecret: process.env.CRON_SECRET ? "set" : "not_set",
    actionsEndpoint: process.env.ACTIONS_ENDPOINT ? "set" : "not_set",
    resendApiKey: process.env.RESEND_API_KEY ? "set" : "not_set",
    supportkoriWebhook: process.env.SUPPORTKORI_WEBHOOK_SECRET
      ? "set"
      : "not_set",
    time: new Date().toISOString(),
  });
}
