# The Bangladesh Times — Admin Panel Manual Test Plan

**Scope:** `ADMIN-PLAN.md` — the admin panel served at `admin.thebangladeshtimes.asf.run`
(same Vercel project `the-bangladesh-times`, team MARTELLO-CUP). Same bundle as the
public site; host routing decides which app renders.

**Coverage:** 79 numbered feature checks (**F-01 – F-79**) in 13 sections — one check
per admin action in the plan, plus host routing (`F-78`) and the public maintenance
notice (`F-79`). Every check has exact steps, the expected result, and a pass/fail
box. Security, public-site safety and subdomain checks are included inside the
relevant features (marked in bold where the plan explicitly requires them).

## How to run this plan

1. Work top to bottom. §1 (setup/login) must pass before any other section, because
   every later check needs a logged-in admin session.
2. Do the checks on the **admin host**. Until the subdomain is live (see
   "Blocked / needs user" below), verify locally: serve `client/dist` and request
   with `Host: admin.thebangladeshtimes.asf.run`, or open the public site locally
   with `?admin=1`.
3. Use a **test article / test user / test category** for every create/edit/delete
   check, and delete or restore it at the end of the section. Never test deletes,
   suspends or restores against real production data.
4. For each check tick **Pass** or **Fail** and write the observed result in
   **Notes** (what you saw, URL, time, screenshot name if any). A check is a
   **Fail** if the expected result is not met, if an honest error is missing
   (the action fakes success), or if any password/token/secret appears in a log,
   URL or on screen (other than the one-time setup display).
5. Re-run any failed check after a fix and record the re-test date.

## Legend

- **☐ Pass / ☐ Fail** — tick one per check.
- **[needs user]** — the check cannot be completed by the tester alone; it needs
  an action only the site owner can do (first-admin password, GA4 ID, VAPID keys,
  R2 credentials, Resend). Record what was asked for and the date.
- **[blocked]** — depends on a step the parent handles (Vercel domain add /
  ready.bd DNS). Do not retry it here; verify locally instead and note that.

## Blocked / needs-user items (read before starting)

| # | Item | Status |
|---|------|--------|
| B1 | Add `admin.thebangladeshtimes.asf.run` to the Vercel project (Settings → Domains) | **[blocked]** — parent handles; `addProjectDomain` returned "no reviewed permission binding" |
| B2 | ready.bd DNS: CNAME host `admin` → `cname.vercel-dns.com`, plus any TXT record Vercel shows | **[blocked]** — parent handles |
| B3 | First-admin password (chosen by the owner at first setup) | **[needs user]** |
| B4 | GA4 measurement ID (for `ga4Configured` = true) | **[needs user]** |
| B5 | VAPID public/private keys (push sending) | **[needs user]** |
| B6 | R2 env vars `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET` (media upload) | **[needs user]** |
| B7 | Resend configured (forgot-password email, contact replies, briefing send) | **[needs user]** — if absent, the actions must return the clear `not_configured` / store-only message instead of faking a send |

## Test environment (fill in before starting)

- Tester: _______________  Date: _______________
- Admin URL tested: ☐ `https://admin.thebangladeshtimes.asf.run`  ☐ local `?admin=1`  ☐ local `Host:` header
- Browser/device: _______________
- Build/commit tested: _______________

---

## §1 — Login, Setup & Security

*Pages: `Setup.tsx`, `Login.tsx`, `Totp.tsx`, `Forgot.tsx`, `Sessions.tsx`,
`LoginHistory.tsx`. Server: `server/src/admin-auth.ts`, auth actions in
`server/src/admin-actions.ts`.*

### F-01 — adminSetupStatus (setup required only when no admin exists)

- **Steps:** 1. On a fresh database (no rows in `admin_users`), open the admin
  login page. 2. Call/check `adminSetupStatus`. 3. After the first admin is
  created, check `adminSetupStatus` again.
- **Expected:** (1–2) Setup is offered / status says setup is required.
  (3) Setup is no longer offered — status says an admin already exists and the
  setup route refuses to create a second Super Admin.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-02 — adminSetup creates the first Super Admin **[needs user]**

- **Steps:** 1. On the setup page enter email, username, name and a password
  **chosen by the owner** (never a default password, never written in chat or
  code). 2. Submit. 3. Try to run setup a second time.
- **Expected:** First setup succeeds and creates exactly one Super Admin.
  The TOTP secret and 8 recovery codes are shown **once** on screen. The second
  setup attempt is rejected. No password appears in any log.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-03 — adminLogin (correct credentials) — **wrong password rejected**

- **Steps:** 1. Log in with the correct email/username + password.
  2. Log out. 3. Log in with the correct username but a **wrong password**.
  4. Log in with a non-existent username.
- **Expected:** (1) Login proceeds to the TOTP step (no session is created
  yet — password alone is never enough). (3–4) Login is rejected with a generic
  error (no hint about which field was wrong) and no session token is issued.
  The failed attempt appears in login history.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-04 — adminVerifyTotp — **TOTP required; recovery code works**

