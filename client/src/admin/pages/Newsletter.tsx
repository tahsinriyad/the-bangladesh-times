// Admin — Newsletter (worker D).
// Subscriber list with add/remove and per-subscriber topic tags, plus
// "Send Briefing Now" (explicit admin send). Actions are the spec's
// exact names from ADMIN-PLAN.md (server/src/admin-actions.ts, worker A).

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

// The site's real briefing topics (client/src/i18n.ts sections,
// minus "top" — the front page is not a topic). Empty topics means
// the subscriber gets every topic.
const TOPICS = [
  { slug: "world", label: "World" },
  { slug: "bangladesh", label: "Bangladesh" },
  { slug: "opinion", label: "Opinion" },
  { slug: "business", label: "Business" },
  { slug: "technology", label: "Technology" },
  { slug: "sports", label: "Sports" },
  { slug: "entertainment", label: "Entertainment" },
  { slug: "health", label: "Health" },
  { slug: "science", label: "Science & Environment" },
  { slug: "bangla", label: "Bangla" },
] as const;

interface Subscriber {
  id: number;
  email: string;
  topics: string[] | null;
  createdAt: string | number | null;
}

interface ResendStatus {
  keyPresent: boolean;
  sender: string;
  domain: string;
  domainNote: string;
  subscribers: number;
  lastBriefing: {
    dateKey: string;
    recipients: number;
    sentAt: string;
  } | null;
  confirmedAt: string | null;
  checkedAt: string;
}

interface AdminApi {
  adminResendStatus(args: {
    token: string;
  }): Promise<ResendStatus>;
  adminSendResendTest(args: {
    token: string;
  }): Promise<{
    sent: boolean;
    error: string | null;
    confirmedAt: string | null;
  }>;
  adminListSubscribers(args: {
    token: string;
    page?: number;
    limit?: number;
  }): Promise<{ subscribers: Subscriber[]; total: number; page: number }>;
  adminAddSubscriber(args: {
    token: string;
    email: string;
    topics?: string[];
  }): Promise<{ subscriber?: Subscriber; ok?: boolean }>;
  adminRemoveSubscriber(args: {
    token: string;
    id: number;
  }): Promise<{ ok: boolean }>;
  adminSendBriefingNow(args: { token: string }): Promise<{
    sent: boolean;
    recipients: number;
    status?: string;
    /** The server's real failure reason (e.g. RESEND_API_KEY not
     *  set in Vercel) — shown to the admin, never faked. */
    error: string | null;
    topicsHonoured?: boolean;
    groups?: {
      topics: string[];
      recipients: number;
      stories: number;
      skipped: boolean;
    }[];
  }>;
  adminGetBriefingSettings(args: {
    token: string;
  }): Promise<{
    enabled: boolean;
    timeDhaka: string;
    timezone: string;
    cronScheduleUtc: string;
    cronPath: string;
    nextSendAt: string;
    lastBriefing: {
      dateKey: string;
      recipients: number;
      sentAt: string;
    } | null;
    note: string;
  }>;
  adminSaveBriefingSettings(args: {
    token: string;
    enabled: boolean;
  }): Promise<{ enabled: boolean; timeDhaka: string; ok?: boolean }>;
}

const adminApi = api as unknown as AdminApi;

const btnGhost =
  "rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--space-surface-alt)] disabled:opacity-50";
const btnDanger =
  "rounded-lg bg-[#dd080c] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b00609] disabled:opacity-50";
const btnPrimary =
  "rounded-lg bg-[#095220] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a6b2a] disabled:opacity-50";
const cardCls =
  "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm";
const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]";

const PAGE_SIZE = 25;

function getToken(prop?: string): string {
  return prop ?? localStorage.getItem("tbt-admin-token") ?? "";
}

