// Admin — Maintenance (worker D, Sector D).
// Maintenance-mode toggle + public-notice preview + system health.
// Actions are the spec's exact names from ADMIN-PLAN.md
// (server/src/admin-actions.ts, worker A). Until that file lands,
// these calls are typed locally against the spec's shapes:
//   - adminGetSettings / adminSetMaintenance: maintenance mode lives
//     in the admin_settings key/value store.
//   - adminAuditLogs: every mutating admin action writes one row to
//     admin_audit_logs, so the toggle history comes from there.
//   - adminSystemHealth: system health summary.
//
// Turning maintenance mode ON replaces the public front page at
// thebangladeshtimes.asf.run with a short maintenance notice
// (public App reads getSiteSettings on load). Enabling therefore
// asks for an explicit confirmation on this page.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

type SettingsMap = Record<string, string | boolean | number | null>;

interface AuditLogRow {
  id: string | number;
  action: string;
  actorName?: string | null;
  actorEmail?: string | null;
  details?: string | null;
  createdAt: string | number | null;
}

interface HealthCheck {
  name: string;
  status: string;
  detail?: string | null;
}

interface HealthData {
  status?: string;
  uptimeSeconds?: number | null;
  uptime?: string | null;
  database?: string | null;
  version?: string | null;
  checks?: HealthCheck[];
  [key: string]: unknown;
}

interface AdminApi {
  adminGetSettings(args: { token: string }): Promise<{
    settings: SettingsMap;
  }>;
  adminSetMaintenance(args: {
    token: string;
    enabled: boolean;
  }): Promise<{ ok: boolean; maintenanceMode?: boolean }>;
  adminAuditLogs(args: {
    token: string;
    search?: string;
    page?: number;
  }): Promise<{ logs: AuditLogRow[]; total?: number }>;
  adminSystemHealth(args: { token: string }): Promise<HealthData>;
}

const adminApi = api as unknown as AdminApi;

const btnPrimary =
  "rounded-lg bg-[#095220] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a6b2a] disabled:opacity-50";
const btnGhost =
  "rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--space-surface-alt)] disabled:opacity-50";
const btnDanger =
  "rounded-lg bg-[#dd080c] px-4 py-2 text-sm font-bold text-white hover:bg-[#b00609] disabled:opacity-50";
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

/** admin_settings stores values as strings; accept booleans too. */
function asBool(v: string | boolean | number | null | undefined): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") return v === "true" || v === "1" || v === "on";
  return false;
}

function readMaintenanceMode(settings: SettingsMap): boolean {
  const keys = ["maintenance_mode", "maintenanceMode", "maintenance"];
  for (const k of keys) {
    if (k in settings) return asBool(settings[k]);
  }
  return false;
}

