// SDK-free action context for The Bangladesh Times.
//
// Inside the Muse runtime the actions in server/src/actions.ts run
// through @hatch/space-sdk: each action is a defineAction definition
// and its handler receives the runtime Ctx (ctx.db, ctx.inference,
// ctx.executePrivileged, ctx.invalidateQueries). None of that exists
// on Vercel, and the SDK package is not installable outside the Muse
// runtime — so the actions are written against this small interface
// instead, and each runtime supplies its own context:
//
//   Muse runtime  → server/src/actions.muse.ts re-wraps these plain
//                   definitions with the real SDK defineAction and
//                   adapts the runtime Ctx (see that file).
//   Vercel        → api/_ctx.ts builds the context from deploy/db.ts
//                   (Turso/libSQL), an OpenAI-compatible API for
//                   translations, and Resend for the briefing.
//
// The business logic in actions.ts never sees which runtime it is on:
// it only calls the four methods below. Nothing here fakes data —
// when a seam is not configured (no database, no translation key,
// no Resend key) the Vercel context throws or returns a clear
// error, and the dispatcher turns it into an honest HTTP error.

import { z } from "zod";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema.js";

export type PortalDb = LibSQLDatabase<typeof schema>;

/** Privileged contracts the actions can invoke, by name. */
export type PrivilegedContractName = "sendBriefingEmail";

export type SendBriefingEmailArgs = {
  recipients: string[];
  subject: string;
  body: string;
  /** Optional HTML twin of `body`, headed by the site logo. When
   *  present the sender delivers a multipart/alternative message so
   *  HTML-capable clients show the logo header and plain-text
   *  clients still get `body`. */
  htmlBody?: string;
};

export type SendBriefingEmailResult = {
  ok: boolean;
  sentCount: number;
  error: string | null;
};

/** Thrown when a translation is requested but no translation provider
 *  is configured. Callers already handle it: preTranslateRecent logs
 *  the batch and leaves it untranslated (the refresh still succeeds),
 *  and article-body translation returns null so the reader shows the
 *  story as unavailable in that language instead of invented text. */
export class TranslationUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TranslationUnavailableError";
  }
}

export interface PortalCtx {
  /** The portal database (Drizzle, SQLite dialect). Throws a clear
   *  "No database configured" error when no database is configured —
   *  never a fake or empty stand-in. */
  db(): PortalDb;
  inference: {
    /** Whether a translation provider is actually configured on
     *  this deployment. False when no API key is set: callers must
     *  not attempt translations (they would only fail), must not
     *  hide untranslated stories, and must report not_configured
     *  instead of faking translations. Always true in the Muse
     *  runtime, where the model is built in. */
    configured: boolean;
    /** Ask the translation model for a JSON answer matching `schema`.
     *  Throws TranslationUnavailableError when no translation provider
     *  is configured, and a plain Error when the provider fails. */
    complete<T>(
      prompt: string,
      opts: { schema: z.ZodType<T> },
    ): Promise<T>;
  };
  executePrivileged(
    contract: PrivilegedContractName,
    args: SendBriefingEmailArgs,
  ): Promise<SendBriefingEmailResult>;
  /** Tell the client its cached queries are stale. A no-op on
   *  runtimes without a live query client (the Vercel client refetches
   *  on its own after mutations). */
  invalidateQueries(): void;
  /** The IP the HTTP request really came from, as seen by the
   *  transport (Vercel: first entry of x-forwarded-for). Absent on
   *  runtimes without an HTTP transport (the Muse runtime). The
   *  admin bot check + brute-force guard use this — never a
   *  client-supplied IP, which is spoofable. */
  clientIp?: string | null;
  /** The request's User-Agent header, same transport source as
   *  clientIp; used only for the login-history device column. */
  userAgent?: string | null;
}

export type PortalActionDef<
  R extends z.ZodTypeAny = z.ZodTypeAny,
  S extends z.ZodTypeAny = z.ZodTypeAny,
> = {
  description: string;
  request: R;
  response: S;
  /** Privileged contracts this action may invoke, by name. Kept as
   *  plain metadata here; the Muse adapter maps the names back to the
   *  real SDK contracts (see actions.muse.ts). */
  privileged?: PrivilegedContractName[];
  handler: (ctx: PortalCtx, args: z.infer<R>) => Promise<z.infer<S>>;
};

/** Pass-through that keeps the definition's inferred request/response
 *  types (so the client can still derive its types from typeof Actions)
 *  without importing the Muse SDK. */
export function definePortalAction<
  R extends z.ZodTypeAny,
  S extends z.ZodTypeAny,
>(def: PortalActionDef<R, S>): PortalActionDef<R, S> {
  return def;
}

export type DispatchResult = { status: number; body: unknown };

/** Runs one action by name against a context built by `ctxFactory`.
 *  Argument validation failures are 400, unknown actions are 404 with
 *  the action list, a missing database is 503 with the clear
 *  "not configured" message, and any other handler failure is 500.
 *  Never returns invented data. */
export function createDispatcher(
  defs: Record<string, PortalActionDef>,
  ctxFactory: () => PortalCtx,
): (action: string, args: unknown) => Promise<DispatchResult> {
  const names = Object.keys(defs);
  return async (action, args) => {
    const def = defs[action];
    if (!def) {
      return {
        status: 404,
        body: {
          ok: false,
          error: `Unknown action: ${action}`,
          actions: names,
        },
      };
    }
    let parsed: unknown;
    try {
      parsed = def.request.parse(args ?? {});
    } catch (err) {
      return {
        status: 400,
        body: {
          ok: false,
          error: `Invalid arguments for ${action}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        },
      };
    }
    try {
      const result = await def.handler(ctxFactory(), parsed);
      return { status: 200, body: def.response.parse(result) };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // Auth failures are the caller's session, not a server failure:
      // 401 for a dead/unknown session (the admin panel answers by
      // sending the admin back to log in), 403 for a live session
      // without the permission. Anything else keeps the old mapping
      // (503 for a missing database, 500 for a handler failure).
      const status = message.startsWith("No database configured")
        ? 503
        : message === "Invalid or expired admin session."
          ? 401
          : message === "This admin account is suspended." ||
              message === "You do not have permission to do that."
            ? 403
            : 500;
      return { status, body: { ok: false, error: message } };
    }
  };
}
