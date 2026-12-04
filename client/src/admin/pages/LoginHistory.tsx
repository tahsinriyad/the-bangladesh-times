// Admin — Login History (worker D).
// Paged table of admin login attempts: time, IP, device, success.
// Action is the spec's exact name from ADMIN-PLAN.md
// (server/src/admin-actions.ts, worker A).

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

interface LoginHistoryEntry {
  id: number;
  userId?: number | null;
  // The server returns `email`; older clients read `userEmail`.
  email?: string;
  userEmail?: string;
  success: boolean;
  reason?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  createdAt: string | number | null;
}

interface AdminApi {
  adminLoginHistory(args: {
    token: string;
    page?: number;
    limit?: number;
    success?: boolean;
  }): Promise<{
    entries: LoginHistoryEntry[];
    total: number;
    page: number;
  }>;
}

const adminApi = api as unknown as AdminApi;

const btnGhost =
  "rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--space-surface-alt)] disabled:opacity-50";
const cardCls =
  "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm";
const inputCls =
  "rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]";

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
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function LoginHistoryPage({
  token: tokenProp,
}: {
  token?: string;
}) {
  const token = getToken(tokenProp);
  const [entries, setEntries] = useState<LoginHistoryEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<"all" | "success" | "failed">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (p: number, f: typeof filter) => {
      setLoading(true);
      setError(null);
      try {
        const res = await adminApi.adminLoginHistory({
          token,
          page: p,
          limit: PAGE_SIZE,
          ...(f === "all" ? {} : { success: f === "success" }),
        });
        setEntries(res.entries ?? []);
        setTotal(res.total ?? 0);
        setPage(res.page ?? p);
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Failed to load login history.",
        );
      } finally {
        setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    void load(1, filter);
  }, [load, filter]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Login History</h1>
      <p className="text-sm text-[var(--dim)]">
        Every admin sign-in attempt — time, IP address, device and whether
        it succeeded. Failed attempts are a sign someone is trying a
        password. The reason column names the failure: wrong_password,
        bot_check_failed (the robot check was not passed) or
        rate_limited (the IP was locked out after 5 failures in 15
        minutes).
      </p>

      {error && (
        <div className="rounded-xl border border-[#dd080c] bg-[#fdecec] px-4 py-3 text-sm font-semibold text-[#dd080c] dark:bg-[#2e1416]">
          {error}
        </div>
      )}

      <div className={cardCls}>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <label className="text-sm font-semibold text-[var(--text)]">
            Show
            <select
              className={`${inputCls} ml-2`}
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as typeof filter);
                setPage(1);
              }}
            >
              <option value="all">All attempts</option>
              <option value="success">Successful only</option>
              <option value="failed">Failed only</option>
            </select>
          </label>
          <span className="text-sm text-[var(--dim)]">
            {total} attempt{total === 1 ? "" : "s"}
          </span>
        </div>

        {loading ? (
          <p className="text-sm text-[var(--dim)]">Loading…</p>
        ) : entries.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">No login attempts found.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--dim)]">
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">User</th>
                    <th className="py-2 pr-3">IP</th>
                    <th className="py-2 pr-3">Device / browser</th>
                    <th className="py-2 pr-3">Reason</th>
                    <th className="py-2">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e) => (
                    <tr
                      key={e.id}
                      className="border-b border-[var(--border)] last:border-0"
                    >
                      <td className="py-2 pr-3 text-xs text-[var(--dim)]">
                        {fmtDate(e.createdAt)}
                      </td>
                      <td className="py-2 pr-3 font-semibold text-[var(--text)]">
                        {e.email ?? e.userEmail ?? "—"}
                      </td>
                      <td className="py-2 pr-3 font-mono text-xs text-[var(--text)]">
                        {e.ip ?? "—"}
                      </td>
                      <td className="max-w-[280px] truncate py-2 pr-3 text-xs text-[var(--dim)]">
                        {e.userAgent ?? "—"}
                      </td>
                      <td className="py-2 pr-3 font-mono text-xs text-[var(--text)]">
                        {e.success ? "—" : (e.reason ?? "failed")}
                      </td>
                      <td className="py-2">
                        {e.success ? (
                          <span className="rounded-full bg-[#e6f2ea] px-2 py-0.5 text-xs font-bold text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]">
                            Success
                          </span>
                        ) : (
                          <span className="rounded-full bg-[#fdecec] px-2 py-0.5 text-xs font-bold text-[#dd080c] dark:bg-[#2e1416]">
                            Failed
                          </span>
                        )}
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
                onClick={() => void load(page - 1, filter)}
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
                onClick={() => void load(page + 1, filter)}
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
