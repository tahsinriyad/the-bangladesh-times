// Admin — System Health (worker D).
// Database, article counts, subscribers, last refresh and configured
// flags for R2 / Resend / GA4 / Translations, plus the admin's forced
// feed refresh (adminRefreshFeed). Action is the spec's exact name from
// ADMIN-PLAN.md (server/src/admin-actions.ts, worker A).

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

interface SystemHealth {
  ok?: boolean;
  status?: "healthy" | "degraded" | "error" | string;
  checkedAt?: string | null;
  db: { ok: boolean; latencyMs?: number; error?: string };
  articles: { total: number; rss: number; original: number };
  subscribers: number;
  lastRefresh: string | number | null;
  lastRefreshAgeMinutes?: number | null;
  feedStale?: boolean;
  r2Configured: boolean;
  resendConfigured: boolean;
  ga4Configured: boolean;
  briefingEnabled?: boolean;
  cron?: {
    scheduleUtc?: string;
    path?: string;
    timeDhaka?: string;
    briefingEnabled?: boolean;
    nextSendAt?: string | null;
    lastBriefingAt?: string | null;
    lastBriefingRecipients?: number | null;
  } | null;
  checks?: { name: string; status: string; detail: string }[];
  uptimeNote?: string | null;
}

/** Translation coverage from the public getFeedStatus action (the
 *  admin Health page reads it here so the panel shows the real
 *  translation state instead of a hardcoded one). */
interface FeedStatus {
  totalArticles: number;
  translatedEn: number;
  translatedBn: number;
  translationConfigured: boolean;
  translationStatus: "configured" | "not_configured";
  lastUpdated: string | null;
}

interface RefreshResult {
  refreshed: boolean;
  added: number;
  total: number;
  lastUpdated: string | null;
  failedFeeds: string[];
}

interface AdminApi {
  adminSystemHealth(args: { token: string }): Promise<SystemHealth>;
  getFeedStatus(args: Record<string, never>): Promise<FeedStatus>;
  adminRefreshFeed(args: { token: string }): Promise<RefreshResult>;
}

const adminApi = api as unknown as AdminApi;

const btnGhost =
  "rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--space-surface-alt)] disabled:opacity-50";
const cardCls =
  "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm";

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
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function Flag({ on, label }: { on: boolean; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] py-2 last:border-0">
      <span className="text-sm text-[var(--text)]">{label}</span>
      <span
        className={`rounded-full px-2 py-0.5 text-xs font-bold ${
          on
            ? "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]"
            : "bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416]"
        }`}
      >
        {on ? "Configured" : "Not configured"}
      </span>
    </div>
  );
}

