// Admin — Audit Logs (worker D).
// Paged table of every mutating admin action (one row per action, per
// ADMIN-PLAN.md). Action is the spec's exact name from ADMIN-PLAN.md
// (server/src/admin-actions.ts, worker A).

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

interface AuditLogEntry {
  id: number;
  userEmail: string;
  action: string;
  details?: string | null;
  ip?: string | null;
  createdAt: string | number | null;
}

interface AdminApi {
  adminAuditLogs(args: {
    token: string;
    page?: number;
    limit?: number;
    search?: string;
  }): Promise<{ logs: AuditLogEntry[]; total: number; page: number }>;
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

export default function AuditLogsPage({
  token: tokenProp,
}: {
  token?: string;
}) {
  const token = getToken(tokenProp);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (p: number, q: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await adminApi.adminAuditLogs({
          token,
          page: p,
          limit: PAGE_SIZE,
          ...(q.trim() ? { search: q.trim() } : {}),
        });
        setLogs(res.logs ?? []);
        setTotal(res.total ?? 0);
        setPage(res.page ?? p);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load audit logs.");
      } finally {
        setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    void load(1, search);
  }, [load, search]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Audit Logs</h1>
      <p className="text-sm text-[var(--dim)]">
        A permanent record of every change made in this panel — who did
        what, when, and from where. Audit rows are never edited or deleted
        from here.
      </p>

      {error && (
        <div className="rounded-xl border border-[#dd080c] bg-[#fdecec] px-4 py-3 text-sm font-semibold text-[#dd080c] dark:bg-[#2e1416]">
          {error}
        </div>
      )}

      <div className={cardCls}>
        <form
          className="mb-3 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(searchInput);
            setPage(1);
          }}
        >
          <input
            className={`${inputCls} w-full max-w-sm`}
            placeholder="Search by user, action or details…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <button type="submit" className={btnGhost}>
            Search
          </button>
          {search && (
            <button
              type="button"
              className={btnGhost}
              onClick={() => {
                setSearch("");
                setSearchInput("");
              }}
            >
              Clear
            </button>
          )}
          <span className="ml-auto text-sm text-[var(--dim)]">
            {total} entr{total === 1 ? "y" : "ies"}
          </span>
        </form>

        {loading ? (
          <p className="text-sm text-[var(--dim)]">Loading…</p>
        ) : logs.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">No audit entries found.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--dim)]">
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">User</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Details</th>
                    <th className="py-2">IP</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((l) => (
                    <tr
                      key={l.id}
                      className="border-b border-[var(--border)] last:border-0"
                    >
                      <td className="whitespace-nowrap py-2 pr-3 text-xs text-[var(--dim)]">
                        {fmtDate(l.createdAt)}
                      </td>
                      <td className="py-2 pr-3 font-semibold text-[var(--text)]">
                        {l.userEmail}
                      </td>
                      <td className="py-2 pr-3 font-mono text-xs text-[var(--text)]">
                        {l.action}
                      </td>
                      <td className="max-w-[320px] py-2 pr-3 text-xs text-[var(--dim)]">
                        {l.details ?? "—"}
                      </td>
                      <td className="py-2 font-mono text-xs text-[var(--text)]">
                        {l.ip ?? "—"}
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
                onClick={() => void load(page - 1, search)}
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
                onClick={() => void load(page + 1, search)}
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
