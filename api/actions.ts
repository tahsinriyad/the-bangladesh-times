// POST /api/actions — the Vercel-side entry point for the portal's
// server actions, and the seam the deployment adapter plugs into.
//
// Inside the Muse runtime the client calls the actions in
// server/src/actions.ts through @hatch/space-sdk, and each action
// receives a runtime context: ctx.db (SQLite), ctx.inference (the
// translation model) and ctx.executePrivileged (Gmail sending). None
// of those exist on Vercel, so the adapter step — spelled out in
// DEPLOY-VERCEL.md, section "The one remaining code step" — rebinds
// exactly those three seams:
//
//   ctx.db                → deploy/db.ts (Turso/libSQL, same schema)
//   ctx.inference         → an OpenAI-compatible API (OPENAI_API_KEY)
//   sendBriefingEmail     → the Gmail API (GMAIL_* variables)
//
// Until that step is wired, this endpoint answers honestly with 501
// and the list of actions it will serve, instead of pretending to
// run them. The cron functions and this dispatcher share the
// { action, args } JSON contract the client already uses.

import type { VercelReq, VercelRes } from "./_lib.js";

const ACTION_NAMES = [
  "refreshFeed",
  "getFeedStatus",
  "getArticleById",
  "getSitemap",
  "getRobotsTxt",
  "listArticles",
  "searchArticles",
  "toggleBookmark",
  "recordView",
  "listRecentlyRead",
  "clearReadHistory",
  "listTopStories",
  "listTrending",
  "getWeather",
  "getPrayerTimes",
  "getMarkets",
  "listPhotos",
  "listArticlesByDate",
  "listLiveUpdates",
  "listFilterOptions",
  "getNewsletterStatus",
  "sendMorningBriefing",
  "subscribeNewsletter",
  "unsubscribeNewsletter",
  "translateArticles",
  "getArticleBody",
  "listBookmarks",
  "submitContactMessage",
] as const;

export default function handler(_req: VercelReq, res: VercelRes) {
  res.status(501).json({
    ok: false,
    error:
      "The Vercel actions adapter is not wired yet — see DEPLOY-VERCEL.md, " +
      "section 'The one remaining code step'. Everything else in the " +
      "deployment (static site, database, cron schedules, sitemap, " +
      "robots.txt, domain) is ready.",
    actions: ACTION_NAMES,
  });
}