- **Steps:** 1. Log in with correct password, then enter the current 6-digit
  code from the authenticator app. 2. Log out, log in again with the correct
  password and submit a **wrong** TOTP code. 3. Log out, log in again and submit
  **one unused recovery code** instead of a TOTP code. 4. Try the **same**
  recovery code again.
- **Expected:** (1) A session is created and the dashboard opens.
  (2) Rejected — no session. **Password alone never logs in: TOTP is required.**
  (3) Login succeeds with the recovery code. (4) The used recovery code is
  rejected — each code works once only.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-05 — adminLogout

- **Steps:** 1. While logged in, click Log out. 2. Try to open the dashboard
  URL again. 3. Try calling an admin action with the old token.
- **Expected:** The session ends, the token is removed from localStorage
  (`tbt-admin-token`), the login page shows, and the old token is rejected by
  every admin action.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-06 — adminMe (current session / who am I)

- **Steps:** 1. While logged in, load any admin page and confirm the top bar
  shows the logged-in name/role. 2. Call `adminMe` with the valid token.
  3. Call it with a made-up token.
- **Expected:** (1–2) Returns the current user (name, username, role) and the
  session is accepted. (3) Rejected — invalid/unknown token.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-07 — adminChangePassword

- **Steps:** 1. Change password with the correct current password and a new
  password. 2. Log out and log in with the new password. 3. Try changing the
  password with a **wrong** current password.
- **Expected:** (1–2) Change succeeds and the new password works; the old
  password no longer works. (3) Rejected. The change is written to
  `admin_audit_logs`.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-08 — adminSetupTotp (show otpauth URL + manual secret)

- **Steps:** 1. As a logged-in admin without TOTP yet, open TOTP setup.
  2. Confirm a QR/`otpauth://` URL and a manual base32 secret are shown.
  3. Scan/enter the secret in an authenticator app and confirm the code it
  shows matches the server's expectation (see F-09).
- **Expected:** A fresh secret is generated, the QR/manual secret are shown,
  and TOTP is **not** enforced until F-09 completes. The secret is never
  logged or put in a URL.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-09 — adminEnableTotp (confirm with a live code)

- **Steps:** 1. In TOTP setup, enter the current code from the authenticator
  app and confirm. 2. Log out and log in — TOTP is now asked for. 3. Try
  enabling with a wrong code.
- **Expected:** (1–2) TOTP is enabled only after a correct live code, and
  later logins require it. (3) Wrong code does not enable TOTP.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-10 — adminRegenerateRecoveryCodes

- **Steps:** 1. Regenerate recovery codes. 2. Note the 8 new codes (shown
  once). 3. Try logging in with an **old** recovery code. 4. Log in with a
  **new** recovery code.
- **Expected:** (3) Old codes are all invalid after regeneration.
  (4) A new code works once. The new codes are shown once only and stored
  hashed (never in plain text in the database).
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-11 — adminForgotPassword (6-digit reset code by email) **[needs user]**

- **Steps:** 1. On the login page click "Forgot password" and enter the admin
  email. 2. Check the inbox for a 6-digit code. 3. Repeat the request when
  Resend is **not** configured (if that state can be reproduced).
- **Expected:** (1–2) A 6-digit code arrives by email (Resend) and nothing
  about the account is leaked on screen. (3) The action returns the clear
  `not_configured` error — it does not pretend an email was sent.
  **Needs user:** Resend must be configured for the email to arrive.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-12 — adminResetPassword (code check, 15-minute expiry)

- **Steps:** 1. Request a reset code (F-11). 2. Reset the password with the
  correct code inside 15 minutes. 3. Request a new code and try resetting
  with a **wrong** code. 4. Request a code, wait 15+ minutes, then try it.
  5. Try reusing the code from step 2.
- **Expected:** (2) Password is reset and the new password logs in.
  (3–5) Wrong, expired and already-used codes are all rejected.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-13 — adminListSessions

- **Steps:** 1. Log in from two different browsers/devices (or two sessions).
  2. Open Sessions and list them.
- **Expected:** Every active session is listed (device/browser, created time,
  last seen). The list never shows a token value.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-14 — adminRevokeSession — **session revoke logs out**

- **Steps:** 1. Log in on a second browser/device (session B) and keep it
  logged in. 2. From session A, revoke session B. 3. On device B, try to
  open the dashboard or do any admin action. 4. Revoke your **own** current
  session.
- **Expected:** (3) **The revoked session is logged out immediately** — the
  dashboard refuses to load and the login page shows. (4) You are logged out
  of the current session too.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-15 — adminLoginHistory

- **Steps:** 1. Do one successful login, one failed login (wrong password)
  and one failed TOTP attempt. 2. Open Login History.
- **Expected:** All three attempts are listed with time, result (success /
  failed password / failed TOTP) and source info. No passwords or codes are
  shown in any row.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### §1 extra security checks (run with the features above — all must pass)

- **S-1 Wrong password rejected** — covered in F-03. ☐ Pass ☐ Fail
- **S-2 TOTP required (password alone never creates a session)** — covered in
  F-03/F-04. ☐ Pass ☐ Fail
- **S-3 Recovery code works, once only** — covered in F-04/F-10.
  ☐ Pass ☐ Fail
