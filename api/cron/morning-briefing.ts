// Vercel Cron target for The Morning Briefing — the Vercel twin of
// the Muse runtime's managed cron job `news-portal-morning-briefing`
// (space.json: action sendMorningBriefing, daily 07:00 Asia/Dhaka).
// Vercel Cron schedules are UTC, and Dhaka is UTC+6 year-round, so
// 07:00 in Dhaka is 01:00 UTC: vercel.json declares `0 1 * * *`.
//
// The handler only checks the secret and hands the job to the
// portal's actions endpoint (the sendMorningBriefing action); the
// action itself guarantees the briefing can never go twice in one
// Dhaka day.

import { invokeAction, isAuthorizedCron, type VercelReq, type VercelRes } from "../_lib.js";

export const config = { maxDuration: 300 };

export default async function handler(req: VercelReq, res: VercelRes) {
  if (!isAuthorizedCron(req)) {
    res.status(401).json({ ok: false, error: "Missing or wrong cron secret." });
    return;
  }
  const result = await invokeAction("sendMorningBriefing");
  res.status(result.ok ? 200 : result.status).send(result.body);
}
