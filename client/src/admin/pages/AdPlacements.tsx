// Admin — Ad Placements (worker D, Sector D).
// Visual map of the site's ad slots: homepage top, between sections,
// story top, story middle, sidebar, footer. Each slot shows its assigned
// ad (or empty), its schedule and its status, with enable/disable per
// slot, plus per-ad internal view/click counters.
//
// IMPORTANT — house ads saved here render LIVE on the public site in
// their slot while enabled and inside their schedule (listActiveAds).
// No third-party ad network is involved: only the owner's own house
// ads, added in the panel, are ever shown to readers.
//
// Actions are the spec's exact names from ADMIN-PLAN.md
// (server/src/admin-actions.ts, worker A). The request/response shapes
// below are spec-derived stubs following the Newsletter page precedent:
// worker A's backend files do not exist yet, so these types are inferred
// from the plan's prose plus the `ads` table in server/src/schema.ts
// (id, name, slot, code, active, impressions, clicks, createdAt,
// updatedAt). Reconcile against worker A's zod schemas when they land.
//
// Known gap: the `ads` table has NO schedule columns (no start/end
// dates), so a slot's schedule is shown as "not set" — an enabled ad has
// no date window until scheduling is added to the schema (worker A).

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

/* ------------------------------ slot map ------------------------------- */

type AdSlotKey =
  | "homepage-top"
  | "between-sections"
  | "story-top"
  | "story-middle"
  | "sidebar"
  | "footer";

interface SlotDef {
  key: AdSlotKey;
  label: string;
  where: string;
}

const SLOTS: SlotDef[] = [
  {
    key: "homepage-top",
    label: "Homepage top",
    where: "Front page · above the top stories",
  },
  {
    key: "between-sections",
    label: "Between sections",
    where: "Front page · between news sections",
  },
  {
    key: "story-top",
    label: "Story top",
    where: "Article page · above the story body",
  },
  {
    key: "story-middle",
    label: "Story middle",
    where: "Article page · inside the story body",
  },
  {
    key: "sidebar",
    label: "Sidebar",
    where: "Article + section pages · right-hand column",
  },
  {
    key: "footer",
    label: "Footer",
    where: "Every page · above the footer",
  },
];

function slotDef(key: string): SlotDef | undefined {
  return SLOTS.find((s) => s.key === key);
}

/* ------------------------------- ad types ------------------------------ */

interface Ad {
  id: number;
  name: string;
  slot: string;
  code: string;
  active: number | boolean;
  impressions: number;
  clicks: number;
  createdAt?: string | number | null;
  updatedAt?: string | number | null;
}

interface AdStat {
  adId?: number;
  id?: number;
  views?: number;
  impressions?: number;
  clicks: number;
}

interface AdminApi {
  adminMe(args: { token: string }): Promise<{
    ok: boolean;
    user?: { id: number; role: string } | null;
  }>;
  adminListAds(args: { token: string }): Promise<{ ads: Ad[] }>;
  adminSaveAd(args: {
    token: string;
    id?: number;
    name: string;
    slot: string;
    code: string;
    active: number;
  }): Promise<{ ad?: Ad; ok?: boolean }>;
  adminAdStats(args: { token: string }): Promise<{ stats: AdStat[] }>;
}

const adminApi = api as unknown as AdminApi;

/* --------------------------------- style --------------------------------- */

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

function getToken(prop?: string): string {
  return prop ?? localStorage.getItem("tbt-admin-token") ?? "";
}

function isActive(ad: Ad): boolean {
  return ad.active === 1 || ad.active === true;
}

function fmtCount(n: number): string {
  return n.toLocaleString("en-US");
}

