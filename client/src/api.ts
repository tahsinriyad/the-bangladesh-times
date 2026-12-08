// Typed RPC client. Types come straight from `server/src/actions.ts` — no
// codegen. The `api` proxy POSTs `{action, args}` to `/actions` (absolute:
// a relative `./actions` resolved against /news/<slug> or any other
// non-root path, so every data call from a story or trust page got the
// SPA shell back as HTML instead of JSON and the page showed empty).
// returns the typed response, the same contract the Muse runtime's
// action client used — only the transport is plain fetch now, so the
// client bundle has no @hatch/space-sdk dependency and runs unchanged
// on Vercel (where /actions is rewritten to /api/actions) and in the
// Muse runtime (which serves the same endpoint).
//
// `import type { Actions }` is type-only by design: the client bundle never
// pulls in any server runtime (bun:sqlite, file APIs, etc.). With
// `verbatimModuleSyntax: true`, dropping `type` is a compile error.

import type { Actions } from "../../server/src/actions";
import type { z } from "zod";

type ActionMap = typeof Actions;

/** One method per action: (args) => Promise<response>. */
export type Api = {
  [K in keyof ActionMap]: (
    args: z.infer<ActionMap[K]["request"]>,
  ) => Promise<z.infer<ActionMap[K]["response"]>>;
};

/** Request args type for one action, e.g. ApiRequest<typeof api, "searchArticles">. */
export type ApiRequest<A, K extends keyof A> = A[K] extends (
  args: infer P,
) => Promise<unknown>
  ? P
  : never;

/** Response type for one action, e.g. ApiResponse<typeof api, "listArticles">. */
export type ApiResponse<A, K extends keyof A> = A[K] extends (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  args: any,
) => Promise<infer R>
  ? R
  : never;

// Public read actions served as edge-cached GETs (keep in sync with
// PUBLIC_READ_CACHE in api/actions.ts). Visitor polls for these hit
// the CDN (s-maxage + stale-while-revalidate), not the database —
// the fix for the Dec 7 D1 rows-read quota exhaustion at scale.
// Personalized args (clientId) are NOT sent on GETs: bookmark flags
// come back false and are overlaid from the reader's own saved set
// (fetched once per session via listBookmarks, POST, uncached).
const EDGE_CACHED_READS = new Set([
  "listArticles",
  "listLiveUpdates",
  "listTopStories",
  "listTrending",
  "listPhotos",
  "listBreaking",
  "listArticlesByDate",
  "listFilterOptions",
  "getFeedStatus",
  "getNewsletterStatus",
  "listRecentSupporters",
  "listActiveAds",
  "getWeather",
  "getPrayerTimes",
  "getMarkets",
  "getArticleById",
  "getSitemap",
  "getRobotsTxt",
  "getSiteSettings",
]);

let bookmarkIdsCache: { at: number; ids: Promise<Set<number>> } | null = null;

function savedBookmarkIds(clientId: string): Promise<Set<number>> {
  const now = Date.now();
  if (bookmarkIdsCache && now - bookmarkIdsCache.at < 5 * 60 * 1000) {
    return bookmarkIdsCache.ids;
  }
  const ids = (async () => {
    try {
      const res = await fetch("/actions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "listBookmarks",
          args: { clientId },
        }),
      });
      const body: unknown = await res.json().catch(() => null);
      const articles =
        body && typeof body === "object"
          ? (body as { articles?: unknown }).articles
          : null;
      if (!Array.isArray(articles)) return new Set<number>();
      return new Set(
        articles
          .map((a) =>
            a && typeof a === "object"
              ? (a as { id?: unknown }).id
              : undefined,
          )
          .filter((id): id is number => typeof id === "number"),
      );
    } catch {
      return new Set<number>();
    }
  })();
  bookmarkIdsCache = { at: now, ids };
  return ids;
}

/** Overlay this reader's bookmark flags onto a shared-cache payload. */
async function overlayBookmarks(
  body: unknown,
  clientId: string,
): Promise<unknown> {
  if (!body || typeof body !== "object") return body;
  const record = body as Record<string, unknown>;
  const hasArticles = Array.isArray(record.articles);
  const hasArticle =
    record.article !== null && typeof record.article === "object";
  if (!hasArticles && !hasArticle) return body;
  const ids = await savedBookmarkIds(clientId);
  if (ids.size === 0) return body;
  const mark = (a: unknown): unknown =>
    a && typeof a === "object" && ids.has((a as { id?: number }).id ?? -1)
      ? { ...(a as Record<string, unknown>), bookmarked: true }
      : a;
  return {
    ...record,
    ...(hasArticles
      ? { articles: (record.articles as unknown[]).map(mark) }
      : {}),
    ...(hasArticle ? { article: mark(record.article) } : {}),
  };
}

async function callAction(action: string, args: unknown): Promise<unknown> {
  const argsRecord =
    args && typeof args === "object"
      ? (args as Record<string, unknown>)
      : {};
  const clientId =
    typeof argsRecord.clientId === "string" ? argsRecord.clientId : null;
  if (action === "toggleBookmark") bookmarkIdsCache = null;
  const useGet = EDGE_CACHED_READS.has(action);
  let res: Response;
  if (useGet) {
    const publicArgs = { ...argsRecord };
    delete publicArgs.clientId;
    const qs = new URLSearchParams({
      action,
      args: JSON.stringify(publicArgs),
    });
    res = await fetch(`/actions?${qs.toString()}`, { method: "GET" });
  } else {
    res = await fetch("/actions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, args }),
    });
  }
  const body: unknown = await res.json().catch(() => null);
  // The server's error envelope is { ok: false, error: string }.
  // (A few actions legitimately return { ok: true, ... } — only the
  // ok:false shape is an error, never a success payload.)
  // The HTTP status rides on the thrown error: the admin panel tells
  // a 401 (dead session — log in again) apart from a 500 (the server
  // failed), instead of showing the same bare message for both.
  if (
    body &&
    typeof body === "object" &&
    (body as { ok?: unknown }).ok === false &&
    typeof (body as { error?: unknown }).error === "string"
  ) {
    const err = new Error((body as { error: string }).error) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  if (!res.ok) {
    const err = new Error(
      `Request failed with HTTP ${res.status}`,
    ) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  if (useGet && clientId) return overlayBookmarks(body, clientId);
  return body;
}

export const api: Api = new Proxy({} as Api, {
  get(_target, prop) {
    if (typeof prop !== "string") return undefined;
    return (args: unknown) => callAction(prop, args ?? {});
  },
});