function fmtUptime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds))
    return "—";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export default function MaintenancePage({ token: tokenProp }: { token?: string }) {
  const token = getToken(tokenProp);
  const [maintenanceOn, setMaintenanceOn] = useState<boolean | null>(null);
  const [confirmEnable, setConfirmEnable] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [health, setHealth] = useState<HealthData | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [toggleLog, setToggleLog] = useState<AuditLogRow[]>([]);
  const [logLoading, setLogLoading] = useState(true);
  const [logError, setLogError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.adminGetSettings({ token });
      setMaintenanceOn(readMaintenanceMode(res.settings ?? {}));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load settings.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  const loadHealth = useCallback(async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const res = await adminApi.adminSystemHealth({ token });
      setHealth(res);
    } catch (e) {
      setHealthError(
        e instanceof Error ? e.message : "Failed to load system health.",
      );
    } finally {
      setHealthLoading(false);
    }
  }, [token]);

  const loadToggleLog = useCallback(async () => {
    setLogLoading(true);
    setLogError(null);
    try {
      const res = await adminApi.adminAuditLogs({
        token,
        search: "maintenance",
        page: 1,
      });
      const rows = (res.logs ?? []).filter((row) =>
        row.action.toLowerCase().includes("maintenance"),
      );
      setToggleLog(rows);
    } catch (e) {
      setLogError(
        e instanceof Error ? e.message : "Failed to load toggle history.",
      );
    } finally {
      setLogLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadSettings();
    void loadHealth();
    void loadToggleLog();
  }, [loadSettings, loadHealth, loadToggleLog]);

  async function applyToggle(enabled: boolean) {
    setToggling(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.adminSetMaintenance({ token, enabled });
      const next =
        typeof res.maintenanceMode === "boolean"
          ? res.maintenanceMode
          : enabled;
      setMaintenanceOn(next);
      setConfirmEnable(false);
      setNotice(
        next
          ? "Maintenance mode is ON — the public front page now shows the maintenance notice."
          : "Maintenance mode is OFF — the public front page is live again.",
      );
      await loadToggleLog();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update maintenance mode.");
    } finally {
      setToggling(false);
    }
  }

  function handleToggleClick() {
    if (maintenanceOn === null || toggling) return;
    if (!maintenanceOn) {
      // Turning it ON hides the public site: require explicit confirmation.
      setConfirmEnable(true);
      setNotice(null);
      setError(null);
      return;
    }
    void applyToggle(false);
  }

  const healthOk =
    health?.status === undefined
      ? null
      : ["ok", "healthy", "up"].includes(String(health.status).toLowerCase());

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Maintenance</h1>
      <p className="text-sm text-[var(--dim)]">
        Maintenance mode and system health for The Bangladesh Times. The
        public site at thebangladeshtimes.asf.run is untouched unless
        maintenance mode is turned on.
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

      {/* Big warning — always visible */}
      <div className="rounded-2xl border-2 border-[#dd080c] bg-[#fdecec] p-4 dark:bg-[#2e1416]">
        <h2 className="text-base font-black text-[#dd080c]">
          ⚠ Turning maintenance mode ON hides the public site
        </h2>
        <p className="mt-1 text-sm font-semibold text-[#7a1d1f] dark:text-[#f3b8ba]">
          While maintenance mode is on, every visitor to
          thebangladeshtimes.asf.run sees only the short maintenance notice
          below instead of the front page — no news, no sections, no
          search. The admin panel itself keeps working. Turn it off again
          to bring the public site back immediately.
        </p>
      </div>

      {/* Current mode + toggle */}
      <div className={cardCls}>
        <h2 className="mb-3 text-base font-bold text-[var(--text)]">
          Maintenance mode
        </h2>
        {loading || maintenanceOn === null ? (
          <p className="text-sm text-[var(--dim)]">Loading current mode…</p>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            {maintenanceOn ? (
              <span className="rounded-full bg-[#fdecec] px-3 py-1 text-sm font-bold text-[#dd080c] dark:bg-[#2e1416]">
                ● Maintenance mode ON — public site hidden
              </span>
            ) : (
              <span className="rounded-full bg-[#e6f2ea] px-3 py-1 text-sm font-bold text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]">
                ● Live — public site showing normally
              </span>
            )}
            <button
              type="button"
              className={maintenanceOn ? btnPrimary : btnDanger}
              disabled={toggling}
              onClick={handleToggleClick}
            >
              {toggling
                ? "Working…"
                : maintenanceOn
                  ? "Turn maintenance mode OFF"
                  : "Turn maintenance mode ON"}
            </button>
            <button
              type="button"
              className={btnGhost}
              disabled={loading}
              onClick={() => void loadSettings()}
            >
              Refresh status
            </button>
          </div>
        )}

        {confirmEnable && !maintenanceOn && (
          <div className="mt-4 rounded-xl border border-[#dd080c] bg-[#fdecec] p-4 dark:bg-[#2e1416]">
            <p className="text-sm font-bold text-[#dd080c]">
              Are you sure? This replaces the public front page with the
              maintenance notice for every visitor.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className={btnDanger}
                disabled={toggling}
                onClick={() => void applyToggle(true)}
              >
                Yes, turn maintenance mode ON
              </button>
              <button
                type="button"
                className={btnGhost}
                disabled={toggling}
                onClick={() => setConfirmEnable(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Preview of the public maintenance notice */}
      <div className={cardCls}>
        <h2 className="mb-1 text-base font-bold text-[var(--text)]">
          Preview — what visitors see when maintenance mode is on
        </h2>
        <p className="mb-3 text-xs text-[var(--dim)]">
          This is the notice the public App shows in place of the front
          page (fetched via getSiteSettings on load).
        </p>
        <div className="overflow-hidden rounded-xl border border-[var(--border)]">
          <div className="bg-[#095220] px-4 py-3 text-center">
            <span className="text-lg font-black tracking-tight text-white">
              The Bangladesh Times
            </span>
          </div>
          <div className="bg-[var(--bg)] px-4 py-8 text-center">
            <p className="text-xl font-black text-[var(--text)]">
              We&rsquo;ll be back soon
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--dim)]">
              The Bangladesh Times is temporarily down for maintenance.
              Please check back shortly — our latest news will be back
              with you soon.
            </p>
            <p className="mt-4 text-xs font-semibold text-[#095220]">
              thebangladeshtimes.asf.run
            </p>
          </div>
        </div>
      </div>

      {/* System health summary */}
      <div className={cardCls}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--text)]">
            System health
          </h2>
          <button
            type="button"
            className={btnGhost}
            disabled={healthLoading}
            onClick={() => void loadHealth()}
          >
            Refresh health
          </button>
        </div>
        {healthLoading ? (
          <p className="text-sm text-[var(--dim)]">Checking system health…</p>
        ) : healthError ? (
          <p className="text-sm font-semibold text-[#dd080c]">{healthError}</p>
        ) : !health ? (
          <p className="text-sm text-[var(--dim)]">No health data returned.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[var(--border)] p-3">
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
                Overall status
              </p>
              <p
                className={`mt-1 text-lg font-black ${
                  healthOk === false
                    ? "text-[#dd080c]"
                    : healthOk === true
                      ? "text-[#095220]"
                      : "text-[var(--text)]"
                }`}
              >
                {health.status ? String(health.status) : "Unknown"}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border)] p-3">
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
                Uptime
              </p>
              <p className="mt-1 text-lg font-black text-[var(--text)]">
                {typeof health.uptime === "string"
                  ? health.uptime
                  : fmtUptime(health.uptimeSeconds)}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border)] p-3">
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
                Database
              </p>
              <p className="mt-1 text-lg font-black text-[var(--text)]">
                {health.database ? String(health.database) : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border)] p-3">
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
                Version
              </p>
              <p className="mt-1 text-lg font-black text-[var(--text)]">
                {health.version ? String(health.version) : "—"}
              </p>
            </div>
          </div>
        )}
        {health && health.checks && health.checks.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--dim)]">
                  <th className="py-2 pr-3">Check</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Detail</th>
                </tr>
              </thead>
              <tbody>
                {health.checks.map((c) => (
                  <tr
                    key={c.name}
                    className="border-b border-[var(--border)] last:border-0"
                  >
                    <td className="py-2 pr-3 font-semibold text-[var(--text)]">
                      {c.name}
                    </td>
                    <td className="py-2 pr-3">
                      {["ok", "healthy", "up", "pass"].includes(
                        c.status.toLowerCase(),
                      ) ? (
                        <span className="rounded-full bg-[#e6f2ea] px-2 py-0.5 text-xs font-bold text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]">
                          {c.status}
                        </span>
                      ) : (
                        <span className="rounded-full bg-[#fdecec] px-2 py-0.5 text-xs font-bold text-[#dd080c] dark:bg-[#2e1416]">
                          {c.status}
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-xs text-[var(--dim)]">
                      {c.detail ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Who toggled it last */}
      <div className={cardCls}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--text)]">
            Maintenance toggle history
          </h2>
          <button
            type="button"
            className={btnGhost}
            disabled={logLoading}
            onClick={() => void loadToggleLog()}
          >
            Refresh log
          </button>
        </div>
        <p className="mb-3 text-xs text-[var(--dim)]">
          From the admin audit log — every maintenance-mode change is
          recorded there with who made it and when.
        </p>
        {logLoading ? (
          <p className="text-sm text-[var(--dim)]">Loading history…</p>
        ) : logError ? (
          <p className="text-sm font-semibold text-[#dd080c]">{logError}</p>
        ) : toggleLog.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">
            No maintenance-mode changes recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--dim)]">
                  <th className="py-2 pr-3">When</th>
                  <th className="py-2 pr-3">Who</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2">Details</th>
                </tr>
              </thead>
              <tbody>
                {toggleLog.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-[var(--border)] last:border-0"
                  >
                    <td className="py-2 pr-3 text-xs text-[var(--dim)]">
                      {fmtDate(row.createdAt)}
                    </td>
                    <td className="py-2 pr-3 font-semibold text-[var(--text)]">
                      {row.actorName ?? row.actorEmail ?? "Unknown"}
                      {row.actorName && row.actorEmail && (
                        <span className="block text-xs font-normal text-[var(--dim)]">
                          {row.actorEmail}
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs text-[var(--text)]">
                      {row.action}
                    </td>
                    <td className="py-2 text-xs text-[var(--dim)]">
                      {row.details ?? "—"}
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
