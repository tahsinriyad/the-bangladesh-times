// Muse-runtime entry point for the portal's actions.
//
// The Muse runtime loads the built server bundle (server/dist/actions.js)
// and expects each action to be an @hatch/space-sdk defineAction
// definition, with the privileged contracts as real SDK contract
// objects and handlers receiving the runtime Ctx. The plain
// definitions in ./actions.ts carry none of that (they are written
// against the SDK-free PortalCtx so the same code also runs on
// Vercel), so this file re-wraps them: every definition goes through
// the real SDK defineAction, the "sendBriefingEmail" metadata marker
// is mapped back to the real privileged contract, and each handler
// runs against a PortalCtx adapted from the runtime Ctx.
//
// Build with the package script (bun run build:server), which builds
// THIS file to server/dist/actions.js — the module the runtime loads.
// The plain ./actions.ts must never be built directly for the Muse
// runtime: its handlers call ctx.executePrivileged with a contract
// *name*, which the runtime Ctx does not accept.
//
// This file is intentionally excluded from the repo's tsconfig typecheck:
// @hatch/space-sdk and the generated @space/privileged contract only
// resolve inside the Muse runtime. Verify it with
//   bun build ./src/actions.muse.ts --target=bun \
//     --external:@hatch/space-sdk --external:@space/privileged \
//     --outfile=/tmp/muse-actions-check.js
// which proves the module is syntactically valid and its own code is
// coherent (the SDK calls themselves are reproduced exactly as the
// pre-adapter actions.ts made them).

import { defineAction, type Ctx } from "@hatch/space-sdk";
import { privileged } from "@space/privileged";
import { z } from "zod";
import { Actions as PlainActions } from "./actions.js";
import type {
  PortalActionDef,
  PortalCtx,
} from "./portal-context.js";
import * as schema from "./schema.js";

/** Adapts the Muse runtime Ctx to the SDK-free PortalCtx the plain
 *  handlers expect. All four methods map one-to-one; the only
 *  translation is executePrivileged, which takes a contract name here
 *  and the real contract object on the runtime side. */
function adaptCtx(ctx: Ctx): PortalCtx {
  return {
    db: () => ctx.db<typeof schema>(),
    inference: {
      // The Muse runtime always has its model: translations are
      // configured there by construction.
      configured: true,
      complete: (prompt, opts) => ctx.inference.complete(prompt, opts),
    },
    executePrivileged: (_contract, args) =>
      ctx.executePrivileged(privileged.sendBriefingEmail, args),
    invalidateQueries: () => ctx.invalidateQueries(),
    // The Muse runtime has no HTTP transport, so there is no
    // transport-supplied client IP; the bot-check guard treats a
    // missing IP as "no IP" (rate limiting by IP is off there).
    clientIp: null,
    userAgent: null,
  };
}

function wrapAction<
  R extends z.ZodTypeAny,
  S extends z.ZodTypeAny,
>(def: PortalActionDef<R, S>) {
  return defineAction({
    description: def.description,
    request: def.request,
    response: def.response,
    ...(def.privileged
      ? { privileged: [privileged.sendBriefingEmail] }
      : {}),
    handler: (ctx, args) => def.handler(adaptCtx(ctx), args),
  });
}

/** The SDK-tagged actions module, exactly as the pre-adapter
 *  server/src/actions.ts exported it. */
export const Actions = Object.fromEntries(
  Object.entries(PlainActions).map(([name, def]) => [
    name,
    wrapAction(def as PortalActionDef),
  ]),
);
