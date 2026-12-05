# Deploying The Bangladesh Times to Vercel

Canonical domain: **https://thebangladeshtimes.asf.run/**
GitHub repository: **https://github.com/tahsinriyad/the-bangladesh-times**
Vercel team: **MARTELLO-CUP** · Project: **the-bangladesh-times**
Live now: **https://the-bangladesh-times-martello-cup.vercel.app**
(also https://the-bangladesh-times-eta.vercel.app)

This runbook is the whole deployment: what is already ready in this
repository, the exact Vercel project settings, every environment
variable, the database, the scheduled jobs, and the exact DNS records
to add at ready.bd. Nothing here costs money: GitHub, Vercel's free
plan and Turso's free tier are enough. **Do not buy anything.**

---

## 1. What is deploy-ready in this repository

- **Canonical domain everywhere.** `client/index.html` (canonical,
  Open Graph, hreflang ×10, JSON-LD), `client/src/seo.ts` and the
  server's sitemap/robots builders all use
  `https://thebangladeshtimes.asf.run`. On the Vercel side the origin
  is environment-based: `api/_lib.ts` reads `SITE_URL` /
  `NEXT_PUBLIC_SITE_URL` and falls back to the canonical domain, so
  previews can override it without touching the canonical default.
- **Portable database.** The schema (`server/src/schema.ts`) is
  Drizzle's SQLite dialect, so it runs unchanged on libSQL.
  `deploy/db.ts` builds the database client from environment
  variables; `deploy/migrate.mjs` applies the existing `drizzle/*.sql`
  migrations, in order, to the target database. The Muse runtime's
  `app.db` file itself is **not** deployed (Vercel functions have no
  persistent disk) and is excluded from git.
- **Vercel server functions** (`api/`): `actions` (the actions
  endpoint), `sitemap` (full sitemap from the portable database),
  `robots`, `health` (configuration check), and the two cron
  endpoints. `vercel.json` rewrites `/sitemap.xml` → `/api/sitemap`,
  `/robots.txt` → `/api/robots`, and `/actions` → `/api/actions` (the
  path the built client already calls).
- **Scheduled jobs** (`vercel.json` → `crons`): the 15-minute feed
  refresh and the daily briefing, mapped from `space.json` — see §5.
- **Static front page.** Vercel serves the built site from
  `client/dist` (committed to the repository; `buildCommand` is empty
  because the bundle is produced by the Muse toolchain — see §7).

## 2. Vercel project settings

Create the project by importing this GitHub repository
(**Add New → Project → Import** `tahsinriyad/the-bangladesh-times`,
team **MARTELLO-CUP**), or it may already exist if it was created by
the deployment pass — check first. Settings:

| Setting | Value |
| --- | --- |
| Project name | `the-bangladesh-times` |
| Framework Preset | **Other** |
| Root Directory | `./` (repository root) |
| Build Command | `if [ -n "$TURSO_DATABASE_URL" ]; then node deploy/migrate.mjs; else echo "no Turso URL in this environment, skipping migrations"; fi` *(set in `vercel.json`; applies pending `drizzle/*.sql` migrations to Turso on every production deploy — the script is idempotent, applied files are skipped; preview deploys without the Turso variables skip it instead of failing)* |
| Output Directory | `client/dist` *(set in `vercel.json`)* |
| Install Command | default (`npm install`) — installs the `api/` functions' dependencies (`@libsql/client`, `drizzle-orm`, `zod`) |
| Node.js Version | 20.x or newer |

`vercel.json` in the repository root carries the rewrites, the daily
cron schedule, function `maxDuration` (60s — the Hobby cap; the
refresh fits because feeds are fetched in parallel, and the cron
handlers export a 300s request that takes effect on Pro) and the
security/cache headers, so nothing else needs configuring by hand.

## 3. Environment variables

Set these in **Project → Settings → Environment Variables** (Production
unless noted). `.env.example` in the repository lists them all. Never
commit real values.

| Variable | Required | Value / purpose |
| --- | --- | --- |
| `SITE_URL` | No | `https://thebangladeshtimes.asf.run` — the public origin. Unset also works: the canonical domain is the built-in default. Set it on Preview only if previews must canonicalise elsewhere. |
| `NEXT_PUBLIC_SITE_URL` | No | Same value; the client-side twin of `SITE_URL`. |
| `TURSO_DATABASE_URL` | **Yes, for live data** | `libsql://<db>-<org>.turso.io` from the Turso dashboard (see §4). |
| `TURSO_AUTH_TOKEN` | **Yes, for live data** | The Turso database token (see §4). |
| `CRON_SECRET` | **Yes** | Any long random string (`openssl rand -hex 32`). Vercel Cron sends it automatically; external schedulers send it as a Bearer header. The value set during the deployment pass is stored only in Vercel — it is not in this repository. |
| `ACTIONS_ENDPOINT` | **Yes, for cron** | This deployment's own actions URL: `https://<production-domain>/api/actions` (the vercel.app URL first, the custom domain after DNS is live). |
| `OPENAI_API_KEY` | For translations on Vercel | The Muse runtime translates with `ctx.inference`; the Vercel adapter uses an OpenAI-compatible API instead (see §7). Without it, translations are honestly `not_configured` (System Health shows "Not configured" with this step), no story is hidden, and every story reads in its original language until the key lands — no key value belongs in code. |
| `RESEND_API_KEY` | For the briefing email on Vercel | Resend API key (sending access, restricted to thebangladeshtimes.asf.run). The briefing now sends from info@thebangladeshtimes.asf.run via Resend, not Gmail — the old `GMAIL_*` variables are no longer used by the briefing. Without it, an admin send reports `not_configured` with this step and nothing is claimed sent; the send works unchanged once the key is set and the deployment redeploys. |

## 4. Database — free Turso (libSQL)

Vercel's serverless functions cannot keep the SQLite file, so the
portal's database moves to **Turso**, whose free tier needs no card:

1. Sign up at https://turso.tech (GitHub login works).
2. Create a database named `the-bangladesh-times` (nearest region:
   Singapore or Mumbai).
3. Copy its URL (`libsql://…turso.io`) into `TURSO_DATABASE_URL` and
   create a token for `TURSO_AUTH_TOKEN` in the Vercel project.
4. Apply the schema once, from any machine with this repository:
   `TURSO_DATABASE_URL=… TURSO_AUTH_TOKEN=… node deploy/migrate.mjs`
   (re-running is safe — applied migrations are skipped).
5. Check `https://<deployment>/api/health` — it reports
   `"database": "ok"` when the database answers.

Until this is done the site still serves: the front page loads, and
`/sitemap.xml` lists every view (story entries join once the database
is connected and the first refresh has run). Alternatives if Turso is
ever unwanted: any libSQL server, or a `file:` URL on a host with a
disk — Vercel Postgres/Neon would work too but needs the schema
rewritten to the Postgres dialect, so it is not the prepared path.

**Moving the existing stories (optional):** the Muse cache
(`app.db`, ~3,000+ stories) can be copied once with Turso's CLI
(`turso db shell` + `.import`) or by pointing `deploy/migrate.mjs`'s
pattern at a dump; skipping it is fine — the 15-minute refresh rebuilds
the cache from the feeds within a day.

## 5. Scheduled jobs

| Job | Muse runtime (`space.json`) | Vercel |
| --- | --- | --- |
| Feed refresh | `refreshFeed`, every 15 minutes | External scheduler → `GET /api/cron/refresh-feed` every 15 minutes (see below) |
| Morning Briefing | `sendMorningBriefing`, daily 07:00 Asia/Dhaka | `vercel.json` cron `0 1 * * *` → `GET /api/cron/morning-briefing` (01:00 UTC = 07:00 in Dhaka, UTC+6 year-round) |

Both endpoints require the `CRON_SECRET` bearer header and simply hand
the job to `ACTIONS_ENDPOINT`, so the logic stays in the actions.

**Free-plan reality (verified live during the deployment pass):**
Vercel's Hobby plan rejects any cron that runs more than once a day —
a deployment whose `vercel.json` contains `0 * * * *` fails with
`cron_jobs_limits_reached`. So the 15-minute refresh is **not**
declared in `vercel.json`; instead, on the free plan:

- Point a free external scheduler (e.g. cron-job.org) at
  `https://thebangladeshtimes.asf.run/api/cron/refresh-feed` every
  15 minutes (schedule `*/15 * * * *`), with the header
  `Authorization: Bearer <CRON_SECRET>`. The endpoint is already
  deployed and secret-gated for exactly this. cron-job.org's free
  plan allows a 1-minute minimum interval, so 15 minutes is fine —
  but each execution times out after 30 seconds, so watch the job's
  execution history: a run that takes longer is marked failed even if
  the refresh itself finishes, and 25 consecutive failures
  auto-disable the job.
- If the project is ever upgraded to Pro (not required, not done
  here), the native 15-minute cron is one addition to `vercel.json`:
  `{ "path": "/api/cron/refresh-feed", "schedule": "*/15 * * * *" }`.

The daily briefing cron is within Hobby limits as declared (its
firing time can drift within the hour on Hobby; the action itself
guarantees one send per Dhaka day).

## 6. Custom domain — the exact DNS records for ready.bd

In the Vercel project: **Settings → Domains → Add** →
`thebangladeshtimes.asf.run`. (Already added during the deployment
pass — it sits in the project as *pending verification*.) Because the
`asf.run` apex is managed at ready.bd rather than by this Vercel team,
Vercel first asks for an ownership-verification record, and then the
record that points the subdomain at Vercel. Add **both** in the
**ready.bd** account, in the DNS management for `asf.run`:

| # | Type | Name / Host | Value | TTL |
| --- | --- | --- | --- | --- |
| 1 | `TXT` | `_vercel` | `vc-domain-verify=thebangladeshtimes.asf.run,f131e4cbc03245b21c85` | default (3600) |
| 2 | `CNAME` | `thebangladeshtimes` | `cname.vercel-dns.com` | default (3600) |

Notes:

- Add **only** these two records. Do **not** change the domain's
  nameservers, and do not add A/AAAA records for the subdomain —
  Vercel's CNAME target handles the rest, and HTTPS (Let's Encrypt)
  is issued automatically once the records resolve (usually minutes,
  up to a few hours). The TXT value above is the exact value Vercel
  issued for this project on 2026-12-04; if Vercel ever shows a
  different one in Settings → Domains, use the one it shows.
