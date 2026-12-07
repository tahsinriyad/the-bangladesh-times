# Bulletproof backup — architecture, operations, restore

Goal (owner order, 2026-12-08): the site must never go down even
if a database fails, on free tiers only. Background: on
2026-12-07 Cloudflare D1's free daily rows-read quota (5M/day)
ran out; story pages returned 404 and sitemap-news.xml went
empty until the env vars were manually rolled back to Turso.

## Architecture (three independent layers)

### 1. Automatic database fallback — `deploy/db.ts`
- Primary: Cloudflare D1 via the `tbt-db-proxy` Worker
  (`D1_PROXY_URL` + `D1_PROXY_SECRET`).
- Backup: Turso/libSQL (`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`).
- Every query (reads **and** writes, single and `db.batch`) runs
  on the primary; on an infrastructure/quota failure it is
  retried on the backup automatically. No env change, no redeploy.
- Circuit breaker: after a primary failure, traffic sticks to the
  backup for a cooldown (default 5 min, `DB_FALLBACK_COOLDOWN_MS`)
  so a dead primary is not hammered and its quota is not burned.
  The first query after the cooldown probes the primary
  (single-flight); success closes the breaker.
- Real SQL errors (UNIQUE/NOT NULL/FOREIGN KEY constraint, no such
  table/column, syntax) never fall back — the backup would fail
  identically and a silent backup write would diverge the DBs.
- If D1 env vars are absent, Turso is primary with no backup
  (rollback state). Re-adding the D1 vars to Production after the
  quota reset re-enables primary+fallback with no code change.
- Build-time scripts (`deploy/db-client.mjs`, migrate/seed) fall
  back the same way, so a DB outage cannot fail a deploy.
- Preview proof hook: set `DB_SIMULATE_PRIMARY_FAILURE=1` in a
  **Preview** environment only to force fallback and verify pages
  still serve. Never set it in Production.

### 2. Cached snapshot layer (edge cache)
- Prerendered homepage/story pages: `s-maxage=300,
  stale-while-revalidate=3600, stale-if-error=86400`.
- All sitemaps: `s-maxage=900, stale-while-revalidate=3600,
  stale-if-error=86400`.
- On total DB outage the functions answer **503 + Retry-After**
  with a graceful page (never cached), so the CDN serves its
  stale copy of the last good response for up to a day, and
  crawlers retry instead of recording a 404/empty sitemap.
  An existing story URL therefore never 404s due to DB failure;
  a genuinely unknown/hidden story still 404s.
- The browser homepage shell is static and always serves; its
  data comes from `/api/actions`, which rides the DB fallback.

### 3. Daily backup + warm standby — `api/cron/backup.ts`
Vercel Cron daily 20:00 UTC (02:00 Asia/Dhaka), `CRON_SECRET`
authorized, free tier. Each run (`deploy/backup.ts`):
1. **Export**: every table → gzipped JSON snapshot in the
   portal's existing R2 bucket (same `R2_*` env vars as admin
   uploads; not the SECRET SERVER bucket) at
   `backups/tbt-db/YYYY-MM-DD.json.gz` + `latest.json` manifest.
   The 31-day-old snapshot is pruned. If `R2_*` is not configured
   in the Vercel project, the export reports
   `skipped_not_configured` with the missing var names — set the
   four `R2_*` vars (Production) to enable it.
2. **Sync**: rows copied into the Turso backup so fallback serves
   fresh news. Content tables `INSERT OR REPLACE` (primary
   wins); user-data tables (subscribers, supporters, donations,
   push, comments, …) `INSERT OR IGNORE` (union — outage-era
   signups on the backup are never overwritten).
   While Turso writes are quota-blocked (until 2027-01-01) the
   sync reports `blocked` and skips; it resumes automatically.
- If the primary is down at backup time, the export snapshots
  the backup instead and sync is skipped.
- Quota cost: one full table read/day (tens of thousands of
  rows-read vs D1's 5M/day); sync writes similar vs Turso's
  10M rows-written/month.

## Health — `GET /api/health`
Reports `ok`, `degraded`, `serving` (primary/backup), breaker
state, and per-backend configured/kind/last-ok/last-error-cause.
Default probe is `SELECT 1` (no quota); `?deep=1` reads one real
`articles` row per backend — the probe that would have caught
the Dec 7 outage (`SELECT 1` stayed green). No secret values.

## Restore steps
From an R2 snapshot into any target (fresh D1, Turso, or local):
1. Download `backups/tbt-db/YYYY-MM-DD.json.gz` from R2
   (Cloudflare dashboard → R2 → portal bucket, or any S3 client
   with the `R2_*` credentials).
2. Create the schema on the target:
   `node deploy/migrate.mjs` with the target's env vars set.
3. Dry-run: `node scripts/restore-backup.mjs <file> --dry-run`
4. Restore with the target named in env (exactly one target;
   fallback is disabled for restores):
   - Turso: `TURSO_DATABASE_URL=… TURSO_AUTH_TOKEN=… node scripts/restore-backup.mjs <file>`
   - D1: `D1_PROXY_URL=… D1_PROXY_SECRET=… node scripts/restore-backup.mjs <file>`
   - Local: `DATABASE_URL=file:./local.db node scripts/restore-backup.mjs <file>`
5. Point Vercel env vars at the restored DB and redeploy;
   verify `/api/health?deep=1`, homepage, a story page, and
   `/sitemap-news.xml`.

Fastest incident path needs no restore at all: fallback is
automatic. Restore is for losing a database entirely.

## Known limits (honest)
- Fallback freshness = last daily sync (plus any writes that
  landed on the backup during the outage). News refresh keeps
  writing to whichever backend serves, so an outage longer than
  the breaker cooldown still gets fresh stories via the backup
  once its writes are unblocked; while Turso writes are blocked
  (until 2027-01-01) refresh writes fail gracefully and the
  backup serves its last synced news.
- Breaker state is per serverless instance; a cold instance
  probes the primary once before falling back (one failed query,
  then cooldown). This bounds quota burn to ~1 probe per instance
  per cooldown.
- Edge stale copies exist only for URLs the CDN has cached;
  a never-cached story during a total outage gets the graceful
  503 page, not a 404.
- Snapshot export needs the `R2_*` vars in the Vercel project;
  until then only the Turso warm standby + edge cache protect
  the site (verify in `/api/cron/backup` report / Vercel env).
