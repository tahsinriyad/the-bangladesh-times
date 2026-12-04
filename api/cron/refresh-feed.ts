// Vercel Cron target for the hourly feed refresh — the Vercel twin of
// the Muse runtime's managed cron job `news-portal-hourly-refresh`
// (space.json: action refreshFeed, every 1 hour). vercel.json declares
// the schedule (0 * * * *); on the free Hobby plan Vercel Cron only
// runs daily, so the same URL can instead be called hourly by any
// external scheduler with the CRON_SECRET bearer header — see
// DEPLOY-VERCEL.md.
//
// The handler itself only checks the secret and hands the job to the
// portal's actions endpoint (the refreshFeed action), so the refresh
// logic lives in exactly one place.

import { invokeAction, isAuthorizedCron, type VercelReq, type VercelRes } from "../_lib.js";

export const config = { maxDuration: 300 };

export default async function handler(req: VercelReq, res: VercelRes) {
  if (!isAuthorizedCron(req)) {
    res.status(401).json({ ok: false, error: "Missing or wrong cron secret." });
    return;
  }
  // Force the refresh: refreshFeed is a no-op when the cache is under
  // 30 minutes old, so a plain call from the hourly schedule would do
  // nothing whenever a manual/verification refresh ran recently (that
  // is exactly what skipped the 23:00 run on 2026-12-04, 11 minutes
  // after the setup verification refresh at 22:49). The scheduled run
  // must actually fetch, once an hour; the 30-minute gate still applies
  // to on-open refreshes from visitors.
  const result = await invokeAction("refreshFeed", { force: true });
  res.status(result.ok ? 200 : result.status).send(result.body);
}