- If ready.bd's DNS panel refuses a CNAME for this name, use the
  alternative Vercel offers for the domain instead: an **A** record,
  name `thebangladeshtimes`, value `76.76.21.21`. (Use one or the
  other, never both.)
- After DNS is live, set `ACTIONS_ENDPOINT` to
  `https://thebangladeshtimes.asf.run/api/actions` and redeploy.

## 7. The one remaining code step (adapter) — DONE 2026-12-04

Everything above is ready, and the adapter is now wired (commit
"Vercel adapter (§7)"). The three seams were rebound as follows —
the business logic in `server/src/actions.ts` did not change:

1. `ctx.db` → `deploy/db.ts`'s `getDb()` (same Drizzle schema, Turso).
2. `ctx.inference.complete(...)` → an OpenAI-compatible chat call
   using `OPENAI_API_KEY` (same prompts, same Zod response schemas).
3. `sendBriefingEmail` → Resend over plain HTTPS (`fetch` against
   api.resend.com/emails) using the `RESEND_API_KEY` variable, from
   info@thebangladeshtimes.asf.run, with subscribers in BCC exactly
   as now. (Switched 2026-12-05 from the Gmail API; the old `GMAIL_*`
   variables are no longer used by the briefing.)
4. Client transport: point `client/src/api.ts` at `/api/actions`
   (the rewrite already maps `/actions` there) and rebuild the bundle
   with Vite/esbuild in place of the Muse bundler, then commit the
   fresh `client/dist`.