export default function HealthPage({ token: tokenProp }: { token?: string }) {
  const token = getToken(tokenProp);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [feedStatus, setFeedStatus] = useState<FeedStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null);
  const [refreshOk, setRefreshOk] = useState<boolean | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.adminSystemHealth({ token });
      setHealth(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load system health.");
    } finally {
      setLoading(false);
    }
    // Translation status is public feed data, not a secret: a
    // missing key shows as not_configured with the fix below.
    try {
      const status = await adminApi.getFeedStatus({});
      setFeedStatus(status);
    } catch {
      setFeedStatus(null);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  // The admin's forced feed refresh: the same refresh the 15-minute
  // cron runs, triggered now and always forced. The result is the
  // server's honest report (stories added, cache size, failed
  // feeds) — never a claimed success.
  async function handleForceRefresh() {
    setRefreshing(true);
    setRefreshMsg(null);
    setRefreshOk(null);
    try {
      const res = await adminApi.adminRefreshFeed({ token });
      setRefreshOk(true);
      setRefreshMsg(
        res.refreshed
          ? `Refresh done: ${res.added.toLocaleString("en-US")} new ${res.added === 1 ? "story" : "stories"} added, ${res.total.toLocaleString("en-US")} in the cache${res.failedFeeds.length > 0 ? ` — ${res.failedFeeds.length} ${res.failedFeeds.length === 1 ? "feed" : "feeds"} failed: ${res.failedFeeds.join(", ")}` : "."}`
          : "Refresh ran but fetched nothing (the site is not in Normal mode, so no new news is fetched).",
      );
      await load();
    } catch (e) {
      setRefreshOk(false);
      // A 401 is a dead admin session, not a refresh failure.
      setRefreshMsg(
        (e as { status?: unknown } | null)?.status === 401
          ? "Your admin session has expired — please log in again."
          : e instanceof Error
            ? e.message
            : "Force refresh failed.",
      );
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">System Health</h1>
      <p className="text-sm text-[var(--dim)]">
        Live status of the database, content, feed refresh and the
        integrations the panel depends on.
      </p>

      {error && (
        <div className="rounded-xl border border-[#dd080c] bg-[#fdecec] px-4 py-3 text-sm font-semibold text-[#dd080c] dark:bg-[#2e1416]">
          {error}
        </div>
      )}

      {refreshMsg && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-semibold ${
            refreshOk
              ? "border-[#095220] bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]"
              : "border-[#dd080c] bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416]"
          }`}
        >
          {refreshMsg}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          className={btnGhost}
          onClick={() => void handleForceRefresh()}
          disabled={refreshing}
        >
          {refreshing ? "Refreshing…" : "Force refresh now"}
        </button>
        <button type="button" className={btnGhost} onClick={() => void load()}>
          Refresh
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-[var(--dim)]">Loading…</p>
      ) : !health ? (
        <p className="text-sm text-[var(--dim)]">No health data.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className={cardCls}>
            <h2 className="mb-2 text-base font-bold text-[var(--text)]">
              Overall status
            </h2>
            <p
              className={`text-lg font-black ${
                health.status === "healthy" || health.ok === true
                  ? "text-[#095220] dark:text-[#2f9e5f]"
                  : health.status === "degraded"
                    ? "text-[#b45309] dark:text-[#f0b429]"
                    : "text-[#dd080c]"
              }`}
            >
              {health.status
                ? health.status === "healthy"
                  ? "Healthy"
                  : health.status === "degraded"
                    ? "Degraded — see checks below"
                    : "Error"
                : health.ok === true
                  ? "Healthy"
                  : "Error"}
            </p>
            <p className="mt-1 text-xs text-[var(--dim)]">
              Checked{" "}
              {health.checkedAt
                ? fmtDate(health.checkedAt)
                : "just now"}{" "}
              — every item below is a live check, not a fixed label.
              {health.uptimeNote ? ` ${health.uptimeNote}` : ""}
            </p>
          </section>

          <section className={cardCls}>
            <h2 className="mb-2 text-base font-bold text-[var(--text)]">
              Database
            </h2>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  health.db.ok
                    ? "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]"
                    : "bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416]"
                }`}
              >
                {health.db.ok ? "OK" : "ERROR"}
              </span>
              {typeof health.db.latencyMs === "number" && (
                <span className="text-sm text-[var(--dim)]">
                  {health.db.latencyMs} ms
                </span>
              )}
            </div>
            {health.db.error && (
              <p className="mt-2 text-sm font-semibold text-[#dd080c]">
                {health.db.error}
              </p>
            )}
          </section>

          <section className={cardCls}>
            <h2 className="mb-2 text-base font-bold text-[var(--text)]">
              Content
            </h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-[var(--dim)]">Total articles</dt>
                <dd className="font-bold text-[var(--text)]">
                  {health.articles.total.toLocaleString("en-US")}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--dim)]">RSS articles</dt>
                <dd className="font-bold text-[var(--text)]">
                  {health.articles.rss.toLocaleString("en-US")}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--dim)]">Original articles</dt>
                <dd className="font-bold text-[var(--text)]">
                  {health.articles.original.toLocaleString("en-US")}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--dim)]">Newsletter subscribers</dt>
                <dd className="font-bold text-[var(--text)]">
                  {health.subscribers.toLocaleString("en-US")}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--dim)]">Last feed refresh</dt>
                <dd className="font-bold text-[var(--text)]">
                  {fmtDate(health.lastRefresh)}
                  {typeof health.lastRefreshAgeMinutes === "number"
                    ? ` (${health.lastRefreshAgeMinutes} min ago)`
                    : ""}
                </dd>
              </div>
              {health.feedStale && (
                <p className="text-xs font-semibold text-[#b45309] dark:text-[#f0b429]">
                  Feed refresh is stale — no refresh for over 2 hours
                  (expected every 15 minutes). Check the feed cron.
                </p>
              )}
            </dl>
          </section>

          <section className={cardCls}>
            <h2 className="mb-2 text-base font-bold text-[var(--text)]">
              Scheduled jobs
            </h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-[var(--dim)]">Morning Briefing</dt>
                <dd className="font-bold text-[var(--text)]">
                  {health.cron
                    ? `${health.cron.timeDhaka ?? "07:00"} Asia/Dhaka (${health.cron.scheduleUtc ?? "0 1 * * *"} UTC)`
                    : "07:00 Asia/Dhaka"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--dim)]">Scheduled send</dt>
                <dd
                  className={`font-bold ${health.briefingEnabled === false ? "text-[#dd080c]" : "text-[#095220] dark:text-[#2f9e5f]"}`}
                >
                  {health.briefingEnabled === false
                    ? "Off — daily send will not go out"
                    : "On"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--dim)]">Next briefing send</dt>
                <dd className="font-bold text-[var(--text)]">
                  {health.cron?.nextSendAt
                    ? fmtDate(health.cron.nextSendAt)
                    : "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--dim)]">Last briefing sent</dt>
                <dd className="font-bold text-[var(--text)]">
                  {health.cron?.lastBriefingAt
                    ? `${fmtDate(health.cron.lastBriefingAt)} (${health.cron.lastBriefingRecipients ?? 0} recipients)`
                    : "Never"}
                </dd>
              </div>
            </dl>
          </section>

          {health.checks && health.checks.length > 0 && (
            <section className={cardCls}>
              <h2 className="mb-2 text-base font-bold text-[var(--text)]">
                Checks
              </h2>
              <ul className="space-y-2 text-sm">
                {health.checks.map((c) => (
                  <li
                    key={c.name}
                    className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border)] pb-2 last:border-0 last:pb-0"
                  >
                    <span className="font-semibold text-[var(--text)]">
                      {c.name}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                        c.status === "ok"
                          ? "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]"
                          : c.status === "warning"
                            ? "bg-[#fdf3e0] text-[#b45309] dark:bg-[#33270f] dark:text-[#f0b429]"
                            : "bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416]"
                      }`}
                    >
                      {c.status}
                    </span>
                    <span className="w-full text-xs text-[var(--dim)]">
                      {c.detail}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className={cardCls}>
            <h2 className="mb-2 text-base font-bold text-[var(--text)]">
              Integrations
            </h2>
            <Flag on={health.r2Configured} label="Cloudflare R2 (media uploads)" />
            <Flag on={health.resendConfigured} label="Resend (email: briefing & contact replies)" />
            <Flag on={health.ga4Configured} label="GA4 (analytics Measurement ID set)" />
            {feedStatus ? (
              <>
                <Flag
                  on={feedStatus.translationConfigured}
                  label={`Translations (English ${feedStatus.translatedEn.toLocaleString("en-US")} · Bangla ${feedStatus.translatedBn.toLocaleString("en-US")})`}
                />
                {!feedStatus.translationConfigured && (
                  <p className="mt-2 text-xs text-[var(--dim)]">
                    Translations are not configured: stories are served in
                    their original language and nothing is translated. Add{" "}
                    <code>OPENAI_API_KEY</code> to the Vercel project{" "}
                    <code>the-bangladesh-times</code> (Production) and
                    redeploy — no key value belongs in code.
                  </p>
                )}
              </>
            ) : (
              <p className="mt-2 text-xs text-[var(--dim)]">
                Translation status could not be loaded.
              </p>
            )}
            {!health.r2Configured && (
              <p className="mt-2 text-xs text-[var(--dim)]">
                R2 needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
                R2_SECRET_ACCESS_KEY and R2_BUCKET on the server.
              </p>
            )}
            {!health.resendConfigured && (
              <p className="mt-2 text-xs text-[var(--dim)]">
                Resend not configured: contact replies are stored only, and
                the Morning Briefing cannot send.
              </p>
            )}
            {!health.ga4Configured && (
              <p className="mt-2 text-xs text-[var(--dim)]">
                GA4 not configured: set the Measurement ID on the Settings
                page.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