- **S-4 Session revoke logs out** — covered in F-14. ☐ Pass ☐ Fail
- **S-5 Auto-logout after inactivity** — leave the admin open untouched for
  60 minutes: a warning appears 1 minute before logout, then you are logged
  out and the token no longer works. (If waiting 60 minutes is impractical,
  note the method used, e.g. clock check in code review + short manual wait —
  and mark this Fail until a real 60-minute run is done.) ☐ Pass ☐ Fail
- **S-6 Suspended user rejected** — suspend a test admin (F-49), then try to
  log in as them: rejected. Re-enable afterwards. ☐ Pass ☐ Fail
- **S-7 No default password anywhere** — search the repo/build for a default
  admin password: none exists; setup refuses when an admin already exists
  (F-01/F-02). ☐ Pass ☐ Fail
- **S-8 Every mutating admin action writes one row to `admin_audit_logs`** —
  spot-check after F-07, F-20, F-31, F-47 and F-61. ☐ Pass ☐ Fail

---

## §2 — Dashboard

*Page: `Dashboard.tsx`. Action: `adminDashboard`.*

### F-16 — adminDashboard (counts, popular, recent activity, traffic by day)

- **Steps:** 1. Open the dashboard. 2. Compare the shown counts (articles,
  comments, subscribers, users) with the real database counts. 3. Check the
  "popular by views" list against the highest-viewed articles. 4. Check
  "recent activity" against the latest `admin_audit_logs` rows. 5. Check the
  traffic-by-day chart against internal views (`articles.views` +
  `read_history`). 6. Check the GA4 indicator.
- **Expected:** All counts match the database; popular list is ordered by
  views; recent activity matches the audit log; traffic is internal counts
  only (no invented numbers). `ga4Configured` is **false** until the owner
  adds a GA4 ID in Settings — **[needs user]** for a `true` result.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### Admin shell checks (run once, with §2 — all must pass)

- **SH-1 Sidebar navigation** — every section in the sidebar opens its page;
  no dead link. ☐ Pass ☐ Fail
- **SH-2 Global search (top bar)** — searching finds matching news, users,
  comments and pages. ☐ Pass ☐ Fail
- **SH-3 Dark/light toggle** — switches theme and remembers it
  (`admin-theme` key). ☐ Pass ☐ Fail
- **SH-4 Bangla/English interface toggle** — switches language, default
  Bangla, remembers it (`admin-lang` key). ☐ Pass ☐ Fail
- **SH-5 Responsive** — on a phone-width screen the sidebar collapses to a
  top menu and all pages stay usable. ☐ Pass ☐ Fail
- **SH-6 No secrets on screen** — no password or token is shown in any admin
  page, URL or log; only the session token key `tbt-admin-token` is stored
  in localStorage. ☐ Pass ☐ Fail

---

## §3 — News: Original Articles

*Pages: `NewsList.tsx`, `NewsEditor.tsx`, `Revisions.tsx`. Actions:
`adminListArticles`, `adminGetArticle`, `adminCreateOriginal`,
`adminUpdateOriginal`, `adminDeleteOriginal`, `adminRestoreOriginal`,
`adminBulkOriginal`, `adminListRevisions`.*

### F-17 — adminListArticles (kind / status / search / section / page)

- **Steps:** 1. Open News list. 2. Filter kind = `all`, then `rss`, then
  `original`. 3. Filter by status (draft / published / scheduled / trashed).
  4. Search for a known headline word. 5. Filter by section. 6. Go to page 2.
- **Expected:** Each filter shows only matching articles; search matches
  title/content; pagination works and page 2 shows different articles.
  Counts match the database for each filter.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-18 — adminGetArticle

- **Steps:** 1. Open an existing original article in the editor. 2. Open an
  RSS article (read-only view). 3. Request a non-existent article id.
- **Expected:** (1–2) The full article loads with title, body, section,
  language and status. (3) A clean "not found" error, not a crash or a
  blank page.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-19 — adminCreateOriginal (incl. bilingual `language` / `linked_id`)

- **Steps:** 1. Create an original article in English with title, body,
  section and a featured image. Save as draft. 2. Create its Bangla version
  and link it via `linked_id`. 3. Publish the English one.
- **Expected:** The draft is saved and listed as draft; the Bangla article
  is linked to the English one; the published article appears in the public
  article list (see §13). No field is lost on save.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-20 — adminUpdateOriginal

- **Steps:** 1. Edit the test article's title and body, save. 2. Reload the
  editor and the public article page.
- **Expected:** The new title/body are saved and shown everywhere; nothing
  else about the article changed. The edit is recorded in the audit log and
  a revision is kept (see F-24).
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-21 — adminDeleteOriginal (soft delete)

- **Steps:** 1. Delete (trash) the test article. 2. Check the public site
  list and article page. 3. Check the News list with the "trashed" filter.
- **Expected:** The article disappears from the public site but is **not**
  permanently removed — it appears under "trashed" and can be restored
  (F-22). The database row still exists with a trashed status.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-22 — adminRestoreOriginal