export default function AdPlacementsPage({
  token: tokenProp,
}: {
  token?: string;
}) {
  const token = getToken(tokenProp);
  const [ads, setAds] = useState<Ad[]>([]);
  const [stats, setStats] = useState<Record<number, { views: number; clicks: number }>>({});
  const [statsNote, setStatsNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [savingSlot, setSavingSlot] = useState<AdSlotKey | null>(null);

  // Inline assign/edit form state (one slot at a time).
  const [editingSlot, setEditingSlot] = useState<AdSlotKey | null>(null);
  const [editName, setEditName] = useState("");
  const [editCode, setEditCode] = useState("");
  const [editActive, setEditActive] = useState(true);
  // Only a Super Admin may save custom ad HTML (the server refuses
  // it from anyone else and sanitises even a Super Admin's HTML);
  // everyone else assigns image/link ads from the Ads page.
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setStatsNote(null);
    try {
      const res = await adminApi.adminListAds({ token });
      const list = res.ads ?? [];
      setAds(list);
      const me = await adminApi.adminMe({ token }).catch(() => null);
      setIsSuperAdmin(me?.user?.role === "super_admin");
      // Internal counters: prefer adminAdStats when it answers; fall
      // back to the counters stored on each ad row.
      try {
        const statRes = await adminApi.adminAdStats({ token });
        const merged: Record<number, { views: number; clicks: number }> = {};
        for (const s of statRes.stats ?? []) {
          const id = s.adId ?? s.id;
          if (id === undefined) continue;
          merged[id] = {
            views: s.views ?? s.impressions ?? 0,
            clicks: s.clicks ?? 0,
          };
        }
        setStats(merged);
      } catch {
        setStats({});
        setStatsNote(
          "Live stats lookup did not answer — showing the counters stored on each ad.",
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load ad placements.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  function adForSlot(key: AdSlotKey): Ad | undefined {
    return ads.find((a) => a.slot === key);
  }

  function countersFor(ad: Ad): { views: number; clicks: number } {
    const s = stats[ad.id];
    if (s) return s;
    return { views: ad.impressions ?? 0, clicks: ad.clicks ?? 0 };
  }

  function startEdit(slot: AdSlotKey) {
    const existing = adForSlot(slot);
    setEditingSlot(slot);
    setEditName(existing?.name ?? "");
    setEditCode(existing?.code ?? "");
    setEditActive(existing ? isActive(existing) : true);
    setError(null);
    setNotice(null);
  }

  async function handleSaveSlot(slot: AdSlotKey) {
    const existing = adForSlot(slot);
    if (!editName.trim()) {
      setError("Give the ad a name before saving.");
      return;
    }
    setSavingSlot(slot);
    setError(null);
    setNotice(null);
    try {
      await adminApi.adminSaveAd({
        token,
        id: existing?.id,
        name: editName.trim(),
        slot,
        // Non-Super Admins never submit HTML: the stored code is
        // re-sent unchanged (the server allows that) so enable/disable
        // keeps working for them.
        code: isSuperAdmin ? editCode : (existing?.code ?? ""),
        active: editActive ? 1 : 0,
      });
      setNotice(
        existing
          ? `“${editName.trim()}” saved for the ${slotDef(slot)?.label ?? slot} slot.`
          : `“${editName.trim()}” assigned to the ${slotDef(slot)?.label ?? slot} slot.`,
      );
      setEditingSlot(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save the ad.");
    } finally {
      setSavingSlot(null);
    }
  }

  async function handleToggle(ad: Ad) {
    setBusyId(ad.id);
    setError(null);
    setNotice(null);
    try {
      await adminApi.adminSaveAd({
        token,
        id: ad.id,
        name: ad.name,
        slot: ad.slot,
        code: ad.code,
        active: isActive(ad) ? 0 : 1,
      });
      setNotice(
        `“${ad.name}” ${isActive(ad) ? "disabled" : "enabled"} — placement recorded only, nothing changed on the public site.`,
      );
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to change the slot status.",
      );
    } finally {
      setBusyId(null);
    }
  }

  const filled = SLOTS.filter((s) => adForSlot(s.key)).length;
  const enabled = SLOTS.filter((s) => {
    const ad = adForSlot(s.key);
    return ad && isActive(ad);
  }).length;
  const totalViews = ads.reduce((sum, a) => sum + countersFor(a).views, 0);
  const totalClicks = ads.reduce((sum, a) => sum + countersFor(a).clicks, 0);

  function renderSlotCard(slot: SlotDef) {
    const ad = adForSlot(slot.key);
    const editing = editingSlot === slot.key;
    const counters = ad ? countersFor(ad) : null;
    const statusLabel = !ad
      ? "Empty"
      : isActive(ad)
        ? "Enabled"
        : "Disabled";
    const statusCls = !ad
      ? "bg-[var(--space-surface-alt)] text-[var(--dim)]"
      : isActive(ad)
        ? "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]"
        : "bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416] dark:text-[#fda4a7]";
    return (
      <div key={slot.key} className={cardCls}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[var(--text)]">
              {slot.label}
            </h3>
            <p className="text-xs text-[var(--dim)]">{slot.where}</p>
          </div>
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusCls}`}
          >
            {statusLabel}
          </span>
        </div>

        {ad ? (
          <div className="mt-3 space-y-1 text-sm">
            <p className="font-semibold text-[var(--text)]">{ad.name}</p>
            <p className="text-xs text-[var(--dim)]">
              Schedule: — (no schedule stored yet)
            </p>
            {counters ? (
              <p className="text-xs text-[var(--dim)] tabular-nums">
                Internal counters — {fmtCount(counters.views)} views ·{" "}
                {fmtCount(counters.clicks)} clicks
              </p>
            ) : null}
          </div>
        ) : (
          <p className="mt-3 text-sm text-[var(--dim)]">
            Empty — no ad assigned to this slot.
          </p>
        )}

        {editing ? (
          <form
            className="mt-3 space-y-3 border-t border-[var(--border)] pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveSlot(slot.key);
            }}
          >
            <input
              className={inputCls}
              placeholder="Ad name (e.g. Homepage Leaderboard)"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
            {isSuperAdmin ? (
              <textarea
                className={`${inputCls} min-h-[72px] font-mono text-xs`}
                placeholder="Ad code / tag (renders on the public site when this ad is enabled)"
                value={editCode}
                onChange={(e) => setEditCode(e.target.value)}
              />
            ) : (
              <p className="text-xs text-[var(--dim)]">
                Custom HTML is available to Super Admins only (and is
                sanitised before it renders). Use the Ads page&apos;s
                image + link fields for this slot instead.
              </p>
            )}
            <label className="flex items-center gap-2 text-sm text-[var(--text)]">
              <input
                type="checkbox"
                checked={editActive}
                onChange={(e) => setEditActive(e.target.checked)}
                className="h-4 w-4 accent-[#095220]"
              />
              Enabled (records the placement; shows nothing to readers)
            </label>
            <div className="flex gap-2">
              <button
                type="submit"
                className={btnPrimary}
                disabled={savingSlot === slot.key}
              >
                {savingSlot === slot.key
                  ? "Saving…"
                  : ad
                    ? "Save changes"
                    : "Assign ad"}
              </button>
              <button
                type="button"
                className={btnGhost}
                disabled={savingSlot === slot.key}
                onClick={() => setEditingSlot(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {ad ? (
              <button
                type="button"
                className={isActive(ad) ? btnDanger : btnPrimary}
                disabled={busyId === ad.id}
                onClick={() => void handleToggle(ad)}
              >
                {busyId === ad.id
                  ? "Saving…"
                  : isActive(ad)
                    ? "Disable slot"
                    : "Enable slot"}
              </button>
            ) : null}
            <button
              type="button"
              className={btnGhost}
              onClick={() => startEdit(slot.key)}
            >
              {ad ? "Edit ad" : "Assign ad"}
            </button>
          </div>
        )}
      </div>
    );
  }

  // SLOTS is a fixed 6-entry list; the `!` asserts what the literal guarantees.
  const homepageTop = SLOTS[0]!;
  const betweenSections = SLOTS[1]!;
  const storyTop = SLOTS[2]!;
  const storyMiddle = SLOTS[3]!;
  const sidebar = SLOTS[4]!;
  const footer = SLOTS[5]!;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Ad Placements</h1>
      <p className="text-sm text-[var(--dim)]">
        A visual map of every ad slot on the site. Assign an ad to a slot,
        or enable / disable the slot — all from here.
      </p>

      {/* No live ad network — stated on the page, not buried. */}
      <div
        role="note"
        className="rounded-xl border-2 border-[#dd080c] bg-[#fdecec] px-4 py-3 text-sm text-[#8f0609] dark:bg-[#2e1416] dark:text-[#fda4a7]"
      >
        <p className="font-bold">
          House ads from this panel render live on the public site.
        </p>
        <p className="mt-1">
          An ad assigned to a slot shows to readers in that slot while it
          is enabled and inside its schedule. No third-party ad network
          is involved — only the house ads added here.
        </p>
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
      {statsNote && (
        <p className="text-xs text-[var(--dim)]">{statsNote}</p>
      )}

      {loading ? (
        <p className="py-8 text-center text-sm text-[var(--dim)]">Loading…</p>
      ) : (
        <>
          {/* Summary */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className={cardCls}>
              <p className="text-xs font-semibold tracking-wide text-[var(--dim)] uppercase">
                Slots filled
              </p>
              <p className="mt-1 text-2xl font-bold text-[var(--text)] tabular-nums">
                {filled} / {SLOTS.length}
              </p>
            </div>
            <div className={cardCls}>
              <p className="text-xs font-semibold tracking-wide text-[var(--dim)] uppercase">
                Slots enabled
              </p>
              <p className="mt-1 text-2xl font-bold text-[var(--text)] tabular-nums">
                {enabled} / {SLOTS.length}
              </p>
            </div>
            <div className={cardCls}>
              <p className="text-xs font-semibold tracking-wide text-[var(--dim)] uppercase">
                Total views
              </p>
              <p className="mt-1 text-2xl font-bold text-[var(--text)] tabular-nums">
                {fmtCount(totalViews)}
              </p>
              <p className="text-xs text-[var(--dim)]">Internal count only</p>
            </div>
            <div className={cardCls}>
              <p className="text-xs font-semibold tracking-wide text-[var(--dim)] uppercase">
                Total clicks
              </p>
              <p className="mt-1 text-2xl font-bold text-[var(--text)] tabular-nums">
                {fmtCount(totalClicks)}
              </p>
              <p className="text-xs text-[var(--dim)]">Internal count only</p>
            </div>
          </div>

          {/* Site map: homepage strip, then story + sidebar, then footer. */}
          <div className="space-y-3">
            <p className="text-xs font-bold tracking-wide text-[var(--dim)] uppercase">
              Site map — where each slot sits on the page
            </p>
            {renderSlotCard(homepageTop)}
            {renderSlotCard(betweenSections)}
            <div className="grid gap-3 lg:grid-cols-3">
              <div className="space-y-3 lg:col-span-2">
                {renderSlotCard(storyTop)}
                {renderSlotCard(storyMiddle)}
              </div>
              <div>{renderSlotCard(sidebar)}</div>
            </div>
            {renderSlotCard(footer)}
          </div>

          <p className="text-xs text-[var(--dim)]">
            Schedule: the ads table stores no start / end dates yet, so every
            slot shows “no schedule stored yet” — an enabled ad has no date
            window. View / click counts are internal counters only, not ad
            network reporting.
          </p>
        </>
      )}
    </div>
  );
}
