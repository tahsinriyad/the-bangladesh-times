// Shared database client for build-time scripts (migrate, seed).
//
// Mirrors deploy/db.ts: Cloudflare D1 through the tbt-db-proxy
// Worker when D1_PROXY_URL + D1_PROXY_SECRET are set, otherwise the
// legacy libSQL/Turso database (TURSO_DATABASE_URL / DATABASE_URL).
// Returns null when nothing is configured.
//
// execute("SELECT ...") or execute({ sql, args }) → { rows } where
// rows are raw value arrays in column order on both backends
// (libSQL rows support numeric indexing, D1 proxy rows are arrays).
//
// Bulletproof builds: when D1 is primary but unreachable/quota-
// exhausted at build time, execute() falls back to Turso (when
// configured) and sticks to it for the rest of the script, so a
// database outage cannot fail the deploy itself. Constraint/SQL
// errors do not fall back. Runtime fallback lives in deploy/db.ts.

import { createClient } from "@libsql/client";

export function createDbClient() {
  const proxyUrl = process.env.D1_PROXY_URL;
  if (proxyUrl) {
    const secret = process.env.D1_PROXY_SECRET;
    if (!secret) throw new Error("D1_PROXY_URL is set but D1_PROXY_SECRET is not.");
    const tursoUrl = process.env.TURSO_DATABASE_URL ?? process.env.DATABASE_URL;
    const fallback =
      tursoUrl && process.env.DB_CLIENT_NO_FALLBACK !== "1"
        ? createClient({ url: tursoUrl, authToken: process.env.TURSO_AUTH_TOKEN })
        : null;
    let useFallback = false;
    return {
      kind: "d1",
      async execute(stmt) {
        if (useFallback && fallback) return fallback.execute(stmt);
        try {
          return await executeD1(stmt);
        } catch (err) {
          const message = String(err?.message ?? err);
          const sqlError =
            /unique constraint|not null constraint|foreign key constraint|check constraint|no such table|no such column|syntax error/i.test(
              message,
            );
          if (!fallback || sqlError) throw err;
          console.error(
            `[db-client] D1 failed at build time, falling back to Turso: ${message.slice(0, 200)}`,
          );
          useFallback = true;
          return fallback.execute(stmt);
        }
      },
    };
    async function executeD1(stmt) {
        const sql = typeof stmt === "string" ? stmt : stmt.sql;
        const args = typeof stmt === "string" ? [] : (stmt.args ?? []);
        const res = await fetch(proxyUrl, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${secret}`,
          },
          body: JSON.stringify({ queries: [{ sql, params: args }] }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.results) {
          throw new Error(
            `D1 proxy query failed (HTTP ${res.status}): ${data?.error ?? "no response body"}`,
          );
        }
      return { rows: data.results[0].rows };
    }
  }
  const url = process.env.TURSO_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) return null;
  const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  return { kind: "libsql", execute: (stmt) => client.execute(stmt) };
}