- **Steps:** 1. Restore the article trashed in F-21. 2. Check the public site.
- **Expected:** The article returns to its previous status and is visible on
  the public site again, with its content intact.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-23 — adminBulkOriginal (publish / archive / trash / approve)

- **Steps:** 1. Select 2–3 test drafts and bulk-publish them. 2. Select
  test published articles and bulk-archive them. 3. Bulk-trash, then
  bulk-approve a test article. 4. Try a bulk action with nothing selected.
- **Expected:** Each bulk action applies to **all** selected articles and
  only those; their statuses update in the list and on the public site.
  (4) Nothing happens (or a "select at least one" message) — no error, no
  mass change.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-24 — adminListRevisions

- **Steps:** 1. Edit the same test article three times, saving each time.
  2. Open its Revisions page. 3. Open an older revision.
- **Expected:** All three revisions are listed in order with time and
  author; opening an older revision shows the article text as it was then.
  Revisions are kept in `article_revisions`.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

---

## §4 — News: RSS Flags, Assignments, Notes & Stats

*Actions: `adminSetArticleFlag`, `adminAssignStory`, `adminListAssignments`,
`adminInternalNotes`, `adminReporterStats`.*

### F-25 — adminSetArticleFlag (RSS overrides: hidden / featured / breaking / archived)

- **Steps:** 1. Pick a visible RSS article and flag it `hidden`; check the
  public list. 2. Flag another `featured`; check it sorts first in its
  section. 3. Flag one `breaking`; check the public breaking display.
  4. Flag one `archived`; check it leaves the public list. 5. Clear each
  flag and confirm the article returns to normal.
- **Expected:** Each flag takes effect on the public site exactly as
  described, and clearing the flag restores the article. Overrides are
  stored per RSS article id in `article_overrides`.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-26 — adminAssignStory

- **Steps:** 1. Assign a story (an original draft or a topic) to a reporter
  user with a due note. 2. Check the assignee can see it.
- **Expected:** The assignment is saved in `story_assignments` with story,
  assignee and status, and the assignee sees it in their assignments.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-27 — adminListAssignments

- **Steps:** 1. Create assignments in different states (open / in progress /
  done) for different reporters. 2. Open the assignments list and filter by
  reporter and by status.
- **Expected:** All assignments are listed; filters show only matching rows.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-28 — adminInternalNotes (get / save)

