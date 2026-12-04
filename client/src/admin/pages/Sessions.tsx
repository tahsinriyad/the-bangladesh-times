// Admin — Sessions (worker D).
// Lists active admin sessions with revoke. Actions are the spec's exact
// names from ADMIN-PLAN.md (server/src/admin-actions.ts, worker A).

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

interface AdminSession {
  id: number;
  userId?: number;
  userEmail: string;
  userName?: string;
  ip?: string | null;
  userAgent?: string | null;
  createdAt: string | number | null;
  lastSeenAt?: string | number | null;
  current?: boolean;
}

interface AdminApi {
  adminListSessions(args: {
    token: string;
  }): Promise<{ sessions: AdminSession[] }>;
  adminRevokeSession(args: {
    token: string;
    id: number;
  }): Promise<{ ok: boolean }>;
}

const adminApi = api as unknown as AdminApi;

const btnGhost =
  "rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--space-surface-alt)] disabled:opacity-50";
const btnDanger =
  "rounded-lg bg-[#dd080c] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b00609] disabled:opacity-50";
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
  });
}

export default function SessionsPage({
  token: tokenProp,
}: {
  token?: string;
}) {
  const token = getToken(tokenProp);
  const [sessions, setSessions] = useState<AdminSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.adminListSessions({ token });
      setSessions(res.sessions ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load sessions.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRevoke(s: AdminSession) {
    if (
      s.current &&
      !window.confirm(
        "This is your current session. Revoking it will log you out here. Continue?",
      )
    ) {
      return;
    }
    setBusyId(s.id);
    setError(null);
    setNotice(null);
    try {
      await adminApi.adminRevokeSession({ token, id: s.id });
      setNotice(`Session for ${s.userEmail} revoked.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to revoke session.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Sessions</h1>
      <p className="text-sm text-[var(--dim)]">
        Active admin sessions. Sessions expire after 30 days; 60 minutes of
        inactivity logs a session out. Revoking a session signs that device
        out immediately.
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

      <div className={cardCls}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-[var(--text)]">
            Active sessions ({sessions.length})
          </h2>
          <button type="button" className={btnGhost} onClick={() => void load()}>
            Refresh
          </button>
        </div>
        {loading ? (
          <p className="text-sm text-[var(--dim)]">Loading…</p>
        ) : sessions.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">No active sessions.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--dim)]">
                  <th className="py-2 pr-3">User</th>
                  <th className="py-2 pr-3">IP</th>
                  <th className="py-2 pr-3">Device / browser</th>
                  <th className="py-2 pr-3">Signed in</th>
                  <th className="py-2 pr-3">Last seen</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr
                    key={s.id}
                    className="border-b border-[var(--border)] last:border-0"
                  >
                    <td className="py-2 pr-3 font-semibold text-[var(--text)]">
                      {s.userEmail}
                      {s.current && (
                        <span className="ml-2 rounded-full bg-[#e6f2ea] px-2 py-0.5 text-xs font-bold text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]">
                          This session
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs text-[var(--text)]">
                      {s.ip ?? "—"}
                    </td>
                    <td className="max-w-[260px] truncate py-2 pr-3 text-xs text-[var(--dim)]">
                      {s.userAgent ?? "—"}
                    </td>
                    <td className="py-2 pr-3 text-xs text-[var(--dim)]">
                      {fmtDate(s.createdAt)}
                    </td>
                    <td className="py-2 pr-3 text-xs text-[var(--dim)]">
                      {fmtDate(s.lastSeenAt)}
                    </td>
                    <td className="py-2">
                      <button
                        type="button"
                        className={btnDanger}
                        disabled={busyId === s.id}
                        onClick={() => void handleRevoke(s)}
                      >
                        Revoke
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
