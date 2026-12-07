// Read-budget regression guards (2026-12-08 phase 2).
//
// The Dec 7 outage was D1's daily rows-read quota (5M) exhausted by
// query shape: count(*) full scans on every poll, sitemap handlers
// selecting every article, and uncached POST polls per visitor.
// These tests pin the fixes so the burn cannot silently return:
//  1. cachedRead actually caches + single-flights (unit).
//  2. Sitemap index/pages never fetch article data (source guard).
//  3. Sitemap news mode is windowed + limited; no select() of all
//     article columns anywhere in the sitemap lib (source guard).
//  4. getFeedStatus / list counts / filter aggregates go through
//     cachedRead (source guard).
//  5. Edge-cached GET allowlist contains no admin/write/personal
//     action, and GET without an allowlisted action is 405 (F8).
//  6. Migration 0029 carries the lang/section/source indexes.
//  7. Prerender answers HEAD and 404s unknown section/page (F11/F13);
//     robots AI groups repeat disallows (F15).
//
// Run: bun test scripts/read-budget.test.ts

import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  cachedRead,
  clearReadCache,
  readCacheStats,
} from "../server/src/read-cache.ts";

const root = join(import.meta.dir, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("cachedRead", () => {
  test("serves repeats from cache within TTL, reloads after", async () => {
    clearReadCache();
    let loads = 0;
    const load = async () => ++loads;
    expect(await cachedRead("k", 30, load)).toBe(1);
    expect(await cachedRead("k", 30, load)).toBe(1);
    expect(loads).toBe(1);
    await new Promise((r) => setTimeout(r, 45));
    expect(await cachedRead("k", 30, load)).toBe(2);
    expect(readCacheStats().hits).toBeGreaterThanOrEqual(1);
  });

  test("single-flights concurrent loads", async () => {
    clearReadCache();
    let loads = 0;
    const load = async () => {
      loads += 1;
      await new Promise((r) => setTimeout(r, 20));
      return loads;
    };
    const results = await Promise.all([
      cachedRead("s", 1000, load),
      cachedRead("s", 1000, load),
      cachedRead("s", 1000, load),
    ]);
    expect(results).toEqual([1, 1, 1]);
    expect(loads).toBe(1);
  });

  test("errors are not cached", async () => {
    clearReadCache();
    let attempts = 0;
    const load = async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("db down");
      return "ok";
    };
    await expect(cachedRead("e", 1000, load)).rejects.toThrow("db down");
    expect(await cachedRead("e", 1000, load)).toBe("ok");
  });
});

describe("sitemap read budget", () => {
  test("index and pages handlers fetch lastmod only, never articles", () => {
    for (const f of ["api/sitemap.ts", "api/sitemap-pages.ts"]) {
      const src = read(f);
      expect(src).toContain("fetchSitemapLastmod");
      expect(src).not.toContain("fetchSitemapData");
    }
  });

  test("news sitemap is windowed + limited, column-limited selects", () => {
    const lib = read("api/_sitemap-lib.ts");
    expect(lib).toContain('mode === "news"');
    expect(lib).toContain(".limit(NEWS_LIMIT)");
    expect(lib).toContain("gte(schema.articles.publishedAt, cutoff)");
    // No bare select() over articles/originals (all columns).
    expect(lib).not.toMatch(/\.select\(\)\s*\n?\s*\.from\(schema\.articles\)/);
    expect(lib).not.toMatch(
      /\.select\(\)\s*\n?\s*\.from\(schema\.originalArticles\)/,
    );
    expect(read("api/sitemap-news.ts")).toContain(
      'fetchSitemapData(true, "news")',
    );
    expect(read("api/sitemap-stories.ts")).toContain(
      'fetchSitemapData(true, "stories")',
    );
  });
});

describe("action read budget", () => {
  test("counts and aggregates are cached, not scanned per poll", () => {
    const src = read("server/src/actions.ts");
    for (const key of [
      '"article-count"',
      '"feed-status"',
      '"public-overrides"',
      "`list-count:",
      "`filter-options:",
      '"newsletter-status"',
      "`published-originals:",
    ]) {
      expect(src).toContain(key);
    }
  });

  test("edge-cache allowlist has no admin/write/personal actions", () => {
    const src = read("api/actions.ts");
    const block = src.slice(
      src.indexOf("PUBLIC_READ_CACHE"),
      src.indexOf("PERSONAL_ARG_KEYS"),
    );
    for (const banned of [
      "admin",
      "subscribe",
      "unsubscribe",
      "postComment",
      "toggleBookmark",
      "listBookmarks",
      "listRecentlyRead",
      "getStoryEngagement",
      "refreshFeed",
      "sendMorningBriefing",
    ]) {
      expect(block).not.toContain(banned);
    }
    // F8: bare GET no longer lists actions.
    expect(src).not.toContain("actions: ACTION_NAMES");
    expect(src).toContain("s-maxage=");
    expect(src).toContain("stale-while-revalidate=300");
    expect(src).toContain("stale-if-error=86400");
  });

  test("client uses GET for edge-cached reads, strips clientId", () => {
    const src = read("client/src/api.ts");
    expect(src).toContain("EDGE_CACHED_READS");
    expect(src).toContain("delete publicArgs.clientId");
    expect(src).toContain("overlayBookmarks");
  });
});

describe("indexes + bug fixes stay fixed", () => {
  test("migration 0029 indexes exist and are retry-safe", () => {
    const sql = read("drizzle/0029_read_budget_indexes.sql");
    expect(sql).toContain("article_translations_lang_article_idx");
    expect(sql).toContain("(`lang`, `article_id`)");
    expect(sql).toContain("original_articles_status_published_idx");
    expect(sql).toContain("IF NOT EXISTS");
  });

  test("prerender HEAD + unknown params, robots AI disallows", () => {
    const pre = read("api/prerender.ts");
    expect(pre).toContain('req.method !== "GET" && req.method !== "HEAD"');
    expect(pre).toContain("KNOWN_SECTIONS");
    expect(pre).toContain("function fullTitle");
    const robots = read("api/robots.ts");
    expect(robots).toContain("...disallows");
    expect(robots).toContain('Disallow: /actions');
  });

  test("seed defers on write-blocked DB via try/catch, not unhandledRejection", () => {
    const seed = read("deploy/seed-originals.mjs");
    expect(seed).toContain("deferOnQuota");
    expect(seed).toContain("} catch (err) {");
    expect(seed).not.toContain('process.on("unhandledRejection"');
  });

  test("serverless function count stays within Hobby 12 limit", () => {
    const count = (dir: string): number =>
      readdirSync(join(root, dir), { withFileTypes: true }).reduce(
        (n, e) =>
          n +
          (e.isDirectory()
            ? count(join(dir, e.name))
            : e.name.endsWith(".ts") && !e.name.startsWith("_")
              ? 1
              : 0),
        0,
      );
    expect(count("api")).toBeLessThanOrEqual(12);
  });

  test("feed.xml route + autodiscovery + sameAs", () => {
    expect(read("vercel.json")).toContain('"/feed.xml"');
    const index = read("client/index.html");
    expect(index).toContain("application/rss+xml");
    expect(index).toContain(
      "https://www.facebook.com/thebangladeshtimesglobal",
    );
    // FAQPage schema lives only on /faq (prerender), not the shell.
    expect(index).not.toContain('"FAQPage"');
    expect(read("client/public/llms.txt")).toContain(
      "Facebook: https://www.facebook.com/thebangladeshtimesglobal",
    );
  });
});
