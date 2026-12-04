// Admin — Ads (worker D).
// Create / edit / disable ads with placement, schedule and performance
// counters. Saved + enabled ads inside their schedule render LIVE on
// the public site in their slot (listActiveAds) — house ads only, no
// third-party network. Actions are the spec's exact names from
// ADMIN-PLAN.md (server/src/admin-actions.ts, worker A).

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

interface Ad {
  id: number;
  name: string;
  placement: string;
  imageUrl?: string | null;
  targetUrl?: string | null;
  startsAt?: string | number | null;
  endsAt?: string | number | null;
  enabled: boolean;
  impressions: number;
  clicks: number;
  createdAt: string | number | null;
}

interface AdminApi {
  adminListAds(args: { token: string }): Promise<{ ads: Ad[] }>;
  adminSaveAd(args: {
    token: string;
    id?: number;
    name: string;
    placement: string;
    imageUrl?: string;
    targetUrl?: string;
    startsAt?: string | null;
    endsAt?: string | null;
    enabled: boolean;
  }): Promise<{ ad?: Ad; ok?: boolean }>;
  adminDeleteAd(args: { token: string; id: number }): Promise<{ ok: boolean }>;
  adminAdStats(args: { token: string; id?: number }): Promise<{
    stats: { id: number; impressions: number; clicks: number }[];
  }>;
}

const adminApi = api as unknown as AdminApi;

const PLACEMENTS = [
  "homepage-top",
  "homepage-middle",
  "article-top",
  "article-bottom",
  "sidebar",
  "footer",
] as const;

const PLACEMENT_LABELS: Record<string, string> = {
  "homepage-top": "Homepage — top",
  "homepage-middle": "Homepage — middle",
  "article-top": "Article — top",
  "article-bottom": "Article — bottom",
  sidebar: "Sidebar",
  footer: "Footer",
};

const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]";
const btnPrimary =
  "rounded-lg bg-[#095220] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a6b2a] disabled:opacity-50";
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
  });
}

