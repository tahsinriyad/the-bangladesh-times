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

type SiteMode = "normal" | "maintenance" | "under_attack" | "freeze";

const SITE_MODES: {
  mode: SiteMode;
  label: string;
  tagline: string;
  detail: string;
}[] = [
  {
    mode: "normal",
    label: "Normal",
    tagline: "Everything live",
    detail:
      "News, refresh, comments, reactions, newsletter and contact all work as usual.",
  },
  {
    mode: "maintenance",
    label: "Maintenance Mode",
    tagline: "Only the admin works",
    detail:
      "Every public page shows only a big red maintenance notice — no news at all. The admin panel keeps working.",
  },
  {
    mode: "under_attack",
    label: "Under Attack Mode",
    tagline: "News readable, max protection",
    detail:
      "News stays readable, but no new feeds are fetched, and comments + contact messages need the site's own robot check. A small red notice shows on the public site.",
  },
  {
    mode: "freeze",
    label: "Freeze Mode",
    tagline: "Site paused",
    detail:
      "All activity stops: no new news, no comments, reactions or newsletter signups. The cached news stays visible, frozen, under a red paused notice. The admin panel keeps working.",
  },
];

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
  adminSetSiteMode(args: {
    token: string;
    mode: SiteMode;
  }): Promise<{ ok: boolean; siteMode?: SiteMode; maintenanceMode?: boolean }>;
  adminAuditLogs(args: {
    token: string;
    search?: string;
    page?: number;
  }): Promise<{ logs: AuditLogRow[]; total?: number }>;
  adminSystemHealth(args: { token: string }): Promise<HealthData>;
}

const adminApi = api as unknown as AdminApi;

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

