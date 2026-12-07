// Bulletproof-backup tests: automatic D1 -> Turso fallback,
// circuit breaker, graceful 503 (never 404) on total DB outage,
// sitemap originals, daily backup/sync, restore round-trip.
//
// Run: bun test scripts/db-fallback.test.ts
//
// The "primary" is a mock tbt-db-proxy fetch backed by a real
// local SQLite file; the "backup" is a second local SQLite file
// reached through the real libSQL path (DATABASE_URL=file:...).
// No network, no live quota is touched.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createClient } from "@libsql/client";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const dir = mkdtempSync(join(tmpdir(), "tbt-fallback-test-"));
const primaryPath = join(dir, "primary.db");
const backupPath = join(dir, "backup.db");
const primaryClient = createClient({ url: `file:${primaryPath}` });
const backupClient = createClient({ url: `file:${backupPath}` });

let primaryMode: "ok" | "quota" = "ok";
let primaryCalls = 0;
const realFetch = globalThis.fetch;

async function applyMigrations(client: ReturnType<typeof createClient>) {
  const drizzleDir = join(import.meta.dir, "..", "drizzle");
  for (const file of readdirSync(drizzleDir)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    const sql = readFileSync(join(drizzleDir, file), "utf8");
    for (const stmt of sql.split("--> statement-breakpoint")) {
      if (stmt.trim()) await client.execute(stmt);
    }
  }
}

async function seed(client: ReturnType<typeof createClient>, marker: string) {
  const now = Date.now();
  await client.execute({
    sql: `INSERT OR REPLACE INTO articles
      (id, url, title, description, source, section, language, author,
       image_url, topic, views, published_at, fetched_at, updated_at)
      VALUES (1, ?, ?, 'Summary', 'Wire', 'world', 'en', NULL, NULL, NULL, 0, ?, ?, ?)`,
    args: [`https://example.com/${marker}`, `Story from ${marker}`, now, now, now],
  });
  await client.execute({
    sql: `INSERT OR REPLACE INTO article_bodies
      (article_id, lang, paragraphs, status, fetched_at)
      VALUES (1, 'en', '["Body paragraph."]', 'ok', ?)`,
    args: [now],
  });
  await client.execute({
    sql: `INSERT OR REPLACE INTO original_articles
      (id, slug, title, summary, body, section, language, author_name,
       status, published_at, created_at, updated_at)
      VALUES (7, 'own-news', 'Own Original Headline', 'Own summary',
       'Own body.', 'bangladesh', 'en', 'Tahsinullah Riyad',
       'published', ?, ?, ?)`,
    args: [now, now, now],
  });
}

function fakeRes() {
  const res = {
    statusCode: 0,
    headers: {} as Record<string, string>,
    body: "",
    jsonBody: null as unknown,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    setHeader(name: string, value: string) {
      res.headers[name.toLowerCase()] = value;
    },
    send(body: string) {
      res.body = body;
    },
    json(body: unknown) {
      res.jsonBody = body;
      res.body = JSON.stringify(body);
    },
  };
  return res;
}

let db: typeof import("../deploy/db.js");
let prerender: typeof import("../api/prerender.js").default;
let sitemapNews: typeof import("../api/sitemap-news.js").default;
let health: typeof import("../api/health.js").default;
let runBackup: typeof import("../deploy/backup.js").runBackup;
let clearReadCache: typeof import("../server/src/read-cache.js").clearReadCache;

