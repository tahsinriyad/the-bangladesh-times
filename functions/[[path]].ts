// Cloudflare Pages Functions adapter (Dec 2026 migration).
//
// The portal's server code was written for Vercel serverless
// functions (api/*.ts, VercelReq/VercelRes handlers) plus a Vercel
// routing middleware that sends non-browser fetchers on "/" and
// "/news/*" to /api/prerender. Vercel's free team CPU quota paused
// the production deployment until 2027-01-07, so the site moves to
// Cloudflare Pages (free) — same domain via an external CNAME, same
// /news/<slug>-<id> URLs, same handlers, no business-logic fork.
//
// This catch-all function is the only Cloudflare-specific server
// code. It:
//   1. Copies Pages env bindings into process.env (the handlers and
//      deploy/db.ts read process.env; nodejs_compat provides it).
//   2. Points the self-references (prerender shell fetch, cron
//      invokeAction) at the origin actually serving this request,
//      so pages.dev verification and the real domain both work
//      without env edits. Canonical URLs still come from SITE_URL.
//   3. Routes each path to the existing handler, translating the
//      fetch Request into the VercelReq shape and collecting the
//      VercelRes output into a fetch Response.
//   4. Reproduces the middleware bot classification for "/" and
//      "/news/*": real browsers get the SPA shell (next()), every
//      other fetcher gets the prerendered page.
//   5. Edge-caches public GET responses that already declare
//      s-maxage (actions reads, sitemaps, robots, prerender) in
//      the Cache API, so repeat hits never reach D1 — the Dec 8
//      rows_read exhaustion fix. Cache keys are normalized and
//      personal arg keys stripped, mirroring api/actions.ts.
//
// Static assets never reach this function: client/public/_routes.json
// limits invocation to the paths below.

import actionsHandler from "../api/actions.js";
import healthHandler from "../api/health.js";
import prerenderHandler from "../api/prerender.js";
import robotsHandler from "../api/robots.js";
import sitemapHandler from "../api/sitemap.js";
import sitemapNewsHandler from "../api/sitemap-news.js";
import sitemapPagesHandler from "../api/sitemap-pages.js";
import sitemapStoriesHandler from "../api/sitemap-stories.js";
import backupCronHandler from "../api/cron/backup.js";
import briefingCronHandler from "../api/cron/morning-briefing.js";
import refreshCronHandler from "../api/cron/refresh-feed.js";
import supportkoriWebhookHandler from "../api/webhooks/supportkori.js";
import type { VercelReq, VercelRes } from "../api/_lib.js";

type Handler = (req: VercelReq, res: VercelRes) => Promise<void> | void;

type PagesContext = {
  request: Request;
  env: Record<string, unknown>;
  next: () => Promise<Response>;
  waitUntil: (promise: Promise<unknown>) => void;
};

const TRUST_PAGES = new Set([
  "about",
  "faq",
  "privacy",
  "contact",
  "terms",
  "disclaimer",
  "cookies",
  "sitemap",
]);

/** True when the User-Agent looks like a real web browser that
 *  runs JavaScript (engine token present). Same classification as
 *  the old Vercel routing middleware. */
function isRealBrowser(userAgent: string): boolean {
  if (!userAgent) return false;
  return (
    /Chrome\/\d/.test(userAgent) ||
    /Firefox\/\d/.test(userAgent) ||
    /Edg\/\d/.test(userAgent) ||
    /OPR\/\d/.test(userAgent) ||
    /SamsungBrowser\/\d/.test(userAgent) ||
    (/Version\/\d/.test(userAgent) && /Safari\/\d/.test(userAgent))
  );
}

function applyEnv(env: Record<string, unknown>, origin: string): void {
  const proc = (globalThis as { process?: { env: Record<string, string> } })
    .process;
  if (!proc) return;
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === "string") proc.env[key] = value;
  }
  // Self-references must hit the deployment serving this request
  // (pages.dev during verification, the real domain after DNS),
  // never the paused Vercel deployment.
  proc.env.SHELL_ORIGIN = origin;
  proc.env.ACTIONS_ENDPOINT = `${origin}/api/actions`;
  // Direct D1 binding: deploy/db.ts prefers it over the proxy, so
  // no D1_PROXY_SECRET is needed on Cloudflare.
  if (env.DB) {
    (globalThis as { __TBT_D1_BINDING?: unknown }).__TBT_D1_BINDING =
      env.DB;
  }
}