- **Steps:** 1. Open a story and add an internal note ("Check the source
  before publishing"). 2. Save, reload, and read it again. 3. Confirm the
  note is **not** visible on the public article page.
- **Expected:** The note saves and reloads; it never appears on the public
  site. Notes are stored in `story_notes`.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-29 — adminReporterStats

- **Steps:** 1. Open reporter stats. 2. Compare one reporter's counts
  (assigned / published / drafts) with the real database rows for that user.
- **Expected:** Stats match the database; they are internal counts only, no
  invented numbers.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

---

## §5 — Categories, Tags, Pages, Menus & Homepage

*Pages: `Categories.tsx`, `Tags.tsx`, `Pages.tsx`, `Menus.tsx`,
`Homepage.tsx`. Actions: `adminListCategories`, `adminSaveCategory`,
`adminDeleteCategory`, `adminListTags`, `adminSaveTag`, `adminDeleteTag`,
`adminListPages`, `adminSavePage`, `adminListMenus`, `adminSaveMenu`,
`adminGetHomepage`, `adminSaveHomepage`.*

### F-30 — adminListCategories

- **Steps:** 1. Open Categories. 2. Compare the list with the `categories`
  table.
- **Expected:** Every category is listed with name/slug; nothing missing,
  nothing extra.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-31 — adminSaveCategory (create + edit)

- **Steps:** 1. Create a test category "Test Category". 2. Edit its name/slug.
  3. Try saving a category with a slug that already exists.
- **Expected:** (1–2) The category is created/updated and shows in the list.
  (3) Duplicate slug is rejected with a clear error.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-32 — adminDeleteCategory

- **Steps:** 1. Delete the test category from F-31. 2. Try deleting a
  category that has articles in it (if one exists — use a copy, not a real
  category, and stop if the UI blocks it).
- **Expected:** (1) The test category disappears. (2) Either deletion is
  blocked with a clear message, or articles are safely un-categorised —
  no articles are deleted with the category.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-33 — adminListTags

- **Steps:** 1. Open Tags. 2. Compare with the `tags` table.
- **Expected:** Every tag is listed; the list matches the database.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-34 — adminSaveTag (create + edit)

- **Steps:** 1. Create a test tag "test-tag". 2. Rename it. 3. Try a duplicate
  tag name/slug.
- **Expected:** (1–2) Created/renamed and listed. (3) Duplicate rejected
  with a clear error.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-35 — adminDeleteTag

- **Steps:** 1. Delete the test tag. 2. Check an article that had the tag.
- **Expected:** The tag is gone from the list; the article itself is
  untouched (only the tag link is removed).
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-36 — adminListPages

- **Steps:** 1. Open Pages. 2. Compare with the `site_pages` table.
- **Expected:** Every static page (About, Contact, Privacy, etc.) is listed
  with slug and status.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-37 — adminSavePage (create + edit)

- **Steps:** 1. Create a test page "Test Page" with body text. 2. Edit its
  body and save. 3. Open the page on the public site by its slug.
- **Expected:** The page saves and the public URL shows the new content.
  Delete the test page afterwards.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-38 — adminListMenus

- **Steps:** 1. Open Menus. 2. Compare with the `menus` table.
- **Expected:** Menus and their items are listed as stored.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-39 — adminSaveMenu (create + edit + reorder)

- **Steps:** 1. Create/edit a test menu, add an item, reorder items, save.
  2. Check the public site navigation reflects the change (if the menu is
  wired to the header).
- **Expected:** The menu saves with items in the new order; the public nav
  (where applicable) matches.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-40 — adminGetHomepage

- **Steps:** 1. Open Homepage settings. 2. Compare the shown settings
  (featured slots, section order, etc.) with the stored `admin_settings`
  keys.
- **Expected:** The form shows the current saved homepage settings.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-41 — adminSaveHomepage

- **Steps:** 1. Change one homepage setting (e.g. featured article slot or
  section order), save, reload the page. 2. Check the public homepage
  reflects the change.
- **Expected:** The setting persists after reload and the public homepage
  changes accordingly.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

---

## §6 — Media

*Page: `Media.tsx`. Actions: `adminListMedia`, `adminSaveMedia`,
`adminDeleteMedia`, `adminUploadMedia`.*

### F-42 — adminListMedia

- **Steps:** 1. Open Media. 2. Compare with the `media_items` table.
- **Expected:** Every media item is listed with thumbnail/name/URL; the list
  matches the database.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-43 — adminSaveMedia (add by URL)

- **Steps:** 1. Add a media item by pasting an image URL. 2. Use it in a
  test article. 3. Try saving an invalid URL.
- **Expected:** (1–2) The item is saved and usable in the editor.
  (3) Invalid URL is rejected with a clear error.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-44 — adminDeleteMedia

- **Steps:** 1. Delete the test media item from F-43. 2. Confirm it is gone
  from the list.
- **Expected:** The item is removed; no other media is affected.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-45 — adminUploadMedia (base64 ≤ 5 MB → R2) **[needs user]**

- **Steps:** 1. Upload a small test image (under 5 MB). 2. Upload a file
  over 5 MB. 3. Repeat step 1 with the R2 env vars **absent** (if that state
  can be reproduced).
- **Expected:** (1) Upload succeeds and the item appears in Media with an R2
  URL. (2) Oversize file is rejected with a clear error. (3) Without R2 vars
  the action returns a clear error **naming the missing env vars** — it never
  stores the upload in the repo or on ephemeral disk, and never fakes a
  success.
  **Needs user:** R2 env vars `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` /
  `R2_SECRET_ACCESS_KEY` / `R2_BUCKET` must be set for a real upload.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

---

## §7 — Users, Roles, Activity & Audit

*Pages: `Users.tsx`, `Roles.tsx`, `ActivityLogs.tsx`, `AuditLogs.tsx`.
Actions: `adminListUsers`, `adminCreateUser`, `adminUpdateUser`,
`adminSuspendUser`, `adminActivityLogs`, `adminAuditLogs`.*

### F-46 — adminListUsers

- **Steps:** 1. Open Users. 2. Compare with the `admin_users` table
  (names, usernames, roles, statuses).
- **Expected:** Every admin user is listed; roles and statuses match the
  database. Password hashes / TOTP secrets are never shown.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-47 — adminCreateUser

- **Steps:** 1. Create a test user with role `reporter` (email, username,
  name, password). 2. Log in as that user. 3. Try creating a second user
  with the same email or username.
- **Expected:** (1–2) The user is created and can log in (with TOTP setup
  if required). (3) Duplicate email/username is rejected with a clear error.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-48 — adminUpdateUser (role + permissions override)

- **Steps:** 1. Change the test user's role from `reporter` to `editor`.
  2. Give them a `permissions` JSON override that **removes** one permission
  (e.g. `ads.*`). 3. Log in as them and try the removed action. 4. Restore
  their permissions.
- **Expected:** (1) Role change takes effect. (2–3) The override wins over
  the role default — the removed action is denied with a permission error,
  while other actions still work. (4) Access is restored.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-49 — adminSuspendUser

- **Steps:** 1. Suspend the test user. 2. Try to log in as them (see S-6).
  3. Try calling an admin action with their existing token. 4. Unsuspend
  them and confirm login works again.
- **Expected:** (2–3) A suspended user is rejected at login and their
  existing sessions stop working. (4) Unsuspend restores access.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-50 — adminActivityLogs

- **Steps:** 1. As the test user, do a few actions (open pages, edit a
  draft). 2. Open Activity Logs and filter by that user.
- **Expected:** The user's activity is listed in time order with action
  names; the filter shows only that user.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-51 — adminAuditLogs

- **Steps:** 1. Perform one mutating action in each area (edit an article,
  save a category, create a user, save an ad). 2. Open Audit Logs.
  3. Filter by user and by action type.
- **Expected:** One row per mutation, with who / what / when and the target.
  Filters work. No password, token or secret appears in any row.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

---

## §8 — Comments & Contacts

*Pages: `Comments.tsx`, `Contacts.tsx`. Actions: `adminListComments`,
`adminModerateComment`, `adminListContacts`, `adminReplyContact`.*

### F-52 — adminListComments

- **Steps:** 1. Post a test comment on a public article (as a reader).
  2. Open Comments in the admin. 3. Filter by status (visible / hidden).
- **Expected:** The test comment is listed with article, author and time;
  filters show only matching comments.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-53 — adminModerateComment (approve / hide / delete)

- **Steps:** 1. Hide the test comment; check the public article page.
  2. Approve/show it again; check the public page. 3. Delete it; check the
  public page and the admin list.
- **Expected:** (1) Hidden comment disappears from the public page.
  (2) It returns. (3) Deleted comment is gone from both. The `status` field
  on `story_comments` reflects each change.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-54 — adminListContacts

- **Steps:** 1. Send a test message via the public contact form. 2. Open
  Contacts in the admin. 3. Filter by status (new / read / replied).
- **Expected:** The test message is listed as `new` with name, email,
  subject and text; filters work.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-55 — adminReplyContact (store reply; send via Resend when configured) **[needs user]**

- **Steps:** 1. Reply to the test message from F-54. 2. Check the message
  status becomes `replied` with `replied_at` set and the reply text stored.
  3. Check the sender's inbox for the reply. 4. Repeat with Resend
  **not** configured (if reproducible).
- **Expected:** (1–2) Reply is stored and the status updates. (3) The
  sender receives the reply email when Resend is configured. (4) Without
  Resend, the reply is stored-only and the UI says so plainly — it does not
  claim an email was sent.
  **Needs user:** Resend must be configured for the email to arrive.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

---

## §9 — Newsletter & Briefing

*Pages: `Newsletter.tsx` (and `Subscribers.tsx`). Actions:
`adminListSubscribers`, `adminAddSubscriber`, `adminRemoveSubscriber`,
`adminSendBriefingNow`.*

### F-56 — adminListSubscribers

- **Steps:** 1. Sign up a test email via the public newsletter form.
  2. Open Subscribers in the admin. 3. Compare with the subscribers table.
- **Expected:** The test email is listed; the list matches the database.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-57 — adminAddSubscriber

- **Steps:** 1. Add a test email manually in the admin. 2. Try adding the
  same email again. 3. Try adding an invalid email.
- **Expected:** (1) Added and listed. (2) Duplicate is rejected (no double
  entry). (3) Invalid email is rejected with a clear error.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-58 — adminRemoveSubscriber

- **Steps:** 1. Remove the test subscriber from F-57. 2. Confirm it is gone
  from the list and will not receive the next briefing.
- **Expected:** Removed from the list; no briefing is sent to that address
  afterwards.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-59 — adminSendBriefingNow (explicit admin send) **[needs user]**

- **Steps:** 1. With at least one test subscriber, click "Send briefing
  now". 2. Check the test inbox. 3. Check `briefing_sends` for the log row.
  4. Send a second briefing the same day.
- **Expected:** (1–2) A briefing arrives composed from the current top
  stories, with the logo, images and own-site links. (3) The send is logged
  in `briefing_sends` only if it is the day's first send. (4) The second
  send still goes out (this is an explicit admin send, once per call) but is
  **not** double-logged as the day's first send.
  **Needs user:** Resend must be configured for delivery.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

---

## §10 — Ads

*Pages: `Ads.tsx` (and `AdPlacements.tsx`). Actions: `adminListAds`,
`adminSaveAd`, `adminDeleteAd`, `adminAdStats`.*

### F-60 — adminListAds

- **Steps:** 1. Open Ads. 2. Compare with the `ads` table.
- **Expected:** Every ad slot/entry is listed with placement and status;
  the list matches the database.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-61 — adminSaveAd (create + edit)

- **Steps:** 1. Create a test ad (placement, title, image/link or HTML).
  2. Edit it and save. 3. Confirm the change is recorded in the audit log.
- **Expected:** The ad is created/updated and listed; the audit log has a
  row for it.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-62 — adminDeleteAd

- **Steps:** 1. Delete the test ad from F-61. 2. Confirm it is gone from the
  list and no longer renders anywhere.
- **Expected:** Removed from the list; nothing else changes.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-63 — adminAdStats (internal counters only)

- **Steps:** 1. Open Ad stats. 2. Compare the shown counts with the
  internal counters. 3. Confirm the public site has **no** ad tag injected
  by the admin (view the public page source / check for unexpected scripts).
- **Expected:** Stats match the internal counters only. **No ad tag is ever
  injected on the public site by the admin panel.**
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

---

## §11 — SEO, Analytics & Push

*Pages: `Seo.tsx`, `Analytics.tsx`, `Push.tsx`. Actions: `adminGetSeo`,
`adminSaveSeo`, `adminSitemapStatus`, `adminAnalytics`, `adminListPush`,
`adminSavePush`, `adminSendPush`.*

### F-64 — adminGetSeo

- **Steps:** 1. Open SEO for a published original article. 2. Open SEO for
  an RSS article.
- **Expected:** (1) The article's saved SEO fields (title, description,
  etc.) are shown. (2) RSS articles have no editable SEO — the page says so
  (SEO is original-articles only).
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-65 — adminSaveSeo (original articles only)