Until step 7 is done, the vercel.app deployment serves the complete
front page, `/sitemap.xml`, `/robots.txt` and `/api/health` for real,
and the story data continues to be served by the Muse deployment —
no reader-facing feature is simulated in the meantime. (Step 7 is
done now: `/api/actions` serves the real actions against Turso.
Translations degrade gracefully without `OPENAI_API_KEY` — stories
serve in their original language — and the Vercel-side briefing
needs `RESEND_API_KEY` before it can send; until then the Muse-side
briefing keeps sending.)

## 7a. Translation provider: OpenRouter (LIVE since 2026-12-05)

OpenRouter is the live translation provider. Vercel Production
holds the OpenRouter key as `OPENAI_API_KEY` (the env NAME did not
change) and `OPENAI_BASE_URL=https://openrouter.ai/api/v1`. The
code default (`api/_ctx.ts`) is the same base URL with model
`baidu/ernie-5.5-flash-preview:free`; `OPENAI_MODEL` still overrides
it, so the model stays env-configurable.

The model was verified free on 2026-12-05 against OpenRouter's live
`GET /api/v1/models`: prompt $0 + completion $0, supports
`response_format` + `structured_outputs`, 1,024,000-token context.
`openai/gpt-oss-20b:free` was NOT in that live list — do not use it.
Free-tier limits apply (20 req/min, 50 req/day on a fresh key;
1,000/day once $10 of credits is bought), so pre-translation will
still throttle under the free tier; the 429 backoff already handles
that. Model history: the flip first used
`nvidia/nemotron-3.5-super-vl:free` (also verified free), but live
it answered ~26s per call and a 2-story translation 504'd at
Vercel's 60s function cap, so the default moved the same day to
the Ernie "flash" model (same JSON support, speed-optimised).
Live verification after the flip: a real `translateArticles`
EN→BN call returned Bangla (see the flip report); `getFeedStatus`
`translatedEn`/`translatedBn` climb from the old starved counts
(158/19) as refreshes run.

