# Admin Panel — Setup Guide (The Bangladesh Times)

Live admin URL: **https://admin.thebangladeshtimes.asf.run**
Vercel project: **the-bangladesh-times** (team **MARTELLO-CUP**) — the same
project that serves the public site at
`https://thebangladeshtimes.asf.run`. The public site is untouched by
the admin panel, and the admin is **not** served at a public `/admin`
path.

Full build spec: `ADMIN-PLAN.md`. Deployment runbook:
`DEPLOY-VERCEL.md` (§9 is the short admin summary).

---

## 1. Before setup: subdomain + DNS (still needed)

The admin panel is served by host routing: the same bundle and the
same Vercel project serve both hosts. `client/src/main.tsx` renders
the admin app when the hostname is
`admin.thebangladeshtimes.asf.run` (or starts with `admin.`), and the
public site otherwise. Until the two steps below are done, the
subdomain will not resolve — there is nothing to open yet.

> **Blocked step, do not retry from here:** adding the domain through
> the Vercel connector returns "no reviewed permission binding", so it
> must be added in the Vercel dashboard (or via a browser task).
> The parent handles this.

1. **Vercel:** project `the-bangladesh-times` → **Settings → Domains
   → Add** → `admin.thebangladeshtimes.asf.run`.
2. **ready.bd** (DNS for `asf.run`): add a **CNAME**, host `admin` →
   `cname.vercel-dns.com` (the same target as the main domain).
3. **Verification TXT:** when the domain is added, Vercel may show a
   TXT verification record (the same `_vercel` host pattern as the
   main domain in `DEPLOY-VERCEL.md` §6). Add exactly the value
   Vercel shows — if it shows a different value from any earlier
   record, use the one it shows.
4. Wait for DNS to resolve (usually minutes, up to a few hours).
   HTTPS is issued automatically by Vercel once the records resolve.
   Do **not** change the domain's nameservers, and do not add
   A/AAAA records for this subdomain — the CNAME handles it.

Until DNS is live, verify the admin UI locally instead: serve
`client/dist` and request it with the header
`Host: admin.thebangladeshtimes.asf.run` (or open it on localhost
with `?admin=1`).

---

## 2. Creating the first (Super Admin) account

There is **no default password anywhere**. The setup page appears
only when no admin user exists yet (`admin_users` is empty); once
the first admin is created, the setup route stops working.

1. Open **https://admin.thebangladeshtimes.asf.run**.
2. The setup page asks for: **email, username, name, and password**.
   Choose a strong password — it is hashed with scrypt (random
   16-byte salt, stored as `salt:hash`) and is never written to code,
   logs, or chat.
3. Submit. The server creates the **Super Admin** and returns, **once
   only**:
   - the **TOTP secret** (shown as an `otpauth://` QR code and as a
     manual base32 secret), and
   - **8 recovery codes**.
4. **Save both immediately, before doing anything else:**
   - Scan the QR code (or type the manual secret) into an
     authenticator app (e.g. Google Authenticator, Authy, 1Password),
     then enter a 6-digit code from the app to confirm TOTP works.
   - Copy the 8 recovery codes into a safe offline place (password
     manager or printed note). They are stored hashed on the server
     and **shown once — they cannot be shown again**. Each code works
     once, for signing in when the authenticator app is unavailable.
5. **Never share the password, the TOTP secret, or the recovery
   codes in chat, email, or screenshots.** Anyone with them can sign
   in as Super Admin. If they are ever exposed, sign in, go to
   **Settings → Security**, regenerate the recovery codes and set up
   TOTP again.

After setup, sign-in is: **password + 6-digit TOTP code** (30-second
step, ±1 window). Sessions last 30 days; after **60 minutes of
inactivity** the admin signs out automatically (with a 1-minute
warning). The session token lives only in the browser's localStorage
under the key `tbt-admin-token` — no password or token is ever put in
a URL or a log.

**Forgot password:** on the login page, request a reset — a 6-digit
code is emailed (see §3, `RESEND_API_KEY`) and expires after
15 minutes. Without Resend configured, the reset request returns a
clear `not_configured` error instead of pretending to send.

