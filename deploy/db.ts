// Portable database factory for the Vercel deployment.
//
// The portal's schema (server/src/schema.ts) is written with Drizzle's
// SQLite dialect (sqlite-core), which is what makes it portable: the
// same schema and the same drizzle/*.sql migrations run unchanged on
// any SQLite database. On Vercel the database is Cloudflare D1,
// reached through the tbt-db-proxy Worker (deploy/d1-proxy-worker.js)
// because D1's REST API needs an API token we do not mint, while a
// Worker's D1 binding needs none:
//
//   D1_PROXY_URL     e.g. https://tbt-db-proxy.<subdomain>.workers.dev
//   D1_PROXY_SECRET  shared secret, also set on the Worker
//
// History: this used to be a free Turso (libSQL) database. In Dec
// 2026 the Turso org burned its monthly rows-written quota and Turso
// blocked ALL writes until the next billing period, freezing the
// news. D1's free quotas reset daily, so the same failure can cost
// at most a day. The libSQL path below remains as a fallback: if
// D1_PROXY_URL is unset but TURSO_DATABASE_URL is set, the old
// database is used (rollback = remove the D1 env vars + redeploy).
// For a local standalone run, DATABASE_URL may instead point at a
// file: URL (file:./local.db) and no token is needed.
//
// This module is used only by the Vercel functions under api/. The
// Muse artifact runtime keeps using ctx.db and never imports it.

import { createClient, type Client } from "@libsql/client";
import { drizzle as drizzleLibsql, type LibSQLDatabase } from "drizzle-orm/libsql";
import { drizzle as drizzleProxy } from "drizzle-orm/sqlite-proxy";
import * as schema from "../server/src/schema.js";

export type PortalDb = LibSQLDatabase<typeof schema>;

let cachedClient: Client | null = null;
let cachedDb: PortalDb | null = null;

type ProxyQuery = { sql: string; params: unknown[] };

async function proxyRun(queries: ProxyQuery[], batch = false): Promise<{ rows: unknown[][] }[]> {
  const url = process.env.D1_PROXY_URL;
  const secret = process.env.D1_PROXY_SECRET;
  if (!url || !secret) {
    throw new Error(
      "No database configured: set D1_PROXY_URL and D1_PROXY_SECRET " +
        "in the Vercel project's environment variables — see DEPLOY-VERCEL.md.",
    );
  }
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify({
      // db.batch() maps to D1's transactional batch: one round trip
      // inside the Worker instead of hundreds of sequential prepares
      // (a post-freeze refresh upserts hundreds of stories and timed
      // out the 60s actions function when run sequentially).
      batch,
      queries: queries.map((q) => ({
        sql: q.sql,
        // JSON cannot carry bigint/undefined; SQLite params here are
        // only string | number | null after Drizzle's mapping.
        params: q.params.map((p) =>
          typeof p === "bigint" ? Number(p) : p === undefined ? null : p,
        ),
      })),
    }),
  });
  const data = (await res.json().catch(() => null)) as {
    results?: { rows: unknown[][] }[];
    error?: string;
  } | null;
  if (!res.ok || !data?.results) {
    throw new Error(
      `D1 proxy query failed (HTTP ${res.status}): ${data?.error ?? "no response body"}`,
    );
  }
  return data.results;
}

function getD1Db(): PortalDb {
  const db = drizzleProxy(
    async (sql, params, method) => {
      const [result] = await proxyRun([{ sql, params }]);
      // sqlite-proxy contract: for "get" return the first row itself
      // (or undefined), for everything else the array of row arrays.
      if (method === "get") return { rows: result.rows[0] as never };
      return { rows: result.rows };
    },
    async (queries) => {
      // The proxy caps one request at 500 statements; a refresh
      // after a long freeze can batch thousands of upserts.
      const out: { rows: never }[] = [];
      for (let i = 0; i < queries.length; i += 400) {
        const slice = queries.slice(i, i + 400);
        const results = await proxyRun(
          slice.map((q) => ({ sql: q.sql, params: q.params })),
          true,
        );
        out.push(
          ...results.map((r, j) =>
            slice[j].method === "get"
              ? { rows: r.rows[0] as never }
              : { rows: r.rows as never },
          ),
        );
      }
      return out;
    },
    { schema },
  );
  // The actions only use the query-builder surface both drivers
  // share (select/insert/update/delete/run/batch/returning).
  return db as unknown as PortalDb;
}

export function getDb(): PortalDb {
  if (cachedDb) return cachedDb;
  if (process.env.D1_PROXY_URL) {
    cachedDb = getD1Db();
    return cachedDb;
  }
  const url = process.env.TURSO_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "No database configured: set D1_PROXY_URL (and D1_PROXY_SECRET) " +
        "in the Vercel project's environment variables — see DEPLOY-VERCEL.md.",
    );
  }
  cachedClient = createClient({
    url,
    authToken: process.env.TURSO_AUTH_TOKEN,
  });
  cachedDb = drizzleLibsql(cachedClient, { schema });
  return cachedDb;
}

/** True when any database backend is configured (for /api/health). */
export function databaseConfigured(): boolean {
  return Boolean(
    process.env.D1_PROXY_URL ??
      process.env.TURSO_DATABASE_URL ??
      process.env.DATABASE_URL,
  );
}

/** Reachability probe for /api/health. Throws when unreachable. */
export async function pingDb(): Promise<void> {
  if (process.env.D1_PROXY_URL) {
    await proxyRun([{ sql: "SELECT 1", params: [] }]);
    return;
  }
  getDb();
  if (!cachedClient) throw new Error("Database client was not initialised.");
  await cachedClient.execute("SELECT 1");
}
