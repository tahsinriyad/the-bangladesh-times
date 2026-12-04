// Portable database factory for the Vercel deployment.
//
// The portal's schema (server/src/schema.ts) is written with Drizzle's
// SQLite dialect (sqlite-core), which is what makes it portable: the
// same schema and the same drizzle/*.sql migrations run unchanged on
// any libSQL database. On Vercel the database is a free Turso database
// (libSQL over HTTPS — serverless functions have no persistent local
// disk, so the Muse runtime's app.db file cannot live there):
//
//   TURSO_DATABASE_URL   e.g. libsql://the-bangladesh-times-<org>.turso.io
//   TURSO_AUTH_TOKEN     the database's auth token
//
// For a local standalone run, DATABASE_URL may instead point at a
// file: URL (file:./local.db) and no token is needed.
//
// This module is used only by the Vercel functions under api/. The
// Muse artifact runtime keeps using ctx.db and never imports it.

import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "../server/src/schema.js";

export type PortalDb = LibSQLDatabase<typeof schema>;

let cachedClient: Client | null = null;
let cachedDb: PortalDb | null = null;

export function getDb(): PortalDb {
  if (cachedDb) return cachedDb;
  const url = process.env.TURSO_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "No database configured: set TURSO_DATABASE_URL (and TURSO_AUTH_TOKEN) " +
        "in the Vercel project's environment variables — see DEPLOY-VERCEL.md.",
    );
  }
  cachedClient = createClient({
    url,
    authToken: process.env.TURSO_AUTH_TOKEN,
  });
  cachedDb = drizzle(cachedClient, { schema });
  return cachedDb;
}

/** The raw libSQL client (used by the migration runner's checks). */
export function getClient(): Client {
  getDb();
  if (!cachedClient) throw new Error("Database client was not initialised.");
  return cachedClient;
}
