# Admin Panel — Build Spec (The Bangladesh Times)

Live target: `admin.thebangladeshtimes.asf.run` (Vercel project
`the-bangladesh-times`, team MARTELLO-CUP). The public site stays at
`thebangladeshtimes.asf.run` untouched.

## Deployment / routing (BLOCKED steps — do not retry, parent handles)

- `addProjectDomain` via the Vercel connector returns
  "no reviewed permission binding", so the subdomain could NOT be added
  to the Vercel project from here. It must be added in Vercel
  (project the-bangladesh-times → Settings → Domains →
  `admin.thebangladeshtimes.asf.run`) or via a browser task.
- DNS at ready.bd still needs: CNAME host `admin` →
  `cname.vercel-dns.com` (the same target as the main domain), plus any
  TXT verification record Vercel shows when the domain is added.
- Until those two steps are done, the subdomain will not resolve.
  Verify the admin UI locally instead (serve `client/dist` and request
  with `Host: admin.thebangladeshtimes.asf.run`).
- Do NOT serve the admin at the public `/admin` path.

## Host routing

- Same bundle, same Vercel project serves both hosts.
- `client/src/main.tsx`: if `location.hostname` is
  `admin.thebangladeshtimes.asf.run`, starts with `admin.`, or is
  `localhost`/`127.0.0.1` with `?admin=1`, render `AdminApp`;
  otherwise render the public `App`. Nothing else on the public site
  changes.

## Auth (server/src/admin-auth.ts, new file)

- Passwords: `scryptSync` (node:crypto) with a random 16-byte salt,
  stored as `salt:hash`. No password ever in code, logs, or chat.
- Sessions: 32 random bytes, hex token; only the SHA-256 hash is
  stored in `admin_sessions`. Token lives in the admin client's
  localStorage (`tbt-admin-token`) and is passed as `token` in every
  admin action's args. Sessions expire after 30 days; inactivity
  auto-logout after 60 minutes is enforced client-side (last activity
  timestamp) and by `last_seen_at` on the server.
- TOTP: RFC 6238, base32 secret, HMAC-SHA1, 30-second step, ±1 window.
  `otpauth://` URL + manual secret shown at setup; recovery codes are
  8 codes, stored hashed, shown once.
- First admin: only when `admin_users` is empty, `adminSetup` creates
  the Super Admin (email, username, name, password) and returns the
  TOTP secret + recovery codes once. No default password anywhere.
- Forgot password: `adminForgotPassword` sends a 6-digit reset code by
  Resend (via `ctx.executePrivileged("sendBriefingEmail", …)`) when
  Resend is configured; when it is not configured it returns a clear
  `not_configured` error. `adminResetPassword` checks the code (stored
  hashed, 15-minute expiry) and sets the new password.
- Guard: every admin action calls `requireAdmin(ctx, token, permission?)`.
  Roles: `super_admin`, `admin`, `editor`, `reporter`, `moderator`.
  Permission keys (checked in order: role default, then the user's
  `permissions` JSON override): `news.*`, `users.*`, `comments.*`,
  `newsletter.*`, `ads.*`, `media.*`, `settings.*`, `seo.*`,
  `backup.*`. Suspended users are rejected. Every mutating admin action
  writes one row to `admin_audit_logs`.

## Database (server/src/schema.ts — append; drizzle/0014_admin.sql)

New tables: `admin_users`, `admin_sessions`, `admin_login_history`,
`admin_audit_logs`, `original_articles`, `article_revisions`,
`article_overrides` (RSS flags: hidden/featured/breaking/archived per
RSS article id), `categories`, `tags`, `original_article_tags`,
`site_pages`, `menus`, `media_items`, `ads`, `push_notifications`,
`admin_settings` (key/value), `story_assignments`, `story_notes`,
`password_resets`.
Alters: `story_comments` add `status` TEXT DEFAULT 'visible';
`contact_messages` add `status` TEXT DEFAULT 'new' and `replied_at`
INTEGER NULL. Migration file must be idempotent-safe plain SQL with
`--> statement-breakpoint` separators like the existing files, and
must NOT touch existing rows.