function fmtDate(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function topicLabel(slug: string): string {
  return TOPICS.find((t) => t.slug === slug)?.label ?? slug;
}

export default function NewsletterPage({
  token: tokenProp,
}: {
  token?: string;
}) {
  const token = getToken(tokenProp);
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [sending, setSending] = useState(false);

  const [newEmail, setNewEmail] = useState("");
  const [newTopics, setNewTopics] = useState<string[]>([]);
  const [resend, setResend] = useState<ResendStatus | null>(null);
  const [resendLoading, setResendLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [briefingSettings, setBriefingSettings] = useState<{
    enabled: boolean;
    timeDhaka: string;
    timezone: string;
    cronScheduleUtc: string;
    cronPath: string;
    nextSendAt: string;
    lastBriefing: {
      dateKey: string;
      recipients: number;
      sentAt: string;
    } | null;
    note: string;
  } | null>(null);
  const [briefingSettingsLoading, setBriefingSettingsLoading] =
    useState(true);
  const [togglingBriefing, setTogglingBriefing] = useState(false);

  const loadBriefingSettings = useCallback(async () => {
    setBriefingSettingsLoading(true);
    try {
      const res = await adminApi.adminGetBriefingSettings({ token });
      setBriefingSettings(res);
    } catch {
      setBriefingSettings(null);
    } finally {
      setBriefingSettingsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadBriefingSettings();
  }, [loadBriefingSettings]);

  async function handleToggleBriefing(enabled: boolean) {
    setTogglingBriefing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.adminSaveBriefingSettings({
        token,
        enabled,
      });
      setBriefingSettings((prev) =>
        prev ? { ...prev, enabled: res.enabled } : prev,
      );
      setNotice(
        enabled
          ? "Scheduled Morning Briefing send is ON — the next send goes out at 07:00 Asia/Dhaka."
          : "Scheduled Morning Briefing send is OFF — the daily 07:00 send will not go out. Send Briefing Now still works as a manual send.",
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to save briefing settings.",
      );
    } finally {
      setTogglingBriefing(false);
    }
  }

  const loadResend = useCallback(async () => {
    setResendLoading(true);
    try {
      const res = await adminApi.adminResendStatus({ token });
      setResend(res);
    } catch {
      setResend(null);
    } finally {
      setResendLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadResend();
  }, [loadResend]);

  async function handleSendTest() {
    setTesting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.adminSendResendTest({ token });
      if (res.sent) {
        setNotice(
          `Test email sent to your admin email address — check your inbox. Sending is now Confirmed${res.confirmedAt ? ` (${new Date(res.confirmedAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })}).` : "."}`,
        );
      } else {
        setError(
          res.error ??
            "Test email could not be sent. Check the sending status below.",
        );
      }
      await loadResend();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to send the test email.",
      );
    } finally {
      setTesting(false);
    }
  }

  const load = useCallback(
    async (p: number) => {
      setLoading(true);
      setError(null);
      try {
        const res = await adminApi.adminListSubscribers({
          token,
          page: p,
          limit: PAGE_SIZE,
        });
        setSubscribers(res.subscribers ?? []);
        setTotal(res.total ?? 0);
        setPage(res.page ?? p);
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Failed to load subscribers.",
        );
      } finally {
        setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    void load(1);
  }, [load]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!newEmail.trim()) {
      setError("Enter an email address.");
      return;
    }
    try {
      await adminApi.adminAddSubscriber({
        token,
        email: newEmail.trim(),
        topics: newTopics,
      });
      setNotice(
        `${newEmail.trim()} subscribed${
          newTopics.length > 0
            ? ` (topics: ${newTopics.map(topicLabel).join(", ")})`
            : " (all topics)"
        }.`,
      );
      setNewEmail("");
      setNewTopics([]);
      await load(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add subscriber.");
    }
  }

  async function handleRemove(s: Subscriber) {
    if (
      !window.confirm(
        `Remove ${s.email} from the newsletter? They will stop receiving The Morning Briefing.`,
      )
    ) {
      return;
    }
    setBusyId(s.id);
    setError(null);
    setNotice(null);
    try {
      await adminApi.adminRemoveSubscriber({ token, id: s.id });
      setNotice(`${s.email} removed.`);
      await load(page);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to remove subscriber.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendBriefing() {
    if (
      !window.confirm(
        "Send The Morning Briefing now to all subscribers? This sends once per click, even if today's scheduled briefing already went out.",
      )
    ) {
      return;
    }
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.adminSendBriefingNow({ token });
      if (res.sent) {
        const groupText =
          res.groups && res.groups.length > 0
            ? ` Sent in ${res.groups.length} topic group${res.groups.length === 1 ? "" : "s"}${res.groups.some((g) => g.skipped) ? ` (${res.groups.filter((g) => g.skipped).length} group${res.groups.filter((g) => g.skipped).length === 1 ? "" : "s"} skipped — no stories in those topics)` : ""} — each subscriber got only their chosen topics.`
            : "";
        setNotice(
          res.status === "partial"
            ? `Briefing sent to ${res.recipients} subscriber${res.recipients === 1 ? "" : "s"}, but part of it failed: ${res.error ?? "unknown error"}${groupText}`
            : `Briefing sent to ${res.recipients} subscriber${res.recipients === 1 ? "" : "s"}.${groupText}`,
        );
        await loadBriefingSettings();
      } else if (res.status === "no_subscribers") {
        // Honest, actionable: the Vercel (Turso) subscriber list is
        // empty — add subscribers on this page first.
        setNotice(
          "No subscribers in this deployment's list — nothing was sent. Add a subscriber below first.",
        );
      } else if (res.status === "no_stories") {
        setNotice("No stories to send right now — nothing was sent.");
      } else if (res.status === "not_configured") {
        // Resend is not configured on this deployment yet: the
        // server's error names the exact Vercel step (set
        // RESEND_API_KEY in Production and redeploy) — nothing was
        // sent, and nothing is claimed sent.
        setError(
          res.error ??
            "Resend is not configured. Set RESEND_API_KEY in the Vercel project the-bangladesh-times (Production) and redeploy.",
        );
      } else {
        // "failed": show the server's real reason (e.g. Resend
        // rejected the send) instead of a bare "not sent", so the
        // admin knows exactly what to fix.
        setError(
          res.error ??
            "Briefing was not sent. Check the Resend status above.",
        );
      }
    } catch (err) {
      // A 401 is a dead admin session, not a send failure: say so
      // plainly so the admin logs in again instead of retrying a
      // send that can never go out on this session.
      if ((err as { status?: unknown } | null)?.status === 401) {
        setError("Your admin session has expired — please log in again.");
      } else {
        setError(err instanceof Error ? err.message : "Failed to send briefing.");
      }
    } finally {
      setSending(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Newsletter</h1>
      <p className="text-sm text-[var(--dim)]">
        The Morning Briefing subscribers. Each subscriber picks topics; an
        empty topic list means every topic.
      </p>

      {error && (
        <div className="rounded-xl border border-[#dd080c] bg-[#fdecec] px-4 py-3 text-sm font-semibold text-[#dd080c] dark:bg-[#2e1416]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-[#095220] bg-[#e6f2ea] px-4 py-3 text-sm font-semibold text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]">
          {notice}
        </div>
      )}

      {/* Sending status — Resend (live, never hardcoded) */}
      <div className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text)]">
              Sending status — Resend
            </h2>
            <p className="text-sm text-[var(--dim)]">
              Live status for this deployment. “Confirmed” only appears
              after a real test email has gone out through this
              deployment’s Resend path.
            </p>
          </div>
          <button
            type="button"
            className={btnPrimary}
            disabled={
              testing || resendLoading || !resend?.keyPresent
            }
            onClick={() => void handleSendTest()}
          >
            {testing ? "Sending test…" : "Send test email & confirm"}
          </button>
        </div>
        {resendLoading ? (
          <p className="mt-3 text-sm text-[var(--dim)]">
            Checking sending status…
          </p>
        ) : !resend ? (
          <p className="mt-3 text-sm text-[var(--dim)]">
            Sending status unavailable — try refreshing the page.
          </p>
        ) : (
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-[var(--dim)]">Sender</dt>
              <dd className="font-semibold text-[var(--text)]">
                {resend.sender}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-[var(--dim)]">Domain</dt>
              <dd className="font-semibold text-[var(--text)]">
                {resend.domain} — Verified in Resend dashboard
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-[var(--dim)]">API key (this deployment)</dt>
              <dd
                className={`font-bold ${resend.keyPresent ? "text-[#095220] dark:text-[#2f9e5f]" : "text-[#dd080c]"}`}
              >
                {resend.keyPresent ? "Configured" : "Not configured"}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-[var(--dim)]">Last briefing sent</dt>
              <dd className="font-semibold text-[var(--text)]">
                {resend.lastBriefing
                  ? `${resend.lastBriefing.dateKey} — ${resend.lastBriefing.recipients} recipient${resend.lastBriefing.recipients === 1 ? "" : "s"}`
                  : "No briefing sent yet from this deployment"}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-[var(--dim)]">Subscribers</dt>
              <dd className="font-semibold text-[var(--text)]">
                {resend.subscribers}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-[var(--dim)]">Sending confirmed</dt>
              <dd
                className={`font-bold ${resend.confirmedAt ? "text-[#095220] dark:text-[#2f9e5f]" : "text-[#dd080c]"}`}
              >
                {resend.confirmedAt
                  ? `Confirmed — test email sent ${new Date(resend.confirmedAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })}`
                  : "Not confirmed"}
              </dd>
            </div>
          </dl>
        )}
        {!resendLoading && resend && !resend.keyPresent && (
          <div className="mt-3 rounded-xl border border-[#dd080c] bg-[#fdecec] px-4 py-3 text-sm text-[#7a0508] dark:bg-[#2e1416] dark:text-[#f3b8ba]">
            <p className="font-bold">To fix — RESEND_API_KEY is not set on this deployment:</p>
            <p className="mt-1">
              In Vercel → project <span className="font-mono">the-bangladesh-times</span> →
              Settings → Environment Variables → Production, add{" "}
              <span className="font-mono">RESEND_API_KEY</span> = the Resend
              API key (sending access, restricted to{" "}
              <span className="font-mono">thebangladeshtimes.asf.run</span>),
              then redeploy. Until then the briefing cannot send from this
              deployment — the daily 07:00 briefing still goes out from the
              Muse space. The key is never stored in this repo.
            </p>
          </div>
        )}
        {resend && (
          <p className="mt-3 text-xs text-[var(--dim)]">{resend.domainNote}</p>
        )}
      </div>

      {/* Scheduled send — real schedule + on/off (H14) */}
      <div className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text)]">
              Scheduled send — The Morning Briefing
            </h2>
            <p className="text-sm text-[var(--dim)]">
              The daily send runs from the Vercel cron at 07:00
              Asia/Dhaka. Each subscriber gets only the topics they
              picked (empty choice means every topic).
            </p>
          </div>
          <button
            type="button"
            className={btnPrimary}
            disabled={togglingBriefing || briefingSettingsLoading}
            onClick={() =>
              void handleToggleBriefing(!(briefingSettings?.enabled ?? true))
            }
          >
            {togglingBriefing
              ? "Saving…"
              : briefingSettings?.enabled === false
                ? "Turn scheduled send on"
                : "Turn scheduled send off"}
          </button>
        </div>
        {briefingSettingsLoading ? (
          <p className="mt-3 text-sm text-[var(--dim)]">
            Checking briefing schedule…
          </p>
        ) : !briefingSettings ? (
          <p className="mt-3 text-sm text-[var(--dim)]">
            Briefing schedule unavailable — try refreshing the page.
          </p>
        ) : (
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-[var(--dim)]">Scheduled send</dt>
              <dd
                className={`font-bold ${briefingSettings.enabled ? "text-[#095220] dark:text-[#2f9e5f]" : "text-[#dd080c]"}`}
              >
                {briefingSettings.enabled
                  ? "On"
                  : "Off — the daily 07:00 send will not go out"}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-[var(--dim)]">Send time</dt>
              <dd className="font-semibold text-[var(--text)]">
                {briefingSettings.timeDhaka} {briefingSettings.timezone}{" "}
                (cron {briefingSettings.cronScheduleUtc} UTC,{" "}
                {briefingSettings.cronPath})
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-[var(--dim)]">Next scheduled send</dt>
              <dd className="font-semibold text-[var(--text)]">
                {new Date(briefingSettings.nextSendAt).toLocaleString(
                  "en-GB",
                  { timeZone: "Asia/Dhaka" },
                )}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-[var(--dim)]">Last briefing sent</dt>
              <dd className="font-semibold text-[var(--text)]">
                {briefingSettings.lastBriefing
                  ? `${briefingSettings.lastBriefing.dateKey} — ${briefingSettings.lastBriefing.recipients} recipient${briefingSettings.lastBriefing.recipients === 1 ? "" : "s"}`
                  : "No briefing sent yet"}
              </dd>
            </div>
          </dl>
        )}
        {briefingSettings && (
          <p className="mt-3 text-xs text-[var(--dim)]">
            {briefingSettings.note}
          </p>
        )}
      </div>

      {/* Send briefing now */}
      <div className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text)]">
              Send Briefing Now
            </h2>
            <p className="text-sm text-[var(--dim)]">
              Compose from the current top stories and email every
              subscriber now, grouped by their chosen topics. This is an
              explicit admin send — it sends once per click, even if the
              scheduled send is off or today&apos;s briefing already went
              out.
            </p>
          </div>
          <button
            type="button"
            className={btnPrimary}
            disabled={sending || total === 0}
            onClick={() => void handleSendBriefing()}
          >
            {sending ? "Sending…" : "Send Briefing Now"}
          </button>
        </div>
      </div>

      {/* Add subscriber */}
      <form onSubmit={handleAdd} className={cardCls}>
        <h2 className="mb-3 text-base font-bold text-[var(--text)]">
          Add subscriber
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            className={inputCls}
            placeholder="Email address"
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
          />
        </div>
        <fieldset className="mt-3">
          <legend className="text-sm font-semibold text-[var(--text)]">
            Topics (leave all unchecked for every topic)
          </legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {TOPICS.map((t) => (
              <label
                key={t.slug}
                className="flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--text)]"
              >
                <input
                  type="checkbox"
                  checked={newTopics.includes(t.slug)}
                  onChange={(e) =>
                    setNewTopics(
                      e.target.checked
                        ? [...newTopics, t.slug]
                        : newTopics.filter((x) => x !== t.slug),
                    )
                  }
                  className="h-4 w-4 accent-[#095220]"
                />
                {t.label}
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" className={`${btnPrimary} mt-4`}>
          Add subscriber
        </button>
      </form>

      {/* Subscriber list */}
      <div className={cardCls}>
        <h2 className="mb-3 text-base font-bold text-[var(--text)]">
          Subscribers ({total})
        </h2>
        {loading ? (
          <p className="text-sm text-[var(--dim)]">Loading…</p>
        ) : subscribers.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">No subscribers yet.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--dim)]">
                    <th className="py-2 pr-3">Email</th>
                    <th className="py-2 pr-3">Topics</th>
                    <th className="py-2 pr-3">Subscribed</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {subscribers.map((s) => (
                    <tr
                      key={s.id}
                      className="border-b border-[var(--border)] last:border-0"
                    >
                      <td className="py-2 pr-3 font-semibold text-[var(--text)]">
                        {s.email}
                      </td>
                      <td className="py-2 pr-3">
                        {!s.topics || s.topics.length === 0 ? (
                          <span className="text-xs text-[var(--dim)]">
                            All topics
                          </span>
                        ) : (
                          <span className="flex flex-wrap gap-1">
                            {s.topics.map((t) => (
                              <span
                                key={t}
                                className="rounded-full bg-[#e6f2ea] px-2 py-0.5 text-xs font-bold text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]"
                              >
                                {topicLabel(t)}
                              </span>
                            ))}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-xs text-[var(--dim)]">
                        {fmtDate(s.createdAt)}
                      </td>
                      <td className="py-2">
                        <button
                          type="button"
                          className={btnDanger}
                          disabled={busyId === s.id}
                          onClick={() => void handleRemove(s)}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                className={btnGhost}
                disabled={page <= 1 || loading}
                onClick={() => void load(page - 1)}
              >
                ← Previous
              </button>
              <span className="text-sm text-[var(--dim)]">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                className={btnGhost}
                disabled={page >= totalPages || loading}
                onClick={() => void load(page + 1)}
              >
                Next →
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
