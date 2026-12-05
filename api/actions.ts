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
//   GET                    → the action list (HTTP 200)
//   unknown action         → 404 with the action list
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

const ACTION_NAMES = Object.keys(Actions);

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
  if (req.method === "GET") {
    res.status(200).json({
      ok: true,
      actions: ACTION_NAMES,
      note: "POST { action, args } to run an action.",
    });
    return;
  }
  if (req.method !== "POST") {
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
      actions: ACTION_NAMES,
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
  res.status(result.status).json(result.body);
}
