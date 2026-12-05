// Vercel-side PortalCtx for The Bangladesh Times.
//
// Builds the SDK-free context (server/src/portal-context.ts) from the
// deployment's environment, rebinding exactly the three seams the
// Muse runtime provides natively:
//
//   ctx.db                → deploy/db.ts (Turso/libSQL, same schema)
//   ctx.inference         → an OpenAI-compatible chat API
//                           (OPENAI_API_KEY / OPENAI_BASE_URL /
//                           OPENAI_MODEL)
//   sendBriefingEmail     → Resend (RESEND_API_KEY)
//
// Nothing here fakes a seam that is not configured:
//   - no database  → getDb() throws its clear "No database
//     configured" error, which the dispatcher turns into HTTP 503;
//   - no API key   → inference throws TranslationUnavailableError,
//     which callers already handle (stories serve in their original
//     language; the refresh still succeeds);
//   - no Resend key → the briefing returns a clear
//     not-configured result, and the action releases its claim so a
//     later call can try again.
//
// The Resend send uses plain HTTPS (fetch) against Resend's email
// endpoint. No secret value is ever logged or returned.

import { z } from "zod";
import { getDb } from "../deploy/db.js";
import { clientIpFromHeaders, userAgentFromHeaders, type VercelReq } from "./_lib.js";
import {
  TranslationUnavailableError,
  type PortalCtx,
  type SendBriefingEmailArgs,
  type SendBriefingEmailResult,
} from "../server/src/portal-context.js";

/* ------------------------------ translations ------------------------------ */

// Translation provider: OpenRouter (LIVE since the 2026-12-05 flip;
// the previous provider is removed — see DEPLOY-VERCEL.md §7a).
// Base URL https://openrouter.ai/api/v1, model
// baidu/ernie-5.5-flash-preview:free. The model was verified
// 2026-12-05 against OpenRouter's live GET /api/v1/models: prompt
// $0 + completion $0, supports response_format and
// structured_outputs, 1,024,000-token context. (openai/gpt-oss-20b:free
// was NOT in that live list, so it is not used here — free routes
// come and go, re-check /api/v1/models when changing the model.)
// Model history, 2026-12-05: the flip first used
// nvidia/nemotron-3.5-super-vl:free (also verified free, 20/20 JSON
// in an independent Nov-2026 benchmark) — but live it answered
// ~26s per call and a 2-story translation 504'd at Vercel's 60s
// function cap, and the backfill stalled; the Ernie "flash" model
// is the speed-optimised free route with the same JSON support, so
// it replaced Nemotron the same day. If Ernie ever slows or leaves
// the free list, Nemotron (same JSON support) is the fallback.
// free-tier limits apply (20 req/min, 50 req/day on a fresh key —
// 1,000/day once $10 of credits is bought), so pre-translation will
// still throttle under the free tier; the 429 backoff in
// server/src/actions.ts already handles that. Explicit
// OPENAI_BASE_URL / OPENAI_MODEL env vars still override both
// defaults (the model stays env-configurable), and the key keeps
// the OPENAI_API_KEY name (its value is the OpenRouter key). No key
// is ever hardcoded anywhere.
//
// Migration guard: the pre-flip deployment carried
// OPENAI_MODEL=openai/gpt-oss-20b (the old provider's model id).
// Left in place, that value would point OpenRouter at the PAID
// gpt-oss-20b route instead of the free model above — so when the
// base URL is OpenRouter and the model is that legacy id, it is
// treated as unset and the free model is used. Set OPENAI_MODEL
// explicitly to the free model id in Vercel to make this guard
// dormant (and to make the live model visible in the dashboard).
const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
const OPENROUTER_MODEL = "baidu/ernie-5.5-flash-preview:free";
const LEGACY_MODEL_ID = "openai/gpt-oss-20b";

