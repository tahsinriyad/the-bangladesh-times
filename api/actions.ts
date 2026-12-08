// POST /api/actions — the Vercel-side entry point for the portal's
// server actions.
//
// The actions live in server/src/actions.ts as SDK-free definitions
// (see server/src/portal-context.ts); this endpoint runs them against
// the Vercel context from ./_ctx.ts (Turso/libSQL database,
// OpenAI-compatible translations, Resend briefing) through the
// shared dispatcher. The cron functions and this dispatcher share the
// { action, args } JSON contract the client already uses.
//
//   POST { action, args }  → the action's response object (HTTP 200)
//   GET ?action=X&args={}  → public read actions only (allowlist
//                            below), edge-cached (s-maxage + SWR +
//                            stale-if-error) so visitor polls do not
//                            hit the database. Personalized args
//                            (clientId/token/email) are stripped /
//                            refused: a shared cache must never hold
//                            one reader's data. The client overlays
//                            its own bookmark flags locally.
//   GET (anything else)    → 405 (F8: the old GET listed every
//                            action name incl. all admin actions)
//   bad arguments          → 400 with the validation message
//   no database configured → 503 with the clear "not configured"
//                            message — never empty fake results
//   handler failure        → 500 with the error message
//
// Until the Turso database is connected (TURSO_DATABASE_URL /
// TURSO_AUTH_TOKEN in the Vercel project — see DEPLOY-VERCEL.md §4),
// every database-backed action answers 503; that is the honest
// result at this stage, not a failure of the adapter.

import { Actions } from "../server/src/actions.js";
import { createDispatcher } from "../server/src/portal-context.js";
import { createVercelCtx } from "./_ctx.js";
import { isAuthorizedCron, type VercelReq, type VercelRes } from "./_lib.js";

/** Public, non-personalized read actions safe for shared edge
 *  caching, with their s-maxage seconds. Everything else — writes,
 *  admin, newsletter, comments, bookmarks/history, engagement —
 *  stays POST-only and uncached. Keep in sync with the client list
 *  in client/src/api.ts. */
export const PUBLIC_READ_CACHE: Record<string, number> = {
  listArticles: 120,
  listLiveUpdates: 60,
  listTopStories: 120,
  listTrending: 120,
  listPhotos: 120,
  listBreaking: 60,
  // Public site-mode/settings read, polled every 30s by every open
  // tab — as an uncached POST that was one D1 read per tab per
  // poll (Dec 8 rows_read exhaustion). 60s shared cache keeps the
  // mode switch visible within about a minute.
  getSiteSettings: 60,
  listArticlesByDate: 300,
  listFilterOptions: 300,
  getFeedStatus: 300,
  getNewsletterStatus: 300,
  listRecentSupporters: 300,
  listActiveAds: 120,
  getWeather: 300,
  getPrayerTimes: 1800,
  getMarkets: 300,
  getArticleById: 300,
  getSitemap: 900,
  getRobotsTxt: 900,
};

const PERSONAL_ARG_KEYS = ["clientId", "token", "email", "endpoint"];

// The dispatcher is built per request, not once at module load: the
// context carries this request's client IP / user agent (from the
// transport headers), which the admin bot check + brute-force guard
// rely on. A module-level dispatcher would share one context — and
// one IP — across every caller.
function dispatchFor(req: VercelReq) {
  return createDispatcher(Actions, () => createVercelCtx(req));
}

type ReqWithBody = VercelReq & { body?: unknown };

function readJsonBody(req: ReqWithBody): unknown {
  const body = req.body;
  if (typeof body === "string") return JSON.parse(body);
  return body;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method === "GET" || req.method === "HEAD") {
    const url = new URL(req.url ?? "/", "http://localhost");
    const action = url.searchParams.get("action") ?? "";
    const sMaxAge = PUBLIC_READ_CACHE[action];
    if (sMaxAge === undefined) {
      res.setHeader("allow", "POST");
      res.setHeader("cache-control", "no-store");
      res.status(405).json({ ok: false, error: "Method not allowed." });
      return;
    }
    let args: Record<string, unknown> = {};
    const rawArgs = url.searchParams.get("args");
    if (rawArgs) {
      if (rawArgs.length > 2048) {
        res.setHeader("cache-control", "no-store");
        res.status(400).json({ ok: false, error: "args too large." });
        return;
      }
      try {
        const parsed: unknown = JSON.parse(rawArgs);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("args must be an object");
        }
        args = parsed as Record<string, unknown>;
      } catch {
        res.setHeader("cache-control", "no-store");
        res.status(400).json({ ok: false, error: "args is not valid JSON." });
        return;
      }
    }
    // Never let personalized identifiers into a shared cache key or
    // response: strip them (bookmark flags come back false; the
    // client overlays its own saved set).
    for (const key of PERSONAL_ARG_KEYS) delete args[key];
    const result = await dispatchFor(req)(action, args);
    if (result.status === 200) {
      res.setHeader(
        "cache-control",
        `public, max-age=0, s-maxage=${sMaxAge}, stale-while-revalidate=300, stale-if-error=86400`,
      );
    } else {
      res.setHeader("cache-control", "no-store");
    }
    if (req.method === "HEAD") {
      res.status(result.status).send("");
      return;
    }
    res.status(result.status).json(result.body);
    return;
  }
  if (req.method !== "POST") {
    res.setHeader("allow", "GET, POST");
    res.status(405).json({ ok: false, error: "Method not allowed." });
    return;
  }
  let payload: unknown;
  try {
    payload = readJsonBody(req as ReqWithBody);
  } catch {
    res.status(400).json({ ok: false, error: "Request body is not valid JSON." });
    return;
  }
  const action =
    payload && typeof payload === "object"
      ? (payload as { action?: unknown }).action
      : undefined;
  const args =
    payload && typeof payload === "object"
      ? (payload as { args?: unknown }).args
      : undefined;
  if (typeof action !== "string" || !action) {
    res.status(400).json({
      ok: false,
      error: "Request body must be { action, args }.",
    });
    return;
  }
  // C2 (Batch C): sendMorningBriefing is cron-only over HTTP. The
  // public signup box used to call it directly, so any visitor
  // could fire the mass briefing email and eat the day's one send
  // before the 07:00 schedule ran. Only the scheduled cron may
  // invoke it here — Vercel cron (api/cron/morning-briefing) and
  // the external scheduler both send Authorization: Bearer
  // CRON_SECRET via invokeAction. The Muse runtime's managed cron
  // never touches this endpoint (it calls the action through the
  // SDK adapter), and the admin panel has its own admin-only send
  // action, so neither scheduled nor manual admin sends break.
  // Anything else gets 403 and no mail goes out.
  if (action === "sendMorningBriefing" && !isAuthorizedCron(req)) {
    res.status(403).json({
      ok: false,
      error:
        "The Morning Briefing is sent only by the daily schedule. Use the admin panel to send one manually.",
    });
    return;
  }
  const result = await dispatchFor(req)(action, args ?? {});
  res.setHeader("cache-control", "no-store");
  res.status(result.status).json(result.body);
}