beforeAll(async () => {
  await applyMigrations(primaryClient);
  await applyMigrations(backupClient);
  await seed(primaryClient, "primary");
  await seed(backupClient, "backup");

  process.env.D1_PROXY_URL = "https://tbt-db-proxy.test";
  process.env.D1_PROXY_SECRET = "test-secret";
  process.env.TURSO_DATABASE_URL = `file:${backupPath}`;
  delete process.env.TURSO_AUTH_TOKEN;
  delete process.env.DB_SIMULATE_PRIMARY_FAILURE;
  for (const k of ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"]) {
    delete process.env[k];
  }
  process.env.DB_FALLBACK_COOLDOWN_MS = "60000";

  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/index.html")) {
      return new Response(
        '<!doctype html><html><head><title>The Bangladesh Times - News</title></head><body><div data-generated-space-root=""></div></body></html>',
        { status: 200 },
      );
    }
    if (!url.startsWith("https://tbt-db-proxy.test")) {
      throw new Error(`Unexpected fetch in test: ${url}`);
    }
    primaryCalls += 1;
    if (primaryMode === "quota") {
      return Response.json(
        { error: "D1 daily rows-read quota exceeded" },
        { status: 500 },
      );
    }
    const body = JSON.parse(String(init?.body)) as {
      batch?: boolean;
      queries: { sql: string; params: unknown[] }[];
    };
    try {
      const results = [];
      for (const q of body.queries) {
        const r = await primaryClient.execute({
          sql: q.sql,
          args: q.params as never[],
        });
        results.push({ rows: r.rows.map((row) => Array.from(row as never)) });
      }
      return Response.json({ results });
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : String(err) },
        { status: 500 },
      );
    }
  }) as typeof fetch;

  db = await import("../deploy/db.js");
  prerender = (await import("../api/prerender.js")).default;
  sitemapNews = (await import("../api/sitemap-news.js")).default;
  health = (await import("../api/health.js")).default;
  runBackup = (await import("../deploy/backup.js")).runBackup;
  clearReadCache = (await import("../server/src/read-cache.js")).clearReadCache;
});

afterAll(() => {
  globalThis.fetch = realFetch;
});

function reset(mode: "ok" | "quota") {
  primaryMode = mode;
  primaryCalls = 0;
  delete process.env.DB_SIMULATE_PRIMARY_FAILURE;
  db.__resetDbForTests();
}

describe("automatic primary -> backup fallback", () => {
  test("primary healthy: serves primary, breaker closed", async () => {
    reset("ok");
    const rows = await db.rawOn("primary", "SELECT title FROM articles WHERE id=1");
    expect(rows[0][0]).toBe("Story from primary");
    const res = fakeRes();
    await prerender(
      { method: "GET", url: "/api/prerender?story=1", headers: {} },
      res as never,
    );
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("Story from primary");
    expect(res.headers["cache-control"]).toContain("stale-if-error=86400");
    expect(db.dbStatus().serving).toBe("primary");
  });

  test("primary quota failure: story serves from backup, breaker opens, primary not hammered", async () => {
    reset("quota");
    const res = fakeRes();
    await prerender(
      { method: "GET", url: "/api/prerender?story=1", headers: {} },
      res as never,
    );
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("Story from backup");
    const status = db.dbStatus();
    expect(status.serving).toBe("backup");
    expect(status.breakerOpen).toBe(true);
    expect(status.primary.lastError).toContain("quota");
    const callsAfterFirst = primaryCalls;
    const res2 = fakeRes();
    await prerender(
      { method: "GET", url: "/api/prerender?story=1", headers: {} },
      res2 as never,
    );
    expect(res2.statusCode).toBe(200);
    expect(primaryCalls).toBe(callsAfterFirst); // breaker: no new primary calls
  });

  test("DB_SIMULATE_PRIMARY_FAILURE=1 forces fallback (preview proof hook)", async () => {
    reset("ok");
    process.env.DB_SIMULATE_PRIMARY_FAILURE = "1";
    const res = fakeRes();
    await prerender(
      { method: "GET", url: "/api/prerender?story=1", headers: {} },
      res as never,
    );
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain("Story from backup");
    delete process.env.DB_SIMULATE_PRIMARY_FAILURE;
  });

  test("after cooldown the primary is probed and takes over again", async () => {
    process.env.DB_FALLBACK_COOLDOWN_MS = "30";
    reset("quota");
    await db.pingDb().catch(() => {}); // SELECT 1 also falls back
    expect(db.dbStatus().serving).toBe("backup");
    primaryMode = "ok";
    await new Promise((r) => setTimeout(r, 60));
    const res = fakeRes();
    await prerender(
      { method: "GET", url: "/api/prerender?story=1", headers: {} },
      res as never,
    );
    expect(res.body).toContain("Story from primary");
    expect(db.dbStatus().serving).toBe("primary");
    process.env.DB_FALLBACK_COOLDOWN_MS = "60000";
  });

  test("constraint error does NOT fall back to backup", async () => {
    reset("ok");
    const before = await backupClient.execute(
      "SELECT count(*) AS c FROM articles WHERE url='https://example.com/primary'",
    );
    const schema = await import("../server/src/schema.js");
    await expect(
      (async () => {
        await db.getDb().insert(schema.articles).values({
        url: "https://example.com/primary", // duplicate unique url
        title: "dup",
        source: "Wire",
        section: "world",
          publishedAt: new Date(),
        });
      })(),
    ).rejects.toThrow(/failed query/i); // Drizzle wraps; cause is the constraint
    const after = await backupClient.execute(
      "SELECT count(*) AS c FROM articles WHERE url='https://example.com/primary'",
    );
    expect(after.rows[0].c).toBe(before.rows[0].c);
    expect(db.dbStatus().breakerOpen).toBe(false);
  });
});

