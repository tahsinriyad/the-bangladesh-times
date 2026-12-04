// Admin shell: sidebar navigation for all sections, top bar with global
// search, dark/light + Bangla/English toggles, responsive mobile
// navigation, and the inactivity-warning modal (the countdown itself
// lives in AdminApp).
//
// Sector B components, wired in:
// - B4 GlobalSearch (./GlobalSearch) — the top-bar search; a hit
//   navigates to its page (news-list / users / comments / pages).
// - B5 MobileNav (./MobileNav) — the mobile top bar + slide-in drawer
//   (hamburger, brand, theme toggle, full nav, user card, language
//   toggle, logout). It renders its own bar on small screens only, so
//   this layout's own top bar is desktop-only for its buttons and
//   static (not sticky) on mobile; the search row stays visible on
//   mobile as a second row under MobileNav's sticky bar.
// - B2 TrafficChart (./TrafficChart) — used by Dashboard / Traffic,
//   not by this file.

import type { ReactNode } from "react";
import type { AdminUser } from "../adminApi";
import type { AdminLang, TFn } from "./lang";
import { NAV_SECTIONS, type AdminPageKey } from "./nav";
import GlobalSearch from "./GlobalSearch";
import MobileNav from "./MobileNav";

export type AdminTheme = "light" | "dark";

export interface AdminLayoutProps {
  t: TFn;
  lang: AdminLang;
  onLangChange: (lang: AdminLang) => void;
  theme: AdminTheme;
  onThemeToggle: () => void;
  user: AdminUser;
  token: string;
  page: AdminPageKey;
  onNavigate: (page: AdminPageKey) => void;
  onLogout: () => void;
  /** Seconds left before auto-logout; null when no warning is showing. */
  warnSeconds: number | null;
  onStaySignedIn: () => void;
  children: ReactNode;
}

export function AdminLayout({
  t,
  lang,
  onLangChange,
  theme,
  onThemeToggle,
  user,
  token,
  page,
  onNavigate,
  onLogout,
  warnSeconds,
  onStaySignedIn,
  children,
}: AdminLayoutProps) {
  const nav = (
    <nav aria-label={t("menu")}>
      {NAV_SECTIONS.map((section) => (
        <div key={section.titleKey} className="mb-4">
          <p className="px-3 pb-1 text-xs font-bold tracking-wide text-[var(--dim)] uppercase">
            {t(section.titleKey)}
          </p>
          <ul className="space-y-0.5">
            {section.items.map((item) => {
              const active = item.key === page;
              return (
                <li key={item.key}>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.key)}
                    aria-current={active ? "page" : undefined}
                    className={`w-full rounded-lg px-3 py-2 text-left text-sm font-semibold transition ${
                      active
                        ? "bg-[#095220] text-white"
                        : "text-[var(--text)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-2)]"
                    }`}
                  >
                    {t(item.labelKey)}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Mobile top bar + drawer (B5). Renders nothing on md+ screens. */}
      <MobileNav
        current={page === "quick-actions" ? "shortcuts" : page}
        onNavigate={(target) =>
          onNavigate(target === "shortcuts" ? "quick-actions" : target)
        }
        user={user}
        lang={lang}
        theme={theme}
        onToggleTheme={onThemeToggle}
        onToggleLang={() => onLangChange(lang === "bn" ? "en" : "bn")}
        onLogout={onLogout}
      />

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-[var(--border)] bg-[var(--surface)] md:flex">
        <div className="border-b border-[var(--border)] px-4 py-4">
          <p className="font-news text-lg leading-tight font-bold text-[#095220] dark:text-[#2f9e5f]">
            {t("appName")}
          </p>
          <p className="text-xs font-semibold text-[var(--dim)]">
            {t("appTagline")}
          </p>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-4">{nav}</div>
        <div className="border-t border-[var(--border)] px-4 py-3">
          <p className="truncate text-sm font-bold">{user.name}</p>
          <p className="truncate text-xs text-[var(--dim)]">{user.email}</p>
          <p className="text-xs font-semibold text-[var(--accent-2)]">
            {user.role}
          </p>
        </div>
      </aside>

      <div className="md:pl-64">
        {/* Top bar: search on every screen; theme/lang/logout buttons
            desktop-only (MobileNav's drawer carries them on mobile). */}
        <header className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2 md:sticky md:top-0 md:z-20 md:px-4">
          <GlobalSearch
            token={token}
            lang={lang}
            onNavigate={(target) => onNavigate(target.page)}
            className="min-w-0 flex-1"
          />
          <div className="hidden shrink-0 items-center gap-2 md:flex">
            <button
              type="button"
              onClick={onThemeToggle}
              aria-label={theme === "dark" ? t("lightMode") : t("darkMode")}
              title={theme === "dark" ? t("lightMode") : t("darkMode")}
              className="rounded-full border border-[var(--border)] px-3 py-2 text-sm font-bold"
            >
              {theme === "dark" ? "☀️" : "🌙"}
            </button>
            <button
              type="button"
              onClick={() => onLangChange(lang === "bn" ? "en" : "bn")}
              aria-label={t("language")}
              title={t("language")}
              className="rounded-full border border-[var(--border)] px-3 py-2 text-sm font-bold"
            >
              {lang === "bn" ? "English" : "বাংলা"}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="rounded-full bg-[#dd080c] px-3 py-2 text-sm font-bold text-white transition hover:bg-[#b00609]"
            >
              {t("logout")}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl px-3 py-4 md:px-6 md:py-6">
          {children}
        </main>
      </div>

      {/* Inactivity warning */}
      {warnSeconds !== null ? (
        <div
          role="alertdialog"
          aria-label={t("inactiveTitle")}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl">
            <h2 className="text-base font-bold text-[#dd080c]">
              {t("inactiveTitle")}
            </h2>
            <p className="mt-2 text-sm text-[var(--text)]">
              {t("inactiveBody")}
            </p>
            <p className="mt-2 text-sm font-bold tabular-nums">
              {t("signingOutIn")} {warnSeconds} {t("seconds")}
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={onStaySignedIn}
                className="flex-1 rounded-xl bg-[#095220] px-4 py-2 text-sm font-bold text-white"
              >
                {t("staySignedIn")}
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-semibold"
              >
                {t("logout")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