## Admin actions (server/src/admin-actions.ts, new file)

Export `adminActions: Record<string, PortalActionDef>`. The
coordinator merges it into `Actions` in `server/src/actions.ts`.
Use zod request/response schemas exactly like the existing actions.
All actions take `{ token: string }` first, except
`adminSetupStatus`, `adminSetup`, `adminLogin`, `adminVerifyTotp`,
`adminForgotPassword`, `adminResetPassword`.
Full list (implement all; return honest errors, never fake data):
auth: adminSetupStatus, adminSetup, adminLogin, adminVerifyTotp,
adminLogout, adminMe, adminChangePassword, adminSetupTotp,
adminEnableTotp, adminRegenerateRecoveryCodes, adminForgotPassword,
adminResetPassword, adminListSessions, adminRevokeSession,
adminLoginHistory.
dashboard: adminDashboard (counts, popular by views, recent activity
from audit logs, traffic by day from `articles.views` + `read_history`
— internal counts only; `ga4Configured` boolean from settings).
news: adminListArticles (kind all|rss|original, status, search,
section, page), adminGetArticle, adminCreateOriginal,
adminUpdateOriginal, adminDeleteOriginal (soft delete),
adminRestoreOriginal, adminBulkOriginal (publish|archive|trash|
approve), adminSetArticleFlag (RSS overrides), adminListRevisions,
adminAssignStory, adminListAssignments, adminInternalNotes
(get/save), adminReporterStats.
bilingual: covered by original articles (`language`, `linked_id`).
categories/content: adminListCategories, adminSaveCategory,
adminDeleteCategory, adminListTags, adminSaveTag, adminDeleteTag,
adminListPages, adminSavePage, adminListMenus, adminSaveMenu,
adminGetHomepage, adminSaveHomepage (settings keys).
users: adminListUsers, adminCreateUser, adminUpdateUser,
adminSuspendUser, adminActivityLogs, adminAuditLogs.
media: adminListMedia, adminSaveMedia (URL), adminDeleteMedia,
adminUploadMedia (base64 ≤ 5 MB; if R2 env vars
`R2_ACCOUNT_ID`/`R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`/
`R2_BUCKET` are present, PUT to R2 via S3 SigV4 in
`server/src/r2.ts`; otherwise return a clear error naming the missing
env vars — never store uploads in the repo or ephemeral disk).
ads: adminListAds, adminSaveAd, adminDeleteAd, adminAdStats (internal
counters only; NO ad tag is ever injected on the public site).
seo/analytics: adminGetSeo, adminSaveSeo (original articles only),
adminSitemapStatus, adminAnalytics (internal views/top sources +
`ga4Configured` + GA4 slot in settings).
reader/comms: adminListComments, adminModerateComment
(approve|hide|delete), adminListContacts, adminReplyContact (store
reply; send via Resend when configured, else store-only and say so),
adminListSubscribers, adminAddSubscriber, adminRemoveSubscriber,
adminSendBriefingNow (compose from current top stories with logo +
images + own-site links, send via executePrivileged to all
subscribers; respects the once-a-day claim? No — this is an explicit
admin send, so it sends once per call and logs it in
`briefing_sends` only if it is the day's first send).
push: adminListPush, adminSavePush, adminSendPush (if
`VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` env vars are absent, store the
notification as `not_configured` and return the exact env vars still
needed — do not fake a send).
settings: adminGetSettings, adminSaveSettings (site name, logo,
favicon, social links, contact info, GA4 id, maintenance mode),
adminSystemHealth, adminBackup (JSON export of admin tables,
excluding password hashes, TOTP secrets, recovery codes),
adminRestore (validated import of originals/categories/tags/pages/
menus/media/ads/settings only), adminSetMaintenance.
public: getSiteSettings (no token; returns site name + maintenance
mode only) — the public App reads it on load and shows a maintenance
notice when on.

## Public-site integration (minimal, safe)

- `listArticles` (existing handler): exclude RSS articles with an
  override `hidden`/`archived`; include published original articles
  (status `published`, `scheduled_at` null or past), ordered with the
  RSS rows by `published_at`; featured overrides sort first within
  their section. Do not change the response shape.
- `getSiteSettings` is the only new public action. The public App
  fetches it once on load; maintenance mode only swaps the front page
  for a short maintenance notice. No other public behaviour changes:
  no GTM/Monetag/cron/favicon/SEO/share/save/footer/comments/
  reactions/briefing changes.

## Client (client/src/admin/)

- `AdminApp.tsx` + `adminApi.ts` (typed wrapper over the existing
  `./api` proxy — admin actions are in the same `Actions` object, so
  `api.adminLogin(...)` etc. just work).
- Pages (one file per page, all under `client/src/admin/pages/`):
  Login, Setup, Totp, Forgot, Dashboard, NewsList, NewsEditor,
  Revisions, Categories, Tags, Pages, Menus, Homepage, Media,
  Users, Roles, Sessions, LoginHistory, Comments, Contacts,
  Newsletter, Ads, Seo, Analytics, Push, Settings, Backup, Health,
  AuditLogs, ActivityLogs.
- Shell: sidebar navigation for all sections, top bar with global
  search (searches news, users, comments, pages), dark/light toggle
  (own `admin-theme` localStorage key), Bangla/English interface
  toggle (own `admin-lang` key, default Bangla), responsive
  (sidebar collapses to a top menu on mobile), 60-minute inactivity
  auto-logout with a 1-minute warning.
- Style: reuse the portal's Tailwind classes and green (#095220) /
  red theme from `client/src/App.tsx`; no new dependencies.
- No passwords or tokens in logs, URLs, or localStorage other than the
  session token key above.

## Rules for every worker

- Do NOT commit, push, or deploy. Do NOT touch files owned by another
  worker (see below). Do NOT add dependencies. Do NOT put any secret
  in code or files. Typecheck your own files with
  `bun x tsc --noEmit -p client/tsconfig.json` /
  `bun x tsc --noEmit -p server/tsconfig.json` and report errors in
  your files; the whole-project typecheck may fail on other workers'
  in-flight files — say so, do not "fix" their files.
- File ownership:
  A (backend): `server/src/schema.ts`, `drizzle/0014_admin.sql`,
  `server/src/admin-auth.ts`, `server/src/admin-actions.ts`,
  `server/src/r2.ts`, `server/src/actions.ts` (listArticles +
  getSiteSettings + Actions merge ONLY), `client/src/main.tsx`
  (host routing ONLY).
  B (shell+dashboard): `client/src/admin/AdminApp.tsx`,
  `client/src/admin/adminApi.ts`, `client/src/admin/pages/Login.tsx`,
  `Setup.tsx`, `Totp.tsx`, `Forgot.tsx`, `Dashboard.tsx`,
  `client/src/admin/components/*` (shared shell bits).
  C (news/content): `client/src/admin/pages/NewsList.tsx`,
  `NewsEditor.tsx`, `Revisions.tsx`, `Categories.tsx`, `Tags.tsx`,
  `Pages.tsx`, `Menus.tsx`, `Homepage.tsx`, `Media.tsx`, `Seo.tsx`,
  `Analytics.tsx`.
  D (ops): `client/src/admin/pages/Users.tsx`, `Roles.tsx`,
  `Sessions.tsx`, `LoginHistory.tsx`, `Comments.tsx`, `Contacts.tsx`,
  `Newsletter.tsx`, `Ads.tsx`, `Push.tsx`, `Settings.tsx`,
  `Backup.tsx`, `Health.tsx`, `AuditLogs.tsx`, `ActivityLogs.tsx`.
- If a requirement cannot be done as specified, implement the honest
  nearest version and list it in your report as a gap — never fake it.