describe("total outage: graceful, never 404/empty", () => {
  test("both databases down: story 503 (not 404), sitemap-news 503, health unreachable", async () => {
    reset("quota");
    process.env.TURSO_DATABASE_URL = `file:${join(dir, "missing-dir", "x.db")}`;
    db.__resetDbForTests();
    try {
      const res = fakeRes();
      await prerender(
        { method: "GET", url: "/api/prerender?story=1", headers: {} },
        res as never,
      );
      expect(res.statusCode).toBe(503);
      expect(res.body).toContain("temporarily unavailable");
      expect(res.headers["cache-control"]).toBe("no-store");
      expect(res.headers["retry-after"]).toBe("300");

      const sm = fakeRes();
      await sitemapNews({ method: "GET", url: "/sitemap-news.xml", headers: {} }, sm as never);
      expect(sm.statusCode).toBe(503);

      const h = fakeRes();
      await health({ method: "GET", url: "/api/health?deep=1", headers: {} }, h as never);
      const body = h.jsonBody as { ok: boolean; database: string };
      expect(body.ok).toBe(false);
      expect(body.database).toBe("unreachable");
    } finally {
      process.env.TURSO_DATABASE_URL = `file:${backupPath}`;
      db.__resetDbForTests();
    }
  });

  test("unknown story with healthy DB still 404s", async () => {
    reset("ok");
    const res = fakeRes();
    await prerender(
      { method: "GET", url: "/api/prerender?story=999999", headers: {} },
      res as never,
    );
    expect(res.statusCode).toBe(404);
  });

  test("health reports degraded + backup serving during primary outage", async () => {
    reset("quota");
    const h = fakeRes();
    await health({ method: "GET", url: "/api/health?deep=1", headers: {} }, h as never);
    const body = h.jsonBody as {
      ok: boolean;
      degraded: boolean;
      serving: string;
      primary: { probe: { ok: boolean; error: string } };
      backup: { probe: { ok: boolean } };
    };
    expect(body.ok).toBe(true);
    expect(body.degraded).toBe(true);
    expect(body.serving).toBe("backup");
    expect(body.primary.probe.ok).toBe(false);
    expect(body.primary.probe.error).toContain("quota");
    expect(body.backup.probe.ok).toBe(true);
    expect(JSON.stringify(body)).not.toContain("test-secret");
  });
});

describe("sitemap-news includes own originals", () => {
  test("original inside 48h appears with TBT as publication", async () => {
    reset("ok");
    const sm = fakeRes();
    await sitemapNews({ method: "GET", url: "/sitemap-news.xml", headers: {} }, sm as never);
    expect(sm.statusCode).toBe(200);
    expect(sm.body).toContain("Own Original Headline");
    expect(sm.body).toContain("Story from primary");
    expect(sm.body).toContain("<news:name>The Bangladesh Times</news:name>");
    expect(sm.headers["cache-control"]).toContain("stale-if-error=86400");
  });
});