async function completeWithOpenAI<T>(
  prompt: string,
  schema: z.ZodType<T>,
): Promise<T> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new TranslationUnavailableError(
      "Translation is not configured for this deployment — set " +
        "OPENAI_API_KEY (see DEPLOY-VERCEL.md §3). Stories are served " +
        "in their original language.",
    );
  }
  const baseUrl = (
    process.env.OPENAI_BASE_URL ?? OPENROUTER_BASE_URL
  ).replace(/\/+$/, "");
  let model = process.env.OPENAI_MODEL ?? OPENROUTER_MODEL;
  if (baseUrl === OPENROUTER_BASE_URL && model === LEGACY_MODEL_ID) {
    model = OPENROUTER_MODEL;
  }

  // Providers reject response_format json_object unless the prompt
  // itself contains the word "json" — and the model never sees the
  // zod schema, so the shape must be spelled out too, or it guesses
  // a different top-level key / field names (it echoed the prompt's
  // "headline"/"summary" labels and the parse failed).
  // Both call sites expect { items: [...] }, so derive the exact
  // item keys from the schema and name them here.
  let itemKeys: string[] | null = null;
  try {
    const shape = (
      schema as unknown as { shape?: Record<string, unknown> }
    ).shape;
    const itemsField = shape?.items as
      | { element?: { shape?: Record<string, unknown> } }
      | undefined;
    const elementShape = itemsField?.element?.shape;
    if (elementShape) itemKeys = Object.keys(elementShape);
  } catch {
    itemKeys = null;
  }
  const jsonPrompt =
    prompt +
    "\n\nReturn the result as a JSON object with a single top-level " +
    'key "items" whose value is an array of objects' +
    (itemKeys
      ? `; each object must have exactly these keys: ${itemKeys
          .map((k) => `"${k}"`)
          .join(", ")}`
      : " matching the requested fields") +
    ", one entry per input item, keeping each item's id/index unchanged. " +
    "Keep numeric fields (id, index) as JSON numbers, not strings.";

  const callOnce = async (): Promise<T> => {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
        // OpenRouter asks callers to identify the app.
        "HTTP-Referer": "https://thebangladeshtimes.asf.run",
        "X-Title": "The Bangladesh Times",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: jsonPrompt }],
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(50_000),
    });
    if (!res.ok) {
      throw new Error(`Translation API returned HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      choices?: { message?: { content?: unknown } }[];
    };
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error("Translation API returned an empty reply");
    }
    return schema.parse(JSON.parse(content));
  };

  // One retry on a failed call (usually a malformed JSON reply), then
  // the error surfaces to the caller — never a synthesized translation.
  // C5 (Batch C): never retry a rate-limit (HTTP 429). Retrying a
  // 429 doubles the calls exactly when the provider is telling us
  // to stop, and preTranslateRecent's split-and-retry did the same —
  // together they stampeded the previous provider's free tier until
  // almost nothing got translated (93/3,076 English cached).
  // Same for a timeout: a call that timed out once will time out
  // again, and a retry would push the Vercel function (60s cap) into
  // a 504 — the 50s per-call timeout above leaves room for one fast
  // retry, not for two slow calls.
  try {
    return await callOnce();
  } catch (err) {
    if (
      err instanceof Error &&
      (/HTTP 429|rate.?limit/i.test(err.message) ||
        /timed out|timeout|aborted|abort/i.test(err.message) ||
        err.name === "TimeoutError" ||
        err.name === "AbortError")
    ) {
      throw err;
    }
    return await callOnce();
  }
}

/* ------------------------------- Resend send ------------------------------ */

/** The Morning Briefing goes out from the paper's own address via
 *  Resend (domain thebangladeshtimes.asf.run is verified there).
 *  The API key lives in the RESEND_API_KEY env var — never in code.
 *  Resend's `html` + `text` fields send a multipart/alternative mail:
 *  HTML clients show the logo-headed version, plain-text clients get
 *  the text body. The mail is addressed to the sender itself with
 *  every subscriber in BCC so the list stays private. */
async function sendBriefingEmailViaResend(
  args: SendBriefingEmailArgs,
): Promise<SendBriefingEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      sentCount: 0,
      error:
        "Resend is not configured for this deployment — set " +
        "RESEND_API_KEY (see DEPLOY-VERCEL.md §3).",
    };
  }
  const sender = "The Bangladesh Times <info@thebangladeshtimes.asf.run>";
  const sendRes = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      from: sender,
      to: ["info@thebangladeshtimes.asf.run"],
      bcc: args.recipients,
      subject: args.subject,
      text: args.body,
      ...(args.htmlBody ? { html: args.htmlBody } : {}),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!sendRes.ok) {
    let detail = "";
    try {
      const data = (await sendRes.json()) as { message?: unknown };
      if (typeof data.message === "string") detail = `: ${data.message}`;
    } catch {
      // Fall through with the bare status.
    }
    return {
      ok: false,
      sentCount: 0,
      error: `Resend send failed: HTTP ${sendRes.status}${detail}`,
    };
  }
  return { ok: true, sentCount: args.recipients.length, error: null };
}

/* --------------------------------- context -------------------------------- */

export function createVercelCtx(req?: VercelReq): PortalCtx {
  return {
    db: () => getDb(),
    // The transport-supplied client IP / user agent, when this
    // context is built for a real HTTP request (api/actions.ts
    // passes its req). Cron and other non-HTTP callers omit req and
    // get nulls, which the bot-check guard treats as "no IP".
    clientIp: req ? clientIpFromHeaders(req) : null,
    userAgent: req ? userAgentFromHeaders(req) : null,
    inference: {
      configured: Boolean(process.env.OPENAI_API_KEY?.trim()),
      complete: (prompt, { schema }) =>
        completeWithOpenAI(prompt, schema),
    },
    executePrivileged: async (contract, args) => {
      if (contract === "sendBriefingEmail") {
        return sendBriefingEmailViaResend(args);
      }
      throw new Error(`Unknown privileged contract: ${contract}`);
    },
    invalidateQueries: () => {},
  };
}