- **Steps:** 1. Set a custom SEO title/description for a test original
  article and save. 2. Reload and confirm they persisted. 3. Try saving SEO
  for an RSS article.
- **Expected:** (1–2) SEO saves and reloads. (3) Rejected with a clear
  error — RSS articles cannot have SEO saved.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-66 — adminSitemapStatus

- **Steps:** 1. Open the sitemap status view. 2. Publish a new original
  article, then check the status again. 3. Open the public `/sitemap.xml`
  (or equivalent) and confirm the new article is included.
- **Expected:** Status shows the sitemap is current and includes the new
  article; counts match the published article total.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-67 — adminAnalytics (internal views / top sources + GA4) **[needs user]**

- **Steps:** 1. Open Analytics. 2. Compare "top articles by views" and
  "top sources" with the internal counts (`articles.views`,
  `read_history`). 3. Check the GA4 indicator and GA4 settings slot.
- **Expected:** Internal numbers match the database. `ga4Configured` is
  false and the GA4 slot is empty until the owner adds the GA4 ID in
  Settings — **[needs user]** for a `true` result. No analytics data is
  invented.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-68 — adminListPush

- **Steps:** 1. Open Push notifications. 2. Compare the list with the
  `push_notifications` table.
- **Expected:** All saved notifications are listed with status
  (sent / scheduled / `not_configured`).
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-69 — adminSavePush (compose + save)

