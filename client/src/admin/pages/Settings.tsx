// Admin — Settings (worker D).
// Site name / logo / favicon, social links, contact info, GA4 ID slot
// and maintenance mode. Actions are the spec's exact names from
// ADMIN-PLAN.md (server/src/admin-actions.ts, worker A).

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

export interface SiteSettings {
  siteName: string;
  logoUrl: string;
  faviconUrl: string;
  socialLinks: {
    facebook?: string;
    x?: string;
    youtube?: string;
    instagram?: string;
  };
  contactEmail: string;
  contactPhone: string;
  contactAddress: string;
  ga4Id: string;
  maintenanceMode: boolean;
  siteMode?: "normal" | "maintenance" | "under_attack" | "freeze";
}

interface AdminApi {
  adminGetSettings(args: { token: string }): Promise<{
    settings: SiteSettings;
  }>;
  adminSaveSettings(args: {
    token: string;
    settings: SiteSettings;
  }): Promise<{ ok: boolean; settings?: SiteSettings }>;
  adminSetMaintenance(args: {
    token: string;
    enabled: boolean;
  }): Promise<{
    ok: boolean;
    maintenanceMode?: boolean;
    siteMode?: SiteSettings["siteMode"];
  }>;
}

const adminApi = api as unknown as AdminApi;

const EMPTY_SETTINGS: SiteSettings = {
  siteName: "",
  logoUrl: "",
  faviconUrl: "",
  socialLinks: {},
  contactEmail: "",
  contactPhone: "",
  contactAddress: "",
  ga4Id: "",
  maintenanceMode: false,
  siteMode: "normal",
};

/** The server's settings carry maintenanceMessage (nullable); the
 * form has no such field, so drop it when applying server settings —
 * otherwise it rides along in the form state and the next save sends
 * null back, which used to fail the save. */
function pageSettings(
  s: SiteSettings & { maintenanceMessage?: unknown },
): SiteSettings {
  const { maintenanceMessage: _maintenanceMessage, ...rest } = s;
  void _maintenanceMessage;
  return {
    ...EMPTY_SETTINGS,
    ...rest,
    socialLinks: { ...(rest.socialLinks ?? {}) },
  };
}

const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]";
const btnPrimary =
  "rounded-lg bg-[#095220] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a6b2a] disabled:opacity-50";
const cardCls =
  "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm";

function getToken(prop?: string): string {
  return prop ?? localStorage.getItem("tbt-admin-token") ?? "";
}