Housekeeping: if Vercel still carries the pre-flip
`OPENAI_MODEL=openai/gpt-oss-20b`, the code treats it as unset and
uses the free model — set `OPENAI_MODEL` explicitly to
`baidu/ernie-5.5-flash-preview:free` in Vercel to make that guard
dormant and the live model visible in the dashboard.

## 8. Deploy checklist

1. ✅ Source published to GitHub (`tahsinriyad/the-bangladesh-times`).
2. ✅ Vercel project created from that repository; production
   deployment live at https://the-bangladesh-times-martello-cup.vercel.app
   (front page, `/sitemap.xml`, `/robots.txt`, `/api/health` all
   verified live; Deployment Protection switched off so the public
   can read the site).
3. ✅ `CRON_SECRET`, `SITE_URL`, `NEXT_PUBLIC_SITE_URL` and
   `ACTIONS_ENDPOINT` set in Vercel.
4. ✅ Turso database created; `TURSO_*` variables set in Vercel
   (Production); migrations run (§4) — done 2026-12-04 (all 11 files
   0001–0011 applied).
5. ⬜ Domain added in Vercel ✅ — the owner adds the two §6 DNS
   records (TXT `_vercel` + CNAME `thebangladeshtimes`) at ready.bd.
6. ✅ Adapter step (§7) wired — live story data on Vercel (commit
   "Vercel adapter (§7)", 2026-12-04).

## 9. Admin Panel

Admin panel: reached only at a single unguessable path on the main
domain — same Vercel project (`the-bangladesh-times`, team
MARTELLO-CUP), same bundle; path routing renders the admin app at
that path and the public site everywhere else. The exact path is
shared with the Super Admin privately and is never written in this
repo, never linked from the public site, and never listed in the
sitemap or robots.txt. Never serve it at a public `/admin` path.
Full setup guide: **`ADMIN-SETUP.md`**; build spec:
`ADMIN-PLAN.md`.

No subdomain or DNS step is needed any more (the subdomain
approach was dropped after Vercel verification kept failing).

**First admin:** open the secret path and create the Super Admin (email, username, name, password — no default password
exists). Save the TOTP secret and the 8 recovery codes shown once;
never share the password, TOTP secret, or recovery codes in chat.
Sign-in after that is password + TOTP, with a 60-minute inactivity
auto-logout.

**Environment variables the admin adds** (Production; see
`ADMIN-SETUP.md` §3 for what breaks without each):

| Variable | Purpose |
| --- | --- |
| `RESEND_API_KEY` | Already set for the briefing (§3) — the admin also needs it for forgot-password reset codes and contact replies. Without it, resets return `not_configured` and replies are stored only, never emailed. |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Media upload. Without them uploads fail with an error naming the missing variables (adding media by URL still works). |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Push notifications. Without them a push is stored as `not_configured` and reported as such — never faked as sent. With them set, pushes deliver to readers who allowed notifications (subscriptions in `push_subscriptions`, migration `drizzle/0016_add_push_subscriptions.sql`); the Push page reports the real sent/failed counts. |

GA4 is **not** an env var: the Measurement ID is saved in the admin
itself (**Settings → Analytics**). Without it, Analytics shows the
site's internal view counts only.

**Honest limits:** RSS stories are read-only (the admin can only
flag them hidden/featured/breaking/archived); traffic is internal
counts until GA4 is connected; the Ads page is UI only with no live
ad network and no ad tag is injected on the public site; push is
stored-not-sent without VAPID, and delivers to registered
subscriptions once the keys are set. The admin tables come from migration
`drizzle/0014_admin.sql`, plus `drizzle/0016_add_push_subscriptions.sql`
for push subscriptions, applied by the normal deploy build
command.
