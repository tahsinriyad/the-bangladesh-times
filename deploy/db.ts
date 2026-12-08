// Portable database factory for the Vercel deployment, with
// automatic primary -> backup fallback (bulletproof-backup, Dec 2026).
//
// Backends, in order:
//   PRIMARY  Cloudflare D1 through the tbt-db-proxy Worker
//            (D1_PROXY_URL + D1_PROXY_SECRET), when configured.
//   BACKUP   Turso/libSQL (TURSO_DATABASE_URL + TURSO_AUTH_TOKEN),
//            kept warm by the daily backup/sync cron
//            (api/cron/backup.ts, docs/BACKUP-RESTORE.md).
// If D1 is not configured, Turso is the primary and there is no
// backup (the Dec 2026 rollback state). If neither is configured,
// getDb() throws its clear "not configured" error as before.
//
// Why: on 2026-12-07 D1's free daily rows-read quota (5M/day) ran
// out and every story page 404'd until a human rolled the env vars
// back to Turso. That must never need a human again: when the
// primary fails with an infrastructure/quota error, reads AND
// writes are served by the backup automatically, a circuit breaker
// keeps traffic on the backup for a cooldown (default 5 minutes,
// DB_FALLBACK_COOLDOWN_MS) so a dead primary is not hammered and
// its quota is not burned by retries, and after the cooldown the
// next query probes the primary again. No env change, no redeploy.
//
// Real SQL errors (UNIQUE/NOT NULL/FOREIGN KEY constraint, no such
// table/column, syntax) do NOT fall back: the backup would fail
// the same way, and silently writing to the backup on a bug would
// diverge the two databases. They rethrow immediately.
//
// Writes that land on the backup while the primary is down are
// reconciled by the daily sync's rules (content tables: primary
// wins; user-data tables: INSERT OR IGNORE union) — see
// docs/BACKUP-RESTORE.md. Public read paths therefore keep serving
// through a total primary outage; if BOTH backends fail, callers
// get a DbUnavailableError and the public pages answer a graceful
// 503 (never a 404 for an existing story).
//
// Test/preview hook: DB_SIMULATE_PRIMARY_FAILURE=1 makes the
// primary throw a quota-style error so fallback can be proven in a
// preview deployment. Never set it in Production.
//
// This module is used only by the Vercel functions under api/. The
// Muse artifact runtime keeps using ctx.db and never imports it.

import { createClient, type Client } from "@libsql/client";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { drizzle as drizzleProxy } from "drizzle-orm/sqlite-proxy";
import * as schema from "../server/src/schema.js";

export type PortalDb = LibSQLDatabase<typeof schema>;
export type BackendName = "primary" | "backup";
export type BackendKind = "d1" | "libsql";

export class DbUnavailableError extends Error {
  primaryError: string | null;
  backupError: string | null;
  constructor(primaryError: string | null, backupError: string | null) {
    super(
      `Database unavailable (primary: ${primaryError ?? "not configured"}; ` +
        `backup: ${backupError ?? "not configured"})`,
    );
    this.name = "DbUnavailableError";
    this.primaryError = primaryError;
    this.backupError = backupError;
  }
}

type Query = { sql: string; params: unknown[] };

type Backend = {
  name: BackendName;
  kind: BackendKind;
  run: (queries: Query[], batch: boolean) => Promise<{ rows: unknown[][] }[]>;
  lastOkAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
};

let cachedDb: PortalDb | null = null;
let backends: { primary: Backend | null; backup: Backend | null } | null = null;
let breakerOpenUntil = 0;
let probing = false;
let fallbackCount = 0;
let lastFallbackAt: string | null = null;

function cooldownMs(): number {
  const raw = Number(process.env.DB_FALLBACK_COOLDOWN_MS);
  return Number.isFinite(raw) && raw >= 0 ? raw : 5 * 60 * 1000;
}

/** Full error text including the cause chain — Drizzle wraps
 *  driver errors as "Failed query: ..." with the real cause
 *  (e.g. UNIQUE constraint, quota) nested underneath, and both
 *  fallback classification and health reporting need the root. */
function errorText(err: unknown): string {
  const parts: string[] = [];
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current != null; depth += 1) {
    parts.push(current instanceof Error ? current.message : String(current));
    current =
      current instanceof Error
        ? (current as { cause?: unknown }).cause
        : undefined;
  }
  return parts.join(" <- ");
}

