# The Bangladesh Times

An online news portal bringing the day's reporting from more than fifty
publishers — the BBC, Al Jazeera, The New York Times, The Guardian,
Prothom Alo, the Dhaka Tribune, The Daily Star and BBC Bangla among
them — together in one calm, readable front page, in ten languages.

**Live domain:** https://thebangladeshtimes.asf.run/

## What it does

- Front page, sections (World, Bangladesh, Opinion, Business,
  Technology, Sports, Entertainment, Health, Science, বাংলা), a live
  blog, search with publisher/topic filters, an in-app reader with the
  full story text, bookmarks, reading history, Most Read and Today's
  Top 5, Photo of the Day, a date archive, and a markets ticker.
- Stories are gathered server-side from the publishers' own public RSS
  feeds every hour, deduplicated by URL and cached (up to 50,000
  stories); headlines and summaries are translated on demand and
  cached, so the whole page reads in the reader's language.
- *The Morning Briefing* — a daily 07:00 (Asia/Dhaka) email of the
  most-read stories, weather and prayer times — goes to newsletter
  subscribers.
- Full SEO surface: per-view and per-story titles/descriptions,
  canonical URLs and hreflang alternates for ten languages on the
  canonical domain, a live-generated sitemap with Google News data,
  robots.txt, and NewsArticle structured data crediting each publisher.

## Repository layout

| Path | What it is |
| --- | --- |
| `client/` | React front page (TypeScript, Tailwind). `client/dist/` holds the built static site that Vercel serves. |
| `server/src/actions.ts` | The portal's server actions (feed refresh, listings, reader, translations, newsletter, sitemap…). |
| `server/src/schema.ts` | Drizzle SQLite-dialect schema — the portable data model. |
| `drizzle/` | The SQL migrations, in order. They apply unchanged to any libSQL/SQLite database. |
| `api/` | Vercel serverless functions: `/api/actions`, `/api/sitemap`, `/api/robots`, `/api/health`, and the two cron endpoints under `api/cron/`. Environment-based configuration for the deployment (site origin, database, secrets) lives in `api/_lib.ts`, `deploy/db.ts` and `.env.example`. |
| `deploy/` | The portable database factory (`db.ts`, Turso/libSQL) and the migration runner (`migrate.mjs`). |
| `vercel.json` | Vercel project configuration: static output, rewrites for `/sitemap.xml`, `/robots.txt` and `/actions`, cron schedules, function limits, headers. |
| `DEPLOY-VERCEL.md` | The complete deployment runbook. |

## Deployment

The portal deploys to **Vercel** from this repository, with the custom
domain **thebangladeshtimes.asf.run**. See **DEPLOY-VERCEL.md** for the
exact project settings, environment variables, database setup (free
Turso), cron behaviour, and the DNS records to add at ready.bd.

## Local development (Muse runtime)

Inside Muse the portal runs on the artifact runtime: `app.db` is the
local SQLite cache, actions run through `@hatch/space-sdk`, and the
schedules in `space.json` drive the hourly refresh and the daily
briefing. None of that is needed on Vercel — `DEPLOY-VERCEL.md` maps
every runtime piece to its Vercel equivalent.
