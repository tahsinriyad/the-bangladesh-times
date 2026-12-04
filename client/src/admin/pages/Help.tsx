// Admin — Help (worker B4).
// Reference for admins: how login / 2FA / recovery works, the
// Reporter → Sub Editor → News Editor → Publish workflow, what RSS
// stories can and cannot do, where first-admin setup happens, and who
// to ask for GA4 / push / R2 setup. Static content only — no API
// calls, no secrets. Section names match the sidebar sections in
// components/nav.ts so an admin can find the page being named.

import { Card } from "../components/ui";

const stepCls =
  "flex gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5";
const stepNumCls =
  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#095220] text-xs font-bold text-white";
const listCls = "list-disc space-y-1.5 pl-5 text-sm text-[var(--text)]";
const noteCls =
  "rounded-xl border border-[#09522055] bg-[#e6f2ea] px-4 py-3 text-sm text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]";

export default function HelpPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Help</h1>
      <p className="text-sm text-[var(--dim)]">
        How this admin panel works. If something here does not match what
        you see on screen, ask the Super Admin — the panel may have been
        updated since this page was written.
      </p>

      {/* ------------------------- login, 2FA, recovery ------------------------ */}
      <Card
        title="Login, two-factor authentication & recovery"
        subtitle="Sessions, authenticator codes, recovery codes and forgotten passwords."
      >
        <ol className="space-y-2">
          <li className={stepCls}>
            <span className={stepNumCls}>1</span>
            <p className="text-sm text-[var(--text)]">
              <strong>Log in</strong> with your email or username and
              password on the Login page. A wrong password three times in a
              row is not the end of the world — wait a moment and try
              again, or use the recovery steps below.
            </p>
          </li>
          <li className={stepCls}>
            <span className={stepNumCls}>2</span>
            <p className="text-sm text-[var(--text)]">
              <strong>Two-factor authentication (2FA).</strong> After the
              password, enter the 6-digit code from your authenticator app
              (Google Authenticator, Authy, or similar). The code changes
              every 30 seconds, so enter the one showing right now. If the
              code is rejected, check that your phone&apos;s clock is set
              automatically — a wrong clock makes every code wrong.
            </p>
          </li>
          <li className={stepCls}>
            <span className={stepNumCls}>3</span>
            <p className="text-sm text-[var(--text)]">
              <strong>Lost your phone or authenticator?</strong> Use one
              of the 8 recovery codes you were given at setup. Each code
              works once. If you have used them all, or never saved them,
              only the Super Admin can reset 2FA for your account — ask
              them (see &ldquo;Who to ask&rdquo; below).
            </p>
          </li>
          <li className={stepCls}>
            <span className={stepNumCls}>4</span>
            <p className="text-sm text-[var(--text)]">
              <strong>Forgot your password?</strong> On the Login page,
              choose &ldquo;Forgot password?&rdquo;. A 6-digit reset code is
              emailed to your account address and is valid for 15 minutes.
              Enter the code and your new password (at least 8
              characters). If no email arrives, email password reset is
              probably not configured yet — the page will say so, and the
              Super Admin must reset your password instead.
            </p>
          </li>
        </ol>
        <div className={noteCls}>
          <p className="font-bold">Sessions &amp; safety</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>
              A login lasts up to 30 days. After 60 minutes without any
              activity you are logged out automatically (with a 1-minute
              warning first) — just log in again.
            </li>
            <li>
              Your open sessions are listed under People → Sessions. If
              you see a device you do not recognise, revoke it there.
            </li>
            <li>
              Your login history is under People → Login History. A
              suspended account cannot log in at all.
            </li>
            <li>
              Never share your password, authenticator secret or recovery
              codes with anyone — including other admins.
            </li>
          </ul>
        </div>
      </Card>

      {/* --------------------------- publish workflow -------------------------- */}
      <Card
        title="How a story gets published"
        subtitle="Reporter → Sub Editor → News Editor → Publish. Every step is logged."
      >
        <ol className="space-y-2">
          <li className={stepCls}>
            <span className={stepNumCls}>1</span>
            <p className="text-sm text-[var(--text)]">
              <strong>Reporter writes a draft.</strong> A Reporter creates
              the story in News → New Article and saves it as a{" "}
              <em>Draft</em>. Drafts are not visible on the public site.
              The reporter can also write in Bangla or English and link a
              translated twin of the same story.
            </p>
          </li>
          <li className={stepCls}>
            <span className={stepNumCls}>2</span>
            <p className="text-sm text-[var(--text)]">
              <strong>Sub Editor reviews.</strong> When the draft is
              ready, it moves to <em>Pending</em> review. A Sub Editor
              (Editor role) checks facts, language and the headline, fixes
              what is wrong, and either sends it back to the reporter or
              approves it. Internal notes on the story (News → Revisions)
              are for the newsroom only — readers never see them.
            </p>
          </li>
          <li className={stepCls}>
            <span className={stepNumCls}>3</span>
            <p className="text-sm text-[var(--text)]">
              <strong>News Editor approves &amp; publishes.</strong> An
              approved story (<em>Approved</em>) is published by the News
              Editor from News → All News, or scheduled for a later time (
              <em>Scheduled</em>). Publishing makes it live on the public
              site immediately.
            </p>
          </li>
          <li className={stepCls}>
            <span className={stepNumCls}>4</span>
            <p className="text-sm text-[var(--text)]">
              <strong>After publishing.</strong> A published story can
              still be edited — every change is saved as a revision (News
              → Revisions), so an older version can be restored. A story
              can also be <em>Archived</em> (kept but off the site) or
              moved to <em>Trash</em>. Who did what is recorded in People
              → Audit Logs.
            </p>
          </li>
        </ol>
        <p className="mt-3 text-sm text-[var(--dim)]">
          Roles in short: <strong>Reporter</strong> writes;{" "}
          <strong>Editor</strong> reviews and publishes;{" "}
          <strong>Moderator</strong> handles reader comments;{" "}
          <strong>Admin</strong> manages the site and users;{" "}
          <strong>Super Admin</strong> can do everything, including
          creating and suspending accounts. A Super Admin can also give
          any user extra permissions (People → Users).
        </p>
      </Card>

      {/* ------------------------------ RSS stories ---------------------------- */}
      <Card
        title="RSS stories: what you can and cannot do"
        subtitle="Stories pulled automatically from other publishers' feeds."
      >
        <div className="space-y-3">
          <div>
            <p className="mb-1 text-sm font-bold text-[var(--text)]">
              You CAN do this:
            </p>
            <ul className={listCls}>
              <li>
                Mark an RSS story <strong>Featured</strong> or{" "}
                <strong>Breaking</strong> so it is highlighted on the
                site.
              </li>
              <li>
                <strong>Hide</strong> an RSS story so it no longer
                appears on the public site.
              </li>
              <li>
                <strong>Archive</strong> an RSS story to take it out of
                the live feed.
              </li>
              <li>
                Search, filter and read RSS stories in News → All News.
              </li>
            </ul>
          </div>
          <div>
            <p className="mb-1 text-sm font-bold text-[var(--text)]">
              You CANNOT do this:
            </p>
            <ul className={listCls}>
              <li>
                Edit an RSS story&apos;s title, text, images or link —
                it belongs to the original publisher and is{" "}
                <strong>read-only</strong> here. If a story is wrong,
                hide it and publish your own original story instead.
              </li>
              <li>
                Delete an RSS story from the feed — only hide or archive
                it.
              </li>
              <li>
                Change which feeds are pulled in from this panel — feed
                sources are a site setting, ask the Super Admin.
              </li>
            </ul>
          </div>
          <p className="text-sm text-[var(--dim)]">
            Original stories (written in this panel) are fully editable:
            title, body, images, category, tags, SEO and scheduling.
          </p>
        </div>
      </Card>

      {/* --------------------------- first-admin setup ------------------------- */}
      <Card
        title="First-admin setup"
        subtitle="Only needed once, when the panel has no admin at all."
      >
        <ul className={listCls}>
          <li>
            When the admin panel has <strong>no users yet</strong>, the
            Setup page creates the very first account — the Super Admin.
            It asks for an email, username, name and password.
          </li>
          <li>
            Right after creating it, the page shows the{" "}
            <strong>TOTP secret</strong> (add it to your authenticator
            app) and <strong>8 recovery codes</strong>. They are shown{" "}
            <strong>only once</strong> — save them somewhere safe
            immediately. There is no way to see them again later.
          </li>
          <li>
            Once that first admin exists, the Setup page stops working —
            it will tell you setup is already done. New accounts are
            created by a Super Admin under People → Users.
          </li>
          <li>
            There is <strong>no default password</strong> anywhere. If
            nobody can log in and setup is already done, the Super Admin
            must reset the account — or the site owner must fix it on the
            server.
          </li>
        </ul>
      </Card>

      {/* ------------------------------ who to ask ----------------------------- */}
      <Card
        title="Who to ask: GA4, push notifications & file storage (R2)"
        subtitle="These need server or account setup that this panel cannot do by itself."
      >
        <ul className={listCls}>
          <li>
            <strong>Google Analytics (GA4):</strong> the GA4 measurement
            ID is entered under System → Settings. If the dashboard says
            &ldquo;GA4 not connected&rdquo;, the ID has not been entered
            yet — ask the <strong>Super Admin</strong> to add it in
            Settings. The traffic charts in the dashboard work without
            GA4 (they use the site&apos;s own view counts).
          </li>
          <li>
            <strong>Push notifications:</strong> sending push needs
            VAPID keys (<code>VAPID_PUBLIC_KEY</code> and{" "}
            <code>VAPID_PRIVATE_KEY</code>) set as environment variables
            on the server. Without them, notifications are saved but
            marked &ldquo;not configured&rdquo; and are not sent. Only
            the <strong>site owner / server admin</strong> can add those
            keys — ask them, and mention the two exact key names.
          </li>
          <li>
            <strong>File storage (Cloudflare R2):</strong> media uploads
            go to Cloudflare R2 when it is configured (
            <code>R2_ACCOUNT_ID</code>, <code>R2_ACCESS_KEY_ID</code>,{" "}
            <code>R2_SECRET_ACCESS_KEY</code>, <code>R2_BUCKET</code>).
            If uploads fail with a message naming missing variables,
            R2 is not set up yet — ask the{" "}
            <strong>site owner / server admin</strong> to configure it.
            Until then, media can still be added by URL in Content →
            Media.
          </li>
          <li>
            <strong>Email (password reset &amp; newsletter):</strong>{" "}
            reset codes and the daily briefing are sent through Resend.
            If emails never arrive, ask the{" "}
            <strong>site owner / server admin</strong> whether Resend is
            configured on the server.
          </li>
          <li>
            <strong>Anything else</strong> — a bug, a page that will not
            load, or a permission you think you should have — tell the{" "}
            <strong>Super Admin</strong> first, with a screenshot and
            the exact error message if there is one. They can check
            System → System Health and People → Audit Logs to see what
            happened.
          </li>
        </ul>
      </Card>
    </div>
  );
}