function readSiteMode(settings: SettingsMap): SiteMode {
  const raw = settings["site_mode"] ?? settings["siteMode"];
  if (
    raw === "normal" ||
    raw === "maintenance" ||
    raw === "under_attack" ||
    raw === "freeze"
  ) {
    return raw;
  }
  return readMaintenanceMode(settings) ? "maintenance" : "normal";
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
  const [siteMode, setSiteMode] = useState<SiteMode | null>(null);
  const [confirmMode, setConfirmMode] = useState<SiteMode | null>(null);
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
      setSiteMode(readSiteMode(res.settings ?? {}));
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
        search: "site_mode",
        page: 1,
      });
      const rows = (res.logs ?? []).filter((row) =>
        row.action.toLowerCase().includes("maintenance") ||
        row.action.toLowerCase().includes("site_mode"),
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

  async function applyMode(mode: SiteMode) {
    setToggling(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.adminSetSiteMode({ token, mode });
      const next = res.siteMode ?? mode;
      setSiteMode(next);
      setConfirmMode(null);
      setNotice(
        next === "normal"
          ? "Normal mode — the public site is fully live again."
          : next === "maintenance"
            ? "Maintenance mode is ON — the public site shows only the red maintenance notice. The admin panel keeps working."
            : next === "under_attack"
              ? "Under Attack Mode is ON — news stays readable, no new feeds are fetched, and comments/messages need the robot check."
              : "Freeze Mode is ON — the site is paused: no new news, comments, reactions or signups. Cached news stays visible, frozen.",
      );
      await loadToggleLog();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to change site mode.");
    } finally {
      setToggling(false);
    }
  }

  function handleModeClick(mode: SiteMode) {
    if (siteMode === null || toggling || mode === siteMode) return;
    // Any non-normal mode hides or limits the public site: require
    // explicit confirmation. Returning to Normal applies at once.
    if (mode === "normal") {
      void applyMode(mode);
      return;
    }
    setConfirmMode(mode);
    setNotice(null);
    setError(null);
  }

  const currentLabel =
    siteMode === null
      ? null
      : SITE_MODES.find((m) => m.mode === siteMode)?.label ?? siteMode;

  const healthOk =
    health?.status === undefined
      ? null
      : ["ok", "healthy", "up"].includes(String(health.status).toLowerCase());
  // H20 / M2: adminSystemHealth now returns structured health — use
  // it. The old code read health.database (an object) as a string,
  // which rendered "[object Object]", and health.status was never
  // sent, so this panel always said "Unknown".
  const healthDb = (
    health as unknown as {
      db?: { ok?: boolean; latencyMs?: number | null; error?: string | null };
      feedStale?: boolean;
      uptimeNote?: string | null;
    } | null
  )?.db;
  const healthUptimeNote = (
    health as unknown as { uptimeNote?: string | null } | null
  )?.uptimeNote;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Maintenance</h1>
      <p className="text-sm text-[var(--dim)]">
        Site modes and system health for The Bangladesh Times. The public
        site at thebangladeshtimes.asf.run is untouched while the mode is
        Normal; the other modes hide or limit it as described below.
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
          ⚠ Non-normal modes hide or limit the public site
        </h2>
        <p className="mt-1 text-sm font-semibold text-[#7a1d1f] dark:text-[#f3b8ba]">
          Maintenance mode hides every public page behind one red notice —
          no news at all. Freeze pauses all activity. Under Attack keeps
          the news readable but stops new feeds and asks commenters for a
          robot check. The admin panel itself keeps working in every mode,
          so you can always switch back to Normal.
        </p>
      </div>

      {/* Current mode + 4-mode switch */}
      <div className={cardCls}>
        <h2 className="mb-3 text-base font-bold text-[var(--text)]">
          Site mode
        </h2>
        {loading || siteMode === null ? (
          <p className="text-sm text-[var(--dim)]">Loading current mode…</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={`rounded-full px-3 py-1 text-sm font-bold ${
                  siteMode === "normal"
                    ? "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]"
                    : "bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416]"
                }`}
              >
                ● Current mode: {currentLabel}
                {siteMode === "normal" ? " — public site live" : ""}
              </span>
              <button
                type="button"
                className={btnGhost}
                disabled={loading}
                onClick={() => void loadSettings()}
              >
                Refresh status
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {SITE_MODES.map((m) => {
                const active = m.mode === siteMode;
                return (
                  <button
                    key={m.mode}
                    type="button"
                    disabled={toggling || active}
                    onClick={() => handleModeClick(m.mode)}
                    className={`rounded-xl border-2 p-3 text-left transition ${
                      active
                        ? m.mode === "normal"
                          ? "border-[#095220] bg-[#e6f2ea] dark:bg-[#14301f]"
                          : "border-[#dd080c] bg-[#fdecec] dark:bg-[#2e1416]"
                        : "border-[var(--border)] bg-[var(--bg)] hover:border-[#095220]"
                    } disabled:opacity-70`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black text-[var(--text)]">
                        {m.label}
                      </span>
                      {active ? (
                        <span className="rounded-full bg-[#095220] px-2 py-0.5 text-[11px] font-bold text-white">
                          ACTIVE
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-xs font-bold text-[var(--dim)]">
                      {m.tagline}
                    </span>
                    <span className="mt-1 block text-xs leading-relaxed text-[var(--text)]">
                      {m.detail}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {confirmMode && confirmMode !== siteMode && (
          <div className="mt-4 rounded-xl border border-[#dd080c] bg-[#fdecec] p-4 dark:bg-[#2e1416]">
            <p className="text-sm font-bold text-[#dd080c]">
              Are you sure? Switching to{" "}
              {SITE_MODES.find((m) => m.mode === confirmMode)?.label} will
              change what every visitor sees right away.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className={btnDanger}
                disabled={toggling}
                onClick={() => void applyMode(confirmMode)}
              >
                Yes, switch to{" "}
                {SITE_MODES.find((m) => m.mode === confirmMode)?.label}
              </button>
              <button
                type="button"
                className={btnGhost}
                disabled={toggling}
                onClick={() => setConfirmMode(null)}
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
              {healthUptimeNote && (
                <p className="mt-1 text-xs text-[var(--dim)]">
                  {healthUptimeNote}
                </p>
              )}
            </div>
            <div className="rounded-xl border border-[var(--border)] p-3">
              <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
                Database
              </p>
              <p className="mt-1 text-lg font-black text-[var(--text)]">
                {healthDb
                  ? healthDb.ok
                    ? `OK${typeof healthDb.latencyMs === "number" ? ` (${healthDb.latencyMs} ms)` : ""}`
                    : "ERROR"
                  : health.database
                    ? String(health.database)
                    : "—"}
              </p>
              {healthDb?.error && (
                <p className="mt-1 text-xs font-semibold text-[#dd080c]">
                  {healthDb.error}
                </p>
              )}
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
            Site mode change history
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
          From the admin audit log — every site-mode change is recorded
          there with who made it and when.
        </p>
        {logLoading ? (
          <p className="text-sm text-[var(--dim)]">Loading history…</p>
        ) : logError ? (
          <p className="text-sm font-semibold text-[#dd080c]">{logError}</p>
        ) : toggleLog.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">
            No site-mode changes recorded yet.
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