- **Steps:** 1. Compose a test push notification (title, body, link) and
  save it as a draft. 2. Edit and save again.
- **Expected:** The notification saves with the exact text entered and
  appears in the list as a draft.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-70 — adminSendPush (VAPID required) **[needs user]**

- **Steps:** 1. Send the test notification from F-69. 2. Check delivery on
  a subscribed device/browser. 3. Repeat with the VAPID env vars
  **absent** (if reproducible).
- **Expected:** (1–2) The notification is delivered with the exact title,
  body and link. (3) Without `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` the
  notification is stored as `not_configured` and the action returns the
  **exact env vars still needed** — it does not fake a send.
  **Needs user:** VAPID keys must be set for a real send.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

---

## §12 — Settings, Backup, Health & Maintenance

*Pages: `Settings.tsx`, `Backup.tsx`, `Health.tsx`, `Maintenance.tsx`.
Actions: `adminGetSettings`, `adminSaveSettings`, `adminSystemHealth`,
`adminBackup`, `adminRestore`, `adminSetMaintenance`.*

### F-71 — adminGetSettings

- **Steps:** 1. Open Settings. 2. Compare every shown field (site name,
  logo, favicon, social links, contact info, GA4 id, maintenance mode) with
  the `admin_settings` table.
- **Expected:** The form shows the current saved values for every field.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-72 — adminSaveSettings (site name, logo, favicon, social, contact, GA4) **[needs user]**

- **Steps:** 1. Change the site name to a test value, save, reload.
  2. Change a social link and the contact email, save, reload. 3. Enter the
  GA4 measurement ID, save, and check `ga4Configured` (F-16/F-67).
  4. Revert the test values afterwards.
- **Expected:** (1–2) Every change persists after reload and (where it
  applies) shows on the public site. (3) After the GA4 ID is saved,
  `ga4Configured` becomes true.
  **Needs user:** the GA4 ID itself must come from the owner.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-73 — adminSystemHealth

- **Steps:** 1. Open System Health. 2. Confirm each item (database, RSS
  feed, storage, email/Resend, cron/refresh) reports its real status.
  3. If a service is down, confirm the page says so instead of showing all
  green.
- **Expected:** Statuses are honest — a failing service shows as failing,
  not as healthy. No invented "all OK".
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-74 — adminBackup (JSON export, secrets excluded)

- **Steps:** 1. Run a backup and download the JSON. 2. Open the file and
  search it for password hashes, TOTP secrets and recovery codes.
  3. Confirm the export contains the admin tables (originals, categories,
  tags, pages, menus, media, ads, settings).
- **Expected:** The export downloads and contains the admin tables —
  **and contains no password hashes, TOTP secrets or recovery codes
  anywhere in the file.**
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-75 — adminRestore (validated import)

- **Steps:** 1. Take the backup from F-74. 2. Restore it into a **test**
  database (never restore over production data unannounced). 3. Try
  importing a corrupted/invalid JSON file. 4. Try importing a file that
  contains a password hash field.
- **Expected:** (2) The import restores originals/categories/tags/pages/
  menus/media/ads/settings only, and the data matches the backup.
  (3) Invalid file is rejected with a clear error and nothing is imported.
  (4) Secrets are refused — the import never accepts password hashes,
  TOTP secrets or recovery codes.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-76 — adminSetMaintenance (maintenance mode on/off)

- **Steps:** 1. Turn maintenance mode ON. 2. Open the public homepage (see
  F-79). 3. Turn maintenance mode OFF and reload the public homepage.
