// Vercel Routing Middleware — server-side rendering for fetchers.
//
// WHY THIS EXISTS: the portal is a JavaScript SPA. A crawler or AI
// assistant that fetches the front page without running JavaScript
// used to get only the static shell — no headlines at all (verified
// live: 14,633 bytes, zero headlines, for every user-agent, bot or
// not). The vercel.json bot-UA rewrite could not fix it: Vercel
// rewrites run AFTER the filesystem check, and the static
// client/dist/index.html always wins for "/". Routing Middleware
// runs BEFORE the cache and the filesystem, so it is the only
// platform-level place this decision can be made.
//
// WHAT IT DOES: for a request to "/" or "/news/<slug>-<id>", if the
// caller is NOT a real browser, the request is rewritten (server
// side, URL unchanged) to /api/prerender, which returns the same
// shell with the live headlines rendered as plain HTML. Real
// browsers pass through untouched and get the SPA exactly as
// before. The prerendered page still contains the SPA shell and
// scripts, and the client removes the #prerendered block on mount,
// so even a caller misclassified as a fetcher still gets a working
// app — the classification can only ever add static text, never
// take the app away.
//
// "Real browser" = a User-Agent with a real browser engine token
// (Chrome/, Firefox/, Safari/ with Version/, Edg/, OPR/,
// SamsungBrowser/). Crawlers that send a full browser UA (e.g.
// Applebot, which renders JavaScript itself) are treated as
// browsers — harmless, because they run the SPA. Everything else
// (curl, python-requests, GPTBot, ClaudeBot, PerplexityBot, ...)
// gets the prerendered page. The prerender function's own
// self-fetch (TBT-Prerender/1.0) always passes through, or the
// shell load would loop.
//
// The matcher is deliberately narrow ("/" and "/news/*" only):
// the admin path, /api/*, assets, sitemaps, robots.txt and llms.txt
// never touch this code.

import { next, rewrite } from "@vercel/functions";

export const config = {
  matcher: ["/", "/news/:path*"],
  // Speed (Batch B2-5): the Node.js runtime meant every homepage hit
  // paid a serverless-function cold start (TTFB measured 0.5–2.9s)
  // before the static file was even served. This code uses only Web
  // APIs (Request, URL, regex) plus next()/rewrite(), so it runs on
  // the Edge runtime instead — same classification, same pass-through
  // for real browsers, no extra server round-trip, near-zero latency.
  runtime: "edge",
};

/** True when the User-Agent looks like a real web browser that
 *  runs JavaScript (engine token present). */
function isRealBrowser(userAgent: string): boolean {
  if (!userAgent) return false;
  // Safari's token is "Version/x Safari/y"; bare "Safari/537.36"
  // (WebKit shells, some bots) does not count.
  return (
    /Chrome\/\d/.test(userAgent) ||
    /Firefox\/\d/.test(userAgent) ||
    /Edg\/\d/.test(userAgent) ||
    /OPR\/\d/.test(userAgent) ||
    /SamsungBrowser\/\d/.test(userAgent) ||
    (/Version\/\d/.test(userAgent) && /Safari\/\d/.test(userAgent))
  );
}

export default function middleware(request: Request) {
  const userAgent = request.headers.get("user-agent") ?? "";
  // The prerender function's own shell fetch — never rewrite it.
  if (userAgent.includes("TBT-Prerender")) return next();
  if (isRealBrowser(userAgent)) return next();

  const url = new URL(request.url);
  const target = new URL("/api/prerender", request.url);
  // Keep the caller's query (?page=, ?section=, ?story=, ?lang=, ...)
  // and pass the original path through so /news/<slug>-<id> can
  // resolve to its story (the rewrite itself would lose it).
  url.searchParams.forEach((value, key) => {
    target.searchParams.set(key, value);
  });
  if (url.pathname !== "/") {
    target.searchParams.set("path", url.pathname);
  }
  return rewrite(target);
}
