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
//   sendBriefingEmail     → the Gmail API (GMAIL_* variables)
//
// Nothing here fakes a seam that is not configured:
//   - no database  → getDb() throws its clear "No database
//     configured" error, which the dispatcher turns into HTTP 503;
//   - no API key   → inference throws TranslationUnavailableError,
//     which callers already handle (stories serve in their original
//     language; the refresh still succeeds);
//   - no Gmail credentials → the briefing returns a clear
//     not-configured result, and the action releases its claim so a
//     later call can try again.
//
// No secret value is ever logged or returned.

import { google } from "googleapis";
import { z } from "zod";
import { getDb } from "../deploy/db.js";
import {
  TranslationUnavailableError,
  type PortalCtx,
  type SendBriefingEmailArgs,
  type SendBriefingEmailResult,
} from "../server/src/portal-context.js";

/* ------------------------------ translations ------------------------------ */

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
  const baseUrl = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(
    /\/+$/,
    "",
  );
  const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";

  const callOnce = async (): Promise<T> => {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(55_000),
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
  try {
    return await callOnce();
  } catch {
    return await callOnce();
  }
}

/* ------------------------------- Gmail send ------------------------------- */

/** RFC 2047 encoded-word for a subject containing non-ASCII text
 *  (the briefing subject carries an em dash). Plain ASCII passes
 *  through untouched. */
function encodeSubject(subject: string): string {
  if (/^[\x20-\x7E]*$/.test(subject)) return subject;
  return `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
}

async function sendBriefingEmailViaGmail(
  args: SendBriefingEmailArgs,
): Promise<SendBriefingEmailResult> {
  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN;
  const sender = process.env.GMAIL_SENDER;
  if (!clientId || !clientSecret || !refreshToken || !sender) {
    return {
      ok: false,
      sentCount: 0,
      error:
        "Gmail API is not configured for this deployment — set " +
        "GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN and " +
        "GMAIL_SENDER (see DEPLOY-VERCEL.md §3).",
    };
  }
  const oauth2 = new google.auth.OAuth2(clientId, clientSecret);
  oauth2.setCredentials({ refresh_token: refreshToken });
  const gmail = google.gmail({ version: "v1", auth: oauth2 });
  const mime = [
    `From: ${sender}`,
    `To: ${sender}`,
    `Bcc: ${args.recipients.join(", ")}`,
    `Subject: ${encodeSubject(args.subject)}`,
    `Content-Type: text/plain; charset="utf-8"`,
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(args.body, "utf8").toString("base64"),
  ].join("\r\n");
  const raw = Buffer.from(mime, "utf8").toString("base64url");
  await gmail.users.messages.send({ userId: "me", requestBody: { raw } });
  return { ok: true, sentCount: args.recipients.length, error: null };
}

/* --------------------------------- context -------------------------------- */

export function createVercelCtx(): PortalCtx {
  return {
    db: () => getDb(),
    inference: {
      complete: (prompt, { schema }) =>
        completeWithOpenAI(prompt, schema),
    },
    executePrivileged: async (contract, args) => {
      if (contract === "sendBriefingEmail") {
        return sendBriefingEmailViaGmail(args);
      }
      throw new Error(`Unknown privileged contract: ${contract}`);
    },
    invalidateQueries: () => {},
  };
}