- **Expected:** (1–2) Public front page is replaced by the maintenance
  notice while mode is on. (3) The normal homepage returns when mode is off.
  The admin panel itself stays usable while maintenance mode is on.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

---

## §13 — Public-Site Safety & Subdomain Routing

*Public action: `getSiteSettings` (no token). Host routing in
`client/src/main.tsx`.*

### 13A — Public-site safety (run after every other section)

These checks prove the admin panel did not break the public site. Run them
**before** the admin work starts (baseline) and **after** it finishes, and
compare.

- **P-1 Public homepage unchanged** — open `https://thebangladeshtimes.asf.run`
  (and the main sections): layout, masthead/logo, headlines and navigation
  are exactly as before the admin work. ☐ Pass ☐ Fail
- **P-2 No error text** — the public homepage and 3 article pages show no
  error message, stack trace, "undefined", blank section or broken
  component. ☐ Pass ☐ Fail
- **P-3 RSS refresh still works** — wait for (or trigger) the next scheduled
  refresh: new stories from the RSS sources appear in the public list with
  correct timestamps. ☐ Pass ☐ Fail
- **P-4 Comments / reactions still work** — post a test comment and a test
  reaction on a public article: both save and display. ☐ Pass ☐ Fail
- **P-5 Briefing still sends** — the scheduled daily briefing ("The Morning
  Briefing") still goes out to subscribers on schedule. ☐ Pass ☐ Fail
- **P-6 Nothing else changed on the public site** — spot-check: GTM, Monetag,
  cron, favicon, SEO/share/save, footer, dark mode, language switch and
  search all behave as before. ☐ Pass ☐ Fail

### F-77 — getSiteSettings (public, no token — site name + maintenance mode only)

- **Steps:** 1. Without logging in, call `getSiteSettings` (or load the
  public homepage, which calls it once on load). 2. Check the returned
  fields. 3. Try to get any other setting through this action.
- **Expected:** It returns **only** the site name and the maintenance-mode
  flag. No other setting, secret or admin data is exposed, and it works
  without a token.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-78 — Host routing: admin subdomain serves the admin login **[blocked]**

- **Steps:** 1. Open `https://admin.thebangladeshtimes.asf.run`.
  2. Open `https://thebangladeshtimes.asf.run`. 3. Open
  `https://thebangladeshtimes.asf.run/admin` (must **not** serve the admin).
  4. Until B1/B2 are done, repeat the same checks locally with
  `Host: admin.thebangladeshtimes.asf.run` (or `?admin=1` on localhost).
- **Expected:** (1) The admin subdomain serves the **admin login page**.
  (2) The public host serves the **public site**. (3) The public `/admin`
  path never serves the admin — it is not an admin route. A hostname
  starting with `admin.` also renders the admin app; any other host renders
  the public app.
  **Blocked:** live check needs B1 (Vercel domain) + B2 (ready.bd CNAME).
  Verify locally until then and mark this check Fail for the live subdomain
  until B1/B2 are done.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

### F-79 — Maintenance notice on the public site

- **Steps:** 1. Turn maintenance mode ON (F-76). 2. Open the public
  homepage in a logged-out browser. 3. Turn maintenance mode OFF and reload.
- **Expected:** (2) The front page is replaced by a short maintenance notice
  (no articles, no errors). (3) The normal homepage returns.
- **Result:** ☐ Pass ☐ Fail — Notes: _______________

---

## Results summary

| Section | Features | Pass | Fail | Not run |
|---|---|---|---|---|
| §1 Login, Setup & Security | F-01–F-15 (+ S-1–S-8) | | | |
| §2 Dashboard | F-16 (+ SH-1–SH-6) | | | |
| §3 News: Original Articles | F-17–F-24 | | | |
| §4 News: RSS Flags, Assignments, Notes & Stats | F-25–F-29 | | | |
| §5 Categories, Tags, Pages, Menus & Homepage | F-30–F-41 | | | |
| §6 Media | F-42–F-45 | | | |
| §7 Users, Roles, Activity & Audit | F-46–F-51 | | | |
| §8 Comments & Contacts | F-52–F-55 | | | |
| §9 Newsletter & Briefing | F-56–F-59 | | | |
| §10 Ads | F-60–F-63 | | | |
| §11 SEO, Analytics & Push | F-64–F-70 | | | |
| §12 Settings, Backup, Health & Maintenance | F-71–F-76 | | | |
| §13 Public-Site Safety & Subdomain Routing | F-77–F-79 (+ P-1–P-6) | | | |
| **Total** | **F-01–F-79** | | | |

**Sign-off:** Tester _______________ Date _______________
Overall result: ☐ All 79 pass ☐ Pass with open fails (list): _______________

## Cleanup after testing

- [ ] Test articles (draft/published/trashed) deleted or restored to their
      original state.
- [ ] Test category / tag / page / menu / ad / media items deleted.
- [ ] Test admin user unsuspended (or deleted) and test sessions revoked.
- [ ] Test subscriber and test contact message removed.
- [ ] Maintenance mode OFF, site name / social links / GA4 reverted to the
      real values.
- [ ] Any recovery codes or reset codes used in testing are invalidated
      (regenerate recovery codes if a test code was shown).
