// Read-only DB regression test (2026-12-08 urgent user report).
//
// The front page emptied on the user's phone because a READ path
// (listArticles / listTopStories) ran a WRITE — the scheduled-
// originals publish sweep UPDATE — which threw on write-blocked
// Turso and 500'd the whole list, intermittently per cold instance.
//
// This test simulates a write-blocked database with triggers that
// RAISE(ABORT, 'BLOCKED...') on writes to the tables read paths
// touch, seeds frozen news (3 days old, so every homepage time
// window is empty) plus a due scheduled original (so the sweep
// really attempts its UPDATE), and asserts the homepage actions
// still serve articles. Run: bun test scripts/read-only-feed.test.ts

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { execSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import * as schema from "../server/src/schema.js";
import { Actions } from "../server/src/actions.ts";
import { createDispatcher } from "../server/src/portal-context.ts";

const DB_PATH = "/tmp/tbt-readonly-test.db";
const ROOT = join(import.meta.dir, "..");

let dispatch: ReturnType<typeof createDispatcher>;

beforeAll(async () => {
  if (existsSync(DB_PATH)) rmSync(DB_PATH);
  // Strip DB env leaked by other test files in this process
  // (db-fallback sets D1/Turso vars) — migrate must hit only the
  // local file.
  const cleanEnv = { ...process.env, DATABASE_URL: `file:${DB_PATH}` };
  delete cleanEnv.D1_PROXY_URL;
  delete cleanEnv.D1_PROXY_SECRET;
  delete cleanEnv.TURSO_DATABASE_URL;
  delete cleanEnv.TURSO_AUTH_TOKEN;
  execSync("node deploy/migrate.mjs", {
    cwd: ROOT,
    env: cleanEnv,
    stdio: "pipe",
  });
  const client = createClient({ url: `file:${DB_PATH}` });
  const old = Date.now() - 3 * 24 * 60 * 60 * 1000; // frozen news
  for (let i = 1; i <= 6; i++) {
    await client.execute({
      sql: `INSERT INTO articles (id,url,title,description,source,section,language,views,published_at,fetched_at,updated_at)
            VALUES (?,?,?,?,?,'world','en',?,?,?,?)`,
      args: [
        i,
        `https://example.com/${i}`,
        `Frozen Story ${i}`,
        "Summary",
        "Wire",
        i * 10,
        old + i * 1000,
        old,
        old,
      ],
    });
  }
  // Published original (old) + scheduled original whose time came.
  await client.execute({
    sql: `INSERT INTO original_articles (id,slug,title,summary,body,section,status,published_at,created_at,updated_at)
          VALUES (1,'own-old','Own Old Original','S','B','world','published',?,?,?)`,
    args: [old, old, old],
  });
  await client.execute({
    sql: `INSERT INTO original_articles (id,slug,title,summary,body,section,status,scheduled_at,created_at,updated_at)
          VALUES (2,'own-due','Own Due Original','S','B','world','scheduled',?,?,?)`,
    args: [Date.now() - 60_000, old, old],
  });
  await client.execute({
    sql: `INSERT OR REPLACE INTO feed_state (id,last_fetched_at) VALUES (1,?)`,
    args: [old],
  });
  // Write-blocked simulation: every write a read path might attempt
  // aborts like Turso's BLOCKED error.
  for (const table of [
    "original_articles",
    "articles",
    "read_history",
    "ads",
    "article_bodies",
    "article_translations",
  ]) {
    await client.execute(
      `CREATE TRIGGER block_${table}_update BEFORE UPDATE ON ${table}
       BEGIN SELECT RAISE(ABORT, 'BLOCKED: SQL write operations are forbidden'); END`,
    );
    await client.execute(
      `CREATE TRIGGER block_${table}_insert BEFORE INSERT ON ${table}
       BEGIN SELECT RAISE(ABORT, 'BLOCKED: SQL write operations are forbidden'); END`,
    );
  }
  const db = drizzle(client, { schema });
  const ctx = {
    db: () => db,
    inference: {
      configured: false,
      complete: async (): Promise<never> => {
        throw new Error("no inference in tests");
      },
    },
    executePrivileged: async () => ({
      ok: false,
      sentCount: 0,
      error: "not_configured",
    }),
    invalidateQueries: () => {},
    clientIp: "127.0.0.1",
    userAgent: "read-only-test/1.0",
  };
  dispatch = createDispatcher(
    Actions as never,
    () => ctx as never,
  );
}, 60_000);

afterAll(() => {
  if (existsSync(DB_PATH)) rmSync(DB_PATH);
});

describe("read-only (write-blocked) DB still serves the homepage", () => {
  test("listArticles front page is not empty and does not 500", async () => {
    const res = await dispatch("listArticles", {
      section: "front",
      limit: 12,
    });
    expect(res.status).toBe(200);
    const body = res.body as { articles: unknown[]; total: number };
    expect(body.articles.length).toBeGreaterThan(0);
    expect(body.total).toBeGreaterThan(0);
  });

  test("windowed lists fall back to latest when news is frozen", async () => {
    for (const action of [
      "listTopStories",
      "listTrending",
      "listLiveUpdates",
    ]) {
      const res = await dispatch(action, { limit: 5 });
      expect(res.status).toBe(200);
      const body = res.body as { articles: unknown[] };
      expect(body.articles.length).toBeGreaterThan(0);
    }
  });

  test("counters degrade silently instead of erroring", async () => {
    const view = await dispatch("recordView", {
      articleId: 1,
      clientId: "testclient123",
    });
    expect(view.status).toBe(200);
    const ad = await dispatch("recordAdImpression", { adId: 1 });
    expect(ad.status).toBe(200);
  });

  test("getFeedStatus and listBreaking serve", async () => {
    const status = await dispatch("getFeedStatus", {});
    expect(status.status).toBe(200);
    const breaking = await dispatch("listBreaking", { limit: 5 });
    expect(breaking.status).toBe(200);
  });
});