describe("sitemap-news never empty while articles exist (frozen news)", () => {
  test("48h window empty: latest stories served regardless of age, shorter cache", async () => {
    reset("ok");
    const frozen = Date.now() - 10 * 24 * 60 * 60 * 1000;
    await primaryClient.execute({
      sql: "UPDATE articles SET published_at = ? WHERE id = 1",
      args: [frozen],
    });
    await primaryClient.execute({
      sql: "UPDATE original_articles SET published_at = ?, created_at = ? WHERE id = 7",
      args: [frozen, frozen],
    });
    try {
      clearReadCache();
      const sm = fakeRes();
      await sitemapNews({ method: "GET", url: "/sitemap-news.xml", headers: {} }, sm as never);
      expect(sm.statusCode).toBe(200);
      expect(sm.body).toContain("Story from primary");
      expect(sm.body).toContain("Own Original Headline");
      expect((sm.body.match(/<url>/g) ?? []).length).toBe(2);
      // Honest dates: the frozen publication date, not "now".
      expect(sm.body).toContain(new Date(frozen).toISOString());
      // Fallback TTL is shorter than the normal 900s.
      expect(sm.headers["cache-control"]).toContain("max-age=300");
      expect(sm.headers["cache-control"]).not.toContain("max-age=900");
    } finally {
      await seed(primaryClient, "primary");
      clearReadCache();
    }
  });

  test("truly empty (no articles at all): empty file is not long-cached", async () => {
    reset("ok");
    await primaryClient.execute("DELETE FROM article_bodies");
    await primaryClient.execute("DELETE FROM articles");
    await primaryClient.execute("DELETE FROM original_articles");
    try {
      clearReadCache();
      const sm = fakeRes();
      await sitemapNews({ method: "GET", url: "/sitemap-news.xml", headers: {} }, sm as never);
      expect(sm.statusCode).toBe(200);
      expect((sm.body.match(/<url>/g) ?? []).length).toBe(0);
      expect(sm.headers["cache-control"]).toContain("max-age=60");
      expect(sm.headers["cache-control"]).not.toContain("max-age=900");
    } finally {
      await seed(primaryClient, "primary");
      clearReadCache();
    }
  });
});

describe("daily backup + sync + restore", () => {
  test("runBackup syncs primary rows into backup; R2 skipped honestly when unconfigured", async () => {
    reset("ok");
    await primaryClient.execute(
      "UPDATE articles SET title='Synced Title' WHERE id=1",
    );
    await backupClient.execute({
      sql: `INSERT OR REPLACE INTO newsletter_subscribers (id, email, created_at)
            VALUES (99, 'keep-me@example.com', ?)`,
      args: [Date.now()],
    });
    const report = await runBackup(new Date("2026-12-08T20:00:00Z"));
    expect(report.source).toBe("primary");
    expect(report.export.status).toBe("skipped_not_configured");
    expect(report.sync.status).toBe("synced");
    expect(report.rows).toBeGreaterThan(0);
    const synced = await backupClient.execute(
      "SELECT title FROM articles WHERE id=1",
    );
    expect(synced.rows[0].title).toBe("Synced Title");
    const kept = await backupClient.execute(
      "SELECT email FROM newsletter_subscribers WHERE id=99",
    );
    expect(kept.rows[0].email).toBe("keep-me@example.com");
    await primaryClient.execute(
      "UPDATE articles SET title='Story from primary' WHERE id=1",
    );
  });

  test("restore-backup.mjs dry-run + restore into a fresh DB", async () => {
    const snapshot = {
      format: "tbt-db-backup-v1",
      createdAt: new Date().toISOString(),
      source: "primary",
      sourceKind: "d1",
      tables: {
        articles: {
          columns: ["id", "url", "title", "source", "section", "published_at", "fetched_at", "updated_at"],
          rows: [[42, "https://example.com/restored", "Restored Story", "Wire", "world", 1, 1, 1]],
        },
      },
    };
    const snapPath = join(dir, "2026-12-08.json.gz");
    writeFileSync(snapPath, gzipSync(Buffer.from(JSON.stringify(snapshot))));
    const targetPath = join(dir, "restored.db");
    const target = createClient({ url: `file:${targetPath}` });
    await applyMigrations(target);

    const script = join(import.meta.dir, "restore-backup.mjs");
    const env = { ...process.env, DATABASE_URL: `file:${targetPath}` };
    delete env.D1_PROXY_URL;
    delete env.TURSO_DATABASE_URL;
    const dry = Bun.spawnSync(["node", script, snapPath, "--dry-run"], { env });
    expect(dry.exitCode).toBe(0);
    expect(dry.stdout.toString()).toContain("Dry run");
    const run = Bun.spawnSync(["node", script, snapPath], { env });
    expect(run.exitCode).toBe(0);
    const rows = await target.execute("SELECT title FROM articles WHERE id=42");
    expect(rows.rows[0].title).toBe("Restored Story");
  });
});