**Adding more people:** the Super Admin creates further users from
**Users** (roles: `super_admin`, `admin`, `editor`, `reporter`,
`moderator`, each with permission keys such as `news.*`, `users.*`,
`comments.*`, `newsletter.*`, `ads.*`, `media.*`, `settings.*`,
`seo.*`, `backup.*`; a per-user permissions override beats the role
default). Suspended users cannot sign in. Every mutating admin
action is written to the audit log (**Audit Logs** page).

---

## 3. Environment variables the admin needs

Set these in **Vercel → Project → Settings → Environment
Variables** (Production unless noted). Never commit real values.
The admin shares the project's Turso database — the admin tables
(`admin_users`, `admin_sessions`, `admin_audit_logs`, …) come from
migration `drizzle/0014_admin.sql`, applied by the normal deploy
build command (`deploy/migrate.mjs`). If that migration has not
been applied, admin sign-in and every admin action fail.

| Variable | What breaks without it |
| --- | --- |
| `RESEND_API_KEY` | **Forgot password:** the reset code is never sent — the request returns `not_configured`. **Contact replies:** the reply is stored in the admin only and the visitor gets no email (the UI says so). **Morning Briefing:** the Vercel-side briefing cannot send, and **Send Briefing Now** in the admin cannot send either. (Already set for the briefing — see `DEPLOY-VERCEL.md` §3; confirm it is set for **Production**.) |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | **Media upload fails.** The upload action returns a clear error naming the missing variables. Uploads are never stored in the repo or on ephemeral disk. Adding media **by URL** still works without R2. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | **Push notifications are never sent.** A push is stored with status `not_configured` and the admin is told exactly which variables are still needed. Nothing is faked as delivered. |
| *(no env var)* GA4 Measurement ID | **Analytics stays internal-only** (see §4). The ID is saved in the admin itself: **Settings → Analytics → GA4 Measurement ID** (`G-…`). It is a setting, not an environment variable. |

Also required by the site as a whole (not admin-specific):
`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` (live data, including all
admin tables), `CRON_SECRET` and `ACTIONS_ENDPOINT` (scheduled
jobs). Without `OPENAI_API_KEY`, translations degrade gracefully —
stories serve in their original language.

---

## 4. Honest limits — what the admin does NOT do

- **RSS stories are read-only.** The admin can flag an RSS story
  (`hidden` / `featured` / `breaking` / `archived` per story — the
  flag is an override, the story itself is never edited), but RSS
  content cannot be rewritten. Full create/edit/publish is only for
  **original articles** written in the admin.
- **Traffic is internal counts until GA4 is connected.** Dashboard
  and Analytics show views from the site's own counters
  (`articles.views` + `read_history`) and a `ga4Configured` flag.
  GA4 figures are only ever viewed in the Google Analytics
  dashboard — the admin never invents GA4 numbers.
- **Ads are UI only — there is no live ad network.** The Ads page
  manages ad slots and shows internal counters only. **No ad tag is
  ever injected on the public site.** (Monetag/AdSense decisions are
  separate and still pending — see the main project notes.)
- **Push is stored, not sent, without VAPID.** See §3: without
  `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`, a push is saved as
  `not_configured` and reported as such.
- **Briefing send from the admin is explicit.** **Send Briefing Now**
  sends once per click to all subscribers (it does not count as the
  day's automatic send for the once-a-day claim).
- **Backups exclude secrets.** A JSON export (**Backup** page) covers
  admin tables but never includes password hashes, TOTP secrets, or
  recovery codes. Restore only imports originals, categories, tags,
  pages, menus, media, ads, and settings — never users or secrets.

---

## 5. Checklist after setup

1. ⬜ Subdomain added in Vercel + CNAME (+ any TXT Vercel shows)
   added at ready.bd; `https://admin.thebangladeshtimes.asf.run`
   loads.
2. ⬜ Super Admin created; TOTP confirmed working; recovery codes
   saved offline.
3. ⬜ `RESEND_API_KEY` set for Production — test **Forgot password**
   on the login page.
4. ⬜ R2 variables set — test one media upload (≤ 5 MB).
5. ⬜ VAPID keys set — or accept that push stays `not_configured`.
6. ⬜ GA4 Measurement ID saved in **Settings** (optional; Analytics
   works on internal counts without it).
7. ⬜ `drizzle/0014_admin.sql` applied on Turso (check
   `https://<deployment>/api/health` reports `"database": "ok"`,
   then sign in).
8. ⬜ Second admin created (optional, recommended) so a lost
   authenticator does not lock out the only Super Admin.