async function runHandler(
  handler: Handler,
  request: Request,
  url: URL,
): Promise<Response> {
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  // clientIpFromHeaders reads x-forwarded-for / x-real-ip; on
  // Cloudflare the real peer IP is cf-connecting-ip.
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp && !headers["x-forwarded-for"]) headers["x-forwarded-for"] = cfIp;

  let body: string | undefined;
  if (request.method !== "GET" && request.method !== "HEAD") {
    body = await request.text();
  }

  const req = {
    method: request.method,
    url: url.pathname + url.search,
    headers,
    body,
  } as VercelReq & { body?: string };

  let status = 200;
  const resHeaders = new Headers();
  let resolveDone: (response: Response) => void = () => {};
  const done = new Promise<Response>((resolve) => {
    resolveDone = resolve;
  });
  const finish = (payload: string) => {
    resolveDone(
      new Response(request.method === "HEAD" ? null : payload, {
        status,
        headers: resHeaders,
      }),
    );
  };
  const res: VercelRes = {
    status(code: number) {
      status = code;
      return res;
    },
    setHeader(name: string, value: string) {
      resHeaders.set(name, value);
    },
    send(payload: string) {
      finish(payload);
    },
    json(payload: unknown) {
      if (!resHeaders.has("content-type")) {
        resHeaders.set("content-type", "application/json; charset=utf-8");
      }
      finish(JSON.stringify(payload));
    },
  };

  try {
    await handler(req, res);
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : "Internal error",
      }),
      {
        status: 500,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store",
        },
      },
    );
  }
  return done;
}

const PERSONAL_ARG_KEYS = ["clientId", "token", "email", "endpoint"];

/** Normalized cache key: personal identifiers can never fragment or
 *  poison the shared cache, and argument order cannot either. */
function cacheKeyFor(url: URL, userAgent: string): Request {
  const key = new URL(url.toString());
  if (key.pathname === "/actions" || key.pathname === "/api/actions") {
    key.pathname = "/actions";
    const rawArgs = key.searchParams.get("args");
    if (rawArgs) {
      try {
        const args = JSON.parse(rawArgs) as Record<string, unknown>;
        for (const personal of PERSONAL_ARG_KEYS) delete args[personal];
        const sorted: Record<string, unknown> = {};
        for (const name of Object.keys(args).sort()) sorted[name] = args[name];
        key.searchParams.set("args", JSON.stringify(sorted));
      } catch {
        // Unparseable args get a 400 from the handler; key as-is.
      }
    }
  }
  // Prerendered pages Vary on User-Agent; bucket by fetcher class
  // so a crawler page is never served to a human reader.
  if (
    key.pathname === "/" ||
    key.pathname.startsWith("/news/") ||
    key.pathname === "/api/prerender"
  ) {
    key.searchParams.set(
      "__ua",
      userAgent.includes("TBT-Prerender")
        ? "self"
        : isRealBrowser(userAgent)
          ? "browser"
          : "fetcher",
    );
  }
  return new Request(key.toString(), { method: "GET" });
}

function isEdgeCacheable(response: Response): boolean {
  if (response.status !== 200) return false;
  const cacheControl = response.headers.get("cache-control") ?? "";
  return (
    cacheControl.includes("public") && /s-maxage=\d+/.test(cacheControl)
  );
}

/** Static-asset serving with the vercel.json header rules and the
 *  SPA fallback (story/admin/trust paths serve the shell). In
 *  Pages Functions mode context.next() does this; in advanced
 *  _worker.js mode the ASSETS binding does. */