function toDateInput(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function adStatus(a: Ad, now: number): string {
  if (!a.enabled) return "Disabled";
  if (a.startsAt && new Date(a.startsAt).getTime() > now) return "Scheduled";
  if (a.endsAt && new Date(a.endsAt).getTime() < now) return "Expired";
  return "Active";
}

export default function AdsPage({ token: tokenProp }: { token?: string }) {
  const token = getToken(tokenProp);
  const [ads, setAds] = useState<Ad[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [editing, setEditing] = useState<Ad | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [placement, setPlacement] = useState<string>("homepage-top");
  const [imageUrl, setImageUrl] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [enabled, setEnabled] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.adminListAds({ token });
      setAds(res.ads ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load ads.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function refreshStats() {
    setError(null);
    try {
      const res = await adminApi.adminAdStats({ token });
      const byId = new Map(res.stats.map((s) => [s.id, s]));
      setAds((prev) =>
        prev.map((a) => {
          const s = byId.get(a.id);
          return s
            ? { ...a, impressions: s.impressions, clicks: s.clicks }
            : a;
        }),
      );
      setNotice("Performance counters refreshed.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to refresh stats.");
    }
  }

  function startCreate() {
    setEditing(null);
    setName("");
    setPlacement("homepage-top");
    setImageUrl("");
    setTargetUrl("");
    setStartsAt("");
    setEndsAt("");
    setEnabled(true);
    setShowForm(true);
    setNotice(null);
    setError(null);
  }

  function startEdit(a: Ad) {
    setEditing(a);
    setName(a.name);
    setPlacement(a.placement);
    setImageUrl(a.imageUrl ?? "");
    setTargetUrl(a.targetUrl ?? "");
    setStartsAt(toDateInput(a.startsAt));
    setEndsAt(toDateInput(a.endsAt));
    setEnabled(a.enabled);
    setShowForm(true);
    setNotice(null);
    setError(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!name.trim()) {
      setError("Ad name is required.");
      return;
    }
    try {
      await adminApi.adminSaveAd({
        token,
        ...(editing ? { id: editing.id } : {}),
        name: name.trim(),
        placement,
        imageUrl: imageUrl.trim() || undefined,
        targetUrl: targetUrl.trim() || undefined,
        startsAt: startsAt || null,
        endsAt: endsAt || null,
        enabled,
      });
      setNotice(editing ? `Ad “${name.trim()}” updated.` : `Ad “${name.trim()}” created.`);
      setShowForm(false);
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save ad.");
    }
  }

  async function handleToggle(a: Ad) {
    setBusyId(a.id);
    setError(null);
    setNotice(null);
    try {
      await adminApi.adminSaveAd({
        token,
        id: a.id,
        name: a.name,
        placement: a.placement,
        enabled: !a.enabled,
      });
      setNotice(a.enabled ? `Ad “${a.name}” disabled.` : `Ad “${a.name}” enabled.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update ad.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(a: Ad) {
    if (!window.confirm(`Delete ad “${a.name}” permanently?`)) return;
    setBusyId(a.id);
    setError(null);
    setNotice(null);
    try {
      await adminApi.adminDeleteAd({ token, id: a.id });
      setNotice(`Ad “${a.name}” deleted.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete ad.");
    } finally {
      setBusyId(null);
    }
  }

  const now = Date.now();

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Ads</h1>
      <p className="text-sm text-[var(--dim)]">
        Manage ad slots, schedules and internal performance counters.
        Custom HTML for a slot is set from Ad Placements and is
        available to Super Admins only (and sanitised before it renders).
      </p>
      <div className="rounded-xl border border-[#095220] bg-[#e6f2ea] px-4 py-3 text-sm font-semibold text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]">
        Ads saved here go live on the public site in their slot while
        they are enabled and inside their schedule — disabling or
        deleting one removes it from the site at once.
      </div>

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

      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnPrimary} onClick={startCreate}>
          + New ad
        </button>
        <button type="button" className={btnGhost} onClick={() => void refreshStats()}>
          Refresh performance counters
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className={cardCls}>
          <h2 className="mb-3 text-base font-bold text-[var(--text)]">
            {editing ? `Edit ad — ${editing.name}` : "New ad"}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              className={inputCls}
              placeholder="Ad name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <label className="text-sm font-semibold text-[var(--text)]">
              Placement
              <select
                className={`${inputCls} mt-1`}
                value={placement}
                onChange={(e) => setPlacement(e.target.value)}
              >
                {PLACEMENTS.map((p) => (
                  <option key={p} value={p}>
                    {PLACEMENT_LABELS[p]}
                  </option>
                ))}
              </select>
            </label>
            <input
              className={inputCls}
              placeholder="Image URL"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
            />
            <input
              className={inputCls}
              placeholder="Target URL (where a click goes)"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
            />
            <label className="text-sm font-semibold text-[var(--text)]">
              Starts
              <input
                type="date"
                className={`${inputCls} mt-1`}
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
              />
            </label>
            <label className="text-sm font-semibold text-[var(--text)]">
              Ends
              <input
                type="date"
                className={`${inputCls} mt-1`}
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
              />
            </label>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#095220]"
            />
            Enabled
          </label>
          <div className="mt-4 flex gap-2">
            <button type="submit" className={btnPrimary}>
              {editing ? "Save changes" : "Create ad"}
            </button>
            <button
              type="button"
              className={btnGhost}
              onClick={() => {
                setShowForm(false);
                setEditing(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className={cardCls}>
        <h2 className="mb-3 text-base font-bold text-[var(--text)]">
          All ads ({ads.length})
        </h2>
        {loading ? (
          <p className="text-sm text-[var(--dim)]">Loading…</p>
        ) : ads.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">No ads yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--dim)]">
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Placement</th>
                  <th className="py-2 pr-3">Schedule</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Impressions</th>
                  <th className="py-2 pr-3">Clicks</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {ads.map((a) => {
                  const status = adStatus(a, now);
                  return (
                    <tr
                      key={a.id}
                      className="border-b border-[var(--border)] last:border-0"
                    >
                      <td className="py-2 pr-3 font-semibold text-[var(--text)]">
                        {a.name}
                        {a.targetUrl && (
                          <span className="block max-w-[220px] truncate text-xs font-normal text-[var(--dim)]">
                            → {a.targetUrl}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-[var(--text)]">
                        {PLACEMENT_LABELS[a.placement] ?? a.placement}
                      </td>
                      <td className="py-2 pr-3 text-xs text-[var(--dim)]">
                        {fmtDate(a.startsAt)} — {fmtDate(a.endsAt)}
                      </td>
                      <td className="py-2 pr-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                            status === "Active"
                              ? "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]"
                              : status === "Disabled" || status === "Expired"
                                ? "bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416]"
                                : "bg-[var(--space-surface-alt)] text-[var(--dim)]"
                          }`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="py-2 pr-3 font-mono text-[var(--text)]">
                        {a.impressions.toLocaleString("en-US")}
                      </td>
                      <td className="py-2 pr-3 font-mono text-[var(--text)]">
                        {a.clicks.toLocaleString("en-US")}
                      </td>
                      <td className="py-2">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className={btnGhost}
                            onClick={() => startEdit(a)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className={btnGhost}
                            disabled={busyId === a.id}
                            onClick={() => void handleToggle(a)}
                          >
                            {a.enabled ? "Disable" : "Enable"}
                          </button>
                          <button
                            type="button"
                            className={btnDanger}
                            disabled={busyId === a.id}
                            onClick={() => void handleDelete(a)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
