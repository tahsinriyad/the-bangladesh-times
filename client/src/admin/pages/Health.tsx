// Admin — System Health (worker D).
// Database, article counts, subscribers, last refresh and configured
// flags for R2 / Resend / GA4. Action is the spec's exact name from
// ADMIN-PLAN.md (server/src/admin-actions.ts, worker A).

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

interface SystemHealth {
  db: { ok: boolean; latencyMs?: number; error?: string };
  articles: { total: number; rss: number; original: number };
  subscribers: number;
  lastRefresh: string | number | null;
  r2Configured: boolean;
  resendConfigured: boolean;
  ga4Configured: boolean;
}

interface AdminApi {
  adminSystemHealth(args: { token: string }): Promise<SystemHealth>;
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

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

      <div className="flex justify-end">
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
                </dd>
              </div>
            </dl>
          </section>

          <section className={cardCls}>
            <h2 className="mb-2 text-base font-bold text-[var(--text)]">
              Integrations
            </h2>
            <Flag on={health.r2Configured} label="Cloudflare R2 (media uploads)" />
            <Flag on={health.resendConfigured} label="Resend (email: briefing & contact replies)" />
            <Flag on={health.ga4Configured} label="GA4 (analytics Measurement ID set)" />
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