export default function SettingsPage({
  token: tokenProp,
}: {
  token?: string;
}) {
  const token = getToken(tokenProp);
  const [settings, setSettings] = useState<SiteSettings>(EMPTY_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.adminGetSettings({ token });
      setSettings(pageSettings(res.settings));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load settings.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  function set<K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }

  function setSocial(key: keyof SiteSettings["socialLinks"], value: string) {
    setSettings((prev) => ({
      ...prev,
      socialLinks: { ...prev.socialLinks, [key]: value },
    }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.adminSaveSettings({ token, settings });
      // Apply what the server actually stored (it derives the mode
      // from site_mode, so the returned settings are the truth —
      // keeping the stale form state would let the next save
      // overwrite the mode with an old value).
      if (res.settings) {
        setSettings(pageSettings(res.settings));
      }
      setNotice("Settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  }

  async function handleMaintenanceToggle() {
    const next = !settings.maintenanceMode;
    if (
      next &&
      !window.confirm(
        "Turn on maintenance mode? The public front page will show a short maintenance notice instead of news until you turn it off.",
      )
    ) {
      return;
    }
    setToggling(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.adminSetMaintenance({ token, enabled: next });
      // The toggle and the mode are one value: update both from the
      // server's answer, or the form keeps a stale siteMode and the
      // next Save silently turns maintenance back off.
      setSettings((prev) => ({
        ...prev,
        maintenanceMode: res.maintenanceMode ?? next,
        siteMode: res.siteMode ?? (next ? "maintenance" : "normal"),
      }));
      setNotice(
        next
          ? "Maintenance mode ON — the public site shows a maintenance notice."
          : "Maintenance mode OFF — the public site is live again.",
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to change maintenance mode.",
      );
    } finally {
      setToggling(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Settings</h1>
      <p className="text-sm text-[var(--dim)]">
        Site identity, social links, contact info and analytics. The GA4
        field is only the Measurement ID slot — no tracking tag is added
        anywhere by this page.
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

      {loading ? (
        <p className="text-sm text-[var(--dim)]">Loading…</p>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          <section className={cardCls}>
            <h2 className="mb-3 text-base font-bold text-[var(--text)]">
              Site identity
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold text-[var(--text)]">
                Site name
                <input
                  className={`${inputCls} mt-1`}
                  value={settings.siteName}
                  onChange={(e) => set("siteName", e.target.value)}
                  placeholder="The Bangladesh Times"
                />
              </label>
              <label className="text-sm font-semibold text-[var(--text)]">
                Logo URL
                <input
                  className={`${inputCls} mt-1`}
                  value={settings.logoUrl}
                  onChange={(e) => set("logoUrl", e.target.value)}
                  placeholder="https://…/logo.png"
                />
              </label>
              <label className="text-sm font-semibold text-[var(--text)]">
                Favicon URL
                <input
                  className={`${inputCls} mt-1`}
                  value={settings.faviconUrl}
                  onChange={(e) => set("faviconUrl", e.target.value)}
                  placeholder="https://…/favicon.png"
                />
              </label>
            </div>
          </section>

          <section className={cardCls}>
            <h2 className="mb-3 text-base font-bold text-[var(--text)]">
              Social links
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold text-[var(--text)]">
                Facebook
                <input
                  className={`${inputCls} mt-1`}
                  value={settings.socialLinks.facebook ?? ""}
                  onChange={(e) => setSocial("facebook", e.target.value)}
                  placeholder="https://facebook.com/…"
                />
              </label>
              <label className="text-sm font-semibold text-[var(--text)]">
                X (Twitter)
                <input
                  className={`${inputCls} mt-1`}
                  value={settings.socialLinks.x ?? ""}
                  onChange={(e) => setSocial("x", e.target.value)}
                  placeholder="https://x.com/…"
                />
              </label>
              <label className="text-sm font-semibold text-[var(--text)]">
                YouTube
                <input
                  className={`${inputCls} mt-1`}
                  value={settings.socialLinks.youtube ?? ""}
                  onChange={(e) => setSocial("youtube", e.target.value)}
                  placeholder="https://youtube.com/…"
                />
              </label>
              <label className="text-sm font-semibold text-[var(--text)]">
                Instagram
                <input
                  className={`${inputCls} mt-1`}
                  value={settings.socialLinks.instagram ?? ""}
                  onChange={(e) => setSocial("instagram", e.target.value)}
                  placeholder="https://instagram.com/…"
                />
              </label>
            </div>
          </section>

          <section className={cardCls}>
            <h2 className="mb-3 text-base font-bold text-[var(--text)]">
              Contact info
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold text-[var(--text)]">
                Contact email
                <input
                  className={`${inputCls} mt-1`}
                  type="email"
                  value={settings.contactEmail}
                  onChange={(e) => set("contactEmail", e.target.value)}
                  placeholder="info@thebangladeshtimes.asf.run"
                />
              </label>
              <label className="text-sm font-semibold text-[var(--text)]">
                Contact phone
                <input
                  className={`${inputCls} mt-1`}
                  value={settings.contactPhone}
                  onChange={(e) => set("contactPhone", e.target.value)}
                />
              </label>
              <label className="text-sm font-semibold text-[var(--text)] sm:col-span-2">
                Address
                <input
                  className={`${inputCls} mt-1`}
                  value={settings.contactAddress}
                  onChange={(e) => set("contactAddress", e.target.value)}
                />
              </label>
            </div>
          </section>

          <section className={cardCls}>
            <h2 className="mb-3 text-base font-bold text-[var(--text)]">
              Analytics
            </h2>
            <label className="text-sm font-semibold text-[var(--text)]">
              GA4 Measurement ID
              <input
                className={`${inputCls} mt-1`}
                value={settings.ga4Id}
                onChange={(e) => set("ga4Id", e.target.value)}
                placeholder="G-XXXXXXXXXX"
              />
            </label>
            <p className="mt-1 text-xs text-[var(--dim)]">
              Format G-XXXXXXXXXX. When a valid ID is saved, the public
              site loads the GA4 script for that ID; leaving it empty (or
              mistyped) means GA4 is not configured and no GA4 script
              loads.
            </p>
          </section>

          <section className={cardCls}>
            <h2 className="mb-3 text-base font-bold text-[var(--text)]">
              Site mode
            </h2>
            <p className="mb-3 text-sm text-[var(--dim)]">
              Current mode:{" "}
              <span className="font-bold text-[var(--text)]">
                {settings.siteMode ?? "normal"}
              </span>
              . Switch modes (Normal / Maintenance / Under Attack / Freeze)
              from the Maintenance page — the switch lives there, this page
              only shows the current mode. The button below still works as
              the old maintenance on/off switch.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  settings.maintenanceMode
                    ? "bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416]"
                    : "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]"
                }`}
              >
                {settings.maintenanceMode ? "ON — public site shows a maintenance notice" : "OFF — public site is live"}
              </span>
              <button
                type="button"
                className="rounded-lg bg-[#dd080c] px-4 py-2 text-sm font-bold text-white hover:bg-[#b00609] disabled:opacity-50"
                disabled={
                  toggling ||
                  settings.siteMode === "under_attack" ||
                  settings.siteMode === "freeze"
                }
                onClick={() => void handleMaintenanceToggle()}
              >
                {settings.maintenanceMode
                  ? "Turn maintenance mode OFF"
                  : "Turn maintenance mode ON"}
              </button>
              {(settings.siteMode === "under_attack" ||
                settings.siteMode === "freeze") && (
                <span className="text-xs font-semibold text-[var(--dim)]">
                  The site is in {settings.siteMode} mode — change the
                  mode from the Maintenance page; this switch only moves
                  between Normal and Maintenance.
                </span>
              )}
            </div>
          </section>

          <button type="submit" className={btnPrimary} disabled={saving}>
            {saving ? "Saving…" : "Save settings"}
          </button>
        </form>
      )}
    </div>
  );
}