async function serveStatic(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const assets = env.ASSETS as
    | { fetch: (req: Request) => Promise<Response> }
    | undefined;
  let response = assets
    ? await assets.fetch(request)
    : await context.next();
  const url = new URL(request.url);
  const lastSegment = url.pathname.split("/").pop() ?? "";
  if (response.status === 404 && !lastSegment.includes(".")) {
    const shellUrl = new URL("/index.html", url.origin);
    response = assets
      ? await assets.fetch(new Request(shellUrl, request))
      : await context.next();
  }
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("x-frame-options", "SAMEORIGIN");
  if (url.pathname.startsWith("/assets/")) {
    headers.set("cache-control", "public, max-age=31536000, immutable");
  } else if (url.pathname === "/" || url.pathname === "/index.html") {
    headers.set("cache-control", "no-store");
  } else if (url.pathname === "/sw.js") {
    headers.set("cache-control", "no-cache");
  }
  return new Response(response.body, {
    status: response.status,
    headers,
  });
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const next = () => serveStatic(context);
  const url = new URL(request.url);
  const path = url.pathname;
  applyEnv(env, url.origin);

  const userAgent = request.headers.get("user-agent") ?? "";

  // Middleware behaviour: "/" and "/news/*" — real browsers get the
  // SPA, other fetchers get the prerendered page. The prerender
  // shell self-fetch (TBT-Prerender) always passes through.
  if (path === "/" || path.startsWith("/news/")) {
    if (userAgent.includes("TBT-Prerender") || isRealBrowser(userAgent)) {
      return next();
    }
    const target = new URL(url.toString());
    target.pathname = "/api/prerender";
    if (path !== "/") target.searchParams.set("path", path);
    return cached(context, prerenderHandler, request, target);
  }

  // Trust pages are prerendered for every visitor (vercel.json
  // rewrites did the same).
  const trustPage = path.slice(1);
  if (TRUST_PAGES.has(trustPage)) {
    const target = new URL(url.toString());
    target.pathname = "/api/prerender";
    target.searchParams.set("page", trustPage);
    return cached(context, prerenderHandler, request, target);
  }

  switch (path) {
    case "/actions":
    case "/api/actions":
      return cached(context, actionsHandler, request, url);
    case "/api/health":
      return runHandler(healthHandler, request, url);
    case "/api/prerender":
      return cached(context, prerenderHandler, request, url);
    case "/robots.txt":
    case "/api/robots":
      return cached(context, robotsHandler, request, url);
    case "/sitemap.xml":
    case "/api/sitemap":
      return cached(context, sitemapHandler, request, url);
    case "/feed.xml":
    case "/rss.xml": {
      const target = new URL(url.toString());
      target.pathname = "/api/sitemap";
      target.searchParams.set("feed", "1");
      return cached(context, sitemapHandler, request, target);
    }
    case "/sitemap-news.xml":
    case "/api/sitemap-news":
      return cached(context, sitemapNewsHandler, request, url);
    case "/sitemap-pages.xml":
    case "/api/sitemap-pages":
      return cached(context, sitemapPagesHandler, request, url);
    case "/sitemap-stories.xml":
    case "/api/sitemap-stories":
      return cached(context, sitemapStoriesHandler, request, url);
    case "/api/cron/refresh-feed":
      return runHandler(refreshCronHandler, request, url);
    case "/api/cron/morning-briefing":
      return runHandler(briefingCronHandler, request, url);
    case "/api/cron/backup":
      return runHandler(backupCronHandler, request, url);
    case "/api/webhooks/supportkori":
      return runHandler(supportkoriWebhookHandler, request, url);
    default:
      return next();
  }
}

/** Serve public GETs from the edge cache when the handler declared
 *  them shared-cacheable; everything else runs the handler. This is
 *  what keeps repeat visitor/crawler hits off D1 entirely. */
async function cached(
  context: PagesContext,
  handler: Handler,
  request: Request,
  url: URL,
): Promise<Response> {
  if (request.method !== "GET") {
    return runHandler(handler, request, url);
  }
  const cache = (globalThis as { caches?: { default: Cache } }).caches
    ?.default;
  const key = cacheKeyFor(url, request.headers.get("user-agent") ?? "");
  if (cache) {
    const hit = await cache.match(key);
    if (hit) return hit;
  }
  const response = await runHandler(handler, request, url);
  if (cache && isEdgeCacheable(response)) {
    context.waitUntil(cache.put(key, response.clone()));
  }
  return response;
}

/** Advanced-mode entry (_worker.js direct upload): same handler,
 *  static assets come from the ASSETS binding. */
export default {
  async fetch(
    request: Request,
    env: Record<string, unknown>,
    ctx: { waitUntil: (promise: Promise<unknown>) => void },
  ): Promise<Response> {
    return onRequest({
      request,
      env,
      next: async () =>
        new Response("not found", { status: 404 }),
      waitUntil: ctx.waitUntil.bind(ctx),
    });
  },
};