/** Error text safe for logs/health output: no URLs, no secrets, capped. */
export function sanitizeDbError(err: unknown): string {
  const text = errorText(err);
  return text
    .replace(/(?:https?|libsql|wss?):\/\/\S+/gi, "[url]")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .slice(0, 300);
}

const NON_FALLBACK =
  /unique constraint|not null constraint|foreign key constraint|check constraint|no such table|no such column|no such function|syntax error|datatype mismatch|has no column|already exists/i;

function isFallbackWorthy(err: unknown): boolean {
  return !NON_FALLBACK.test(errorText(err));
}

function normalizeParams(params: unknown[]): unknown[] {
  return params.map((p) =>
    typeof p === "bigint" ? Number(p) : p === undefined ? null : p,
  );
}

function makeD1Backend(name: BackendName, url: string, secret: string): Backend {
  return {
    name,
    kind: "d1",
    lastOkAt: null,
    lastError: null,
    lastErrorAt: null,
    async run(queries, batch) {
      if (process.env.DB_SIMULATE_PRIMARY_FAILURE === "1" && name === "primary") {
        throw new Error(
          "D1 proxy query failed (HTTP 500): simulated primary failure " +
            "(DB_SIMULATE_PRIMARY_FAILURE=1) — daily rows-read quota exceeded",
        );
      }
      const out: { rows: unknown[][] }[] = [];
      // The proxy caps one request at 500 statements; a refresh
      // after a long freeze can batch thousands of upserts.
      const chunkSize = batch ? 400 : queries.length;
      for (let i = 0; i < queries.length; i += chunkSize) {
        const slice = queries.slice(i, i + chunkSize);
        const res = await fetch(url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${secret}`,
          },
          body: JSON.stringify({
            // db.batch() maps to D1's transactional batch: one round
            // trip inside the Worker instead of hundreds of
            // sequential prepares.
            batch,
            queries: slice.map((q) => ({
              sql: q.sql,
              params: normalizeParams(q.params),
            })),
          }),
          signal: AbortSignal.timeout(30_000),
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
        out.push(...data.results);
      }
      return out;
    },
  };
}

type D1Binding = {
  prepare: (sql: string) => {
    bind: (...params: unknown[]) => {
      raw: () => Promise<unknown[][]>;
      all: () => Promise<{ results: Record<string, unknown>[] }>;
    };
  };
  batch: (
    statements: unknown[],
  ) => Promise<{ results: Record<string, unknown>[] }[]>;
};

/** Cloudflare Pages/Workers: the D1 binding itself is the
 *  credential, so no proxy secret is needed. The Pages adapter
 *  (functions/[[path]].ts) publishes env.DB here per request. */
function makeD1BindingBackend(name: BackendName, db: D1Binding): Backend {
  return {
    name,
    kind: "d1",
    lastOkAt: null,
    lastError: null,
    lastErrorAt: null,
    async run(queries, batch) {
      if (process.env.DB_SIMULATE_PRIMARY_FAILURE === "1" && name === "primary") {
        throw new Error(
          "D1 binding query failed: simulated primary failure " +
            "(DB_SIMULATE_PRIMARY_FAILURE=1) — daily rows-read quota exceeded",
        );
      }
      const out: { rows: unknown[][] }[] = [];
      const chunkSize = batch ? 400 : queries.length;
      for (let i = 0; i < queries.length; i += chunkSize) {
        const slice = queries.slice(i, i + chunkSize);
        if (batch) {
          const stmts = slice.map((q) =>
            db.prepare(q.sql).bind(...normalizeParams(q.params)),
          );
          const results = await db.batch(stmts);
          out.push(
            ...results.map((r) => ({
              rows: r.results.map((row) => Object.values(row)),
            })),
          );
        } else {
          for (const q of slice) {
            const rows = await db
              .prepare(q.sql)
              .bind(...normalizeParams(q.params))
              .raw();
            out.push({ rows });
          }
        }
      }
      return out;
    },
  };
}

function makeLibsqlBackend(
  name: BackendName,
  url: string,
  authToken: string | undefined,
): Backend {
  let client: Client | null = null;
  const getClient = () => {
    if (!client) client = createClient({ url, authToken });
    return client;
  };
  return {
    name,
    kind: "libsql",
    lastOkAt: null,
    lastError: null,
    lastErrorAt: null,
    async run(queries, batch) {
      const c = getClient();
      const statements = queries.map((q) => ({
        sql: q.sql,
        args: normalizeParams(q.params) as never[],
      }));
      if (!batch && statements.length === 1) {
        const r = await c.execute(statements[0]);
        return [{ rows: r.rows.map((row) => Array.from(row as never)) }];
      }
      // libSQL batch is transactional in "write" mode; use "read"
      // only when every statement is a plain SELECT.
      const allReads = statements.every((s) =>
        /^\s*(select|pragma)\b/i.test(s.sql),
      );
      const results = await c.batch(statements, allReads ? "read" : "write");
      return results.map((r) => ({
        rows: r.rows.map((row) => Array.from(row as never)),
      }));
    },
  };
}

function buildBackends(): { primary: Backend | null; backup: Backend | null } {
  if (backends) return backends;
  const d1Url = process.env.D1_PROXY_URL;
  const d1Secret = process.env.D1_PROXY_SECRET;
  const tursoUrl = process.env.TURSO_DATABASE_URL ?? process.env.DATABASE_URL;
  let primary: Backend | null = null;
  let backup: Backend | null = null;
  const d1Binding = (
    globalThis as { __TBT_D1_BINDING?: D1Binding }
  ).__TBT_D1_BINDING;
  if (d1Binding) {
    primary = makeD1BindingBackend("primary", d1Binding);
    if (tursoUrl) {
      backup = makeLibsqlBackend("backup", tursoUrl, process.env.TURSO_AUTH_TOKEN);
    }
  } else if (d1Url && d1Secret) {
    primary = makeD1Backend("primary", d1Url, d1Secret);
    if (tursoUrl) {
      backup = makeLibsqlBackend("backup", tursoUrl, process.env.TURSO_AUTH_TOKEN);
    }
  } else if (tursoUrl) {
    primary = makeLibsqlBackend("primary", tursoUrl, process.env.TURSO_AUTH_TOKEN);
  }
  backends = { primary, backup };
  return backends;
}

function recordOk(backend: Backend) {
  backend.lastOkAt = new Date().toISOString();
}

function recordError(backend: Backend, err: unknown) {
  backend.lastError = sanitizeDbError(err);
  backend.lastErrorAt = new Date().toISOString();
}

/**
 * Runs queries on the primary, falling back to the backup on an
 * infrastructure/quota failure. The circuit breaker then keeps
 * traffic on the backup for the cooldown; the first query after
 * the cooldown probes the primary (single-flight: concurrent
 * queries keep using the backup while the probe runs).
 */
async function runWithFallback(
  queries: Query[],
  batch: boolean,
): Promise<{ rows: unknown[][] }[]> {
  const { primary, backup } = buildBackends();
  if (!primary) {
    throw new DbUnavailableError(
      "No database configured: set D1_PROXY_URL (and D1_PROXY_SECRET) " +
        "or TURSO_DATABASE_URL in the Vercel project's environment " +
        "variables — see DEPLOY-VERCEL.md.",
      null,
    );
  }
  const breakerOpen = Date.now() < breakerOpenUntil;
  if (backup && (breakerOpen || probing)) {
    try {
      const out = await backup.run(queries, batch);
      recordOk(backup);
      return out;
    } catch (err) {
      recordError(backup, err);
      if (!isFallbackWorthy(err)) throw err;
      throw new DbUnavailableError(primary.lastError, sanitizeDbError(err));
    }
  }
  const isProbe = backup !== null && breakerOpenUntil > 0;
  if (isProbe) probing = true;
  try {
    const out = await primary.run(queries, batch);
    recordOk(primary);
    breakerOpenUntil = 0;
    return out;
  } catch (err) {
    recordError(primary, err);
    if (!backup || !isFallbackWorthy(err)) throw err;
    breakerOpenUntil = Date.now() + cooldownMs();
    fallbackCount += 1;
    lastFallbackAt = new Date().toISOString();
    console.error(
      `[db] primary (${primary.kind}) failed, serving from backup ` +
        `(${backup.kind}) for ${Math.round(cooldownMs() / 1000)}s: ${sanitizeDbError(err)}`,
    );
    try {
      const out = await backup.run(queries, batch);
      recordOk(backup);
      return out;
    } catch (backupErr) {
      recordError(backup, backupErr);
      if (!isFallbackWorthy(backupErr)) throw backupErr;
      throw new DbUnavailableError(
        sanitizeDbError(err),
        sanitizeDbError(backupErr),
      );
    }
  } finally {
    if (isProbe) probing = false;
  }
}

export function getDb(): PortalDb {
  if (cachedDb) return cachedDb;
  const db = drizzleProxy(
    async (sql, params, method) => {
      const [result] = await runWithFallback([{ sql, params }], false);
      // sqlite-proxy contract: for "get" return the first row itself
      // (or undefined), for everything else the array of row arrays.
      if (method === "get") return { rows: result.rows[0] as never };
      return { rows: result.rows };
    },
    async (queries) => {
      const results = await runWithFallback(
        queries.map((q) => ({ sql: q.sql, params: q.params })),
        true,
      );
      return results.map((r, j) =>
        queries[j].method === "get"
          ? { rows: r.rows[0] as never }
          : { rows: r.rows as never },
      );
    },
    { schema },
  );
  // The actions only use the query-builder surface both drivers
  // share (select/insert/update/delete/run/batch/returning).
  cachedDb = db as unknown as PortalDb;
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

export type DbStatus = {
  serving: BackendName | "none";
  breakerOpen: boolean;
  breakerOpenUntil: string | null;
  fallbackCount: number;
  lastFallbackAt: string | null;
  primary: {
    configured: boolean;
    kind: BackendKind | null;
    lastOkAt: string | null;
    lastError: string | null;
    lastErrorAt: string | null;
  };
  backup: {
    configured: boolean;
    kind: BackendKind | null;
    lastOkAt: string | null;
    lastError: string | null;
    lastErrorAt: string | null;
  };
};

/** In-process status for /api/health. Contains no secrets. Note it
 *  reflects this serverless instance only; a fresh instance starts
 *  with the breaker closed and probes the primary on first query. */
export function dbStatus(): DbStatus {
  const { primary, backup } = buildBackends();
  const breakerOpen = Date.now() < breakerOpenUntil;
  const view = (b: Backend | null) => ({
    configured: b !== null,
    kind: b?.kind ?? null,
    lastOkAt: b?.lastOkAt ?? null,
    lastError: b?.lastError ?? null,
    lastErrorAt: b?.lastErrorAt ?? null,
  });
  return {
    serving: !primary ? "none" : breakerOpen && backup ? "backup" : "primary",
    breakerOpen,
    breakerOpenUntil: breakerOpen
      ? new Date(breakerOpenUntil).toISOString()
      : null,
    fallbackCount,
    lastFallbackAt,
    primary: view(primary),
    backup: view(backup),
  };
}

/**
 * Probes one backend directly (no fallback, no breaker change
 * except recording the outcome). `deep` reads one real table row —
 * SELECT 1 alone stayed green through the Dec 7 quota outage,
 * because it reads no table rows. Deep costs ~1 rows-read.
 */
export async function probeBackend(
  name: BackendName,
  deep = false,
): Promise<{ ok: boolean; error: string | null }> {
  const backend = buildBackends()[name];
  if (!backend) return { ok: false, error: "not configured" };
  try {
    await backend.run(
      [
        {
          sql: deep ? "SELECT id FROM articles LIMIT 1" : "SELECT 1",
          params: [],
        },
      ],
      false,
    );
    recordOk(backend);
    return { ok: true, error: null };
  } catch (err) {
    recordError(backend, err);
    return { ok: false, error: sanitizeDbError(err) };
  }
}

/** Reachability probe for /api/health. Throws when unreachable. */
export async function pingDb(): Promise<void> {
  await runWithFallback([{ sql: "SELECT 1", params: [] }], false);
}

/**
 * Raw SQL on one named backend, bypassing fallback — for the
 * backup/sync cron, which must know exactly which database it is
 * reading from or writing to. Throws when that backend is not
 * configured or the query fails.
 */
export async function rawOn(
  name: BackendName,
  sql: string,
  params: unknown[] = [],
): Promise<unknown[][]> {
  const backend = buildBackends()[name];
  if (!backend) throw new Error(`${name} database is not configured`);
  try {
    const [result] = await backend.run([{ sql, params }], false);
    recordOk(backend);
    return result.rows;
  } catch (err) {
    recordError(backend, err);
    throw err;
  }
}

/** Raw transactional batch on one named backend (see rawOn). */
export async function rawBatchOn(
  name: BackendName,
  statements: Query[],
): Promise<void> {
  const backend = buildBackends()[name];
  if (!backend) throw new Error(`${name} database is not configured`);
  try {
    await backend.run(statements, true);
    recordOk(backend);
  } catch (err) {
    recordError(backend, err);
    throw err;
  }
}

/** Test-only: drop cached backends/breaker so env changes apply. */
export function __resetDbForTests(): void {
  cachedDb = null;
  backends = null;
  breakerOpenUntil = 0;
  probing = false;
  fallbackCount = 0;
  lastFallbackAt = null;
}
