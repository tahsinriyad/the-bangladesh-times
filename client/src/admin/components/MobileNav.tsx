// Mobile navigation for the admin panel (worker B5, Sector B).
// Compact top bar (mobile only — the desktop sidebar takes over at
// `lg`) with a menu button, plus a slide-in drawer listing every admin
// section from NAV_SECTIONS, the signed-in admin's name/role, a theme
// toggle and logout.
//
// Wiring (AdminApp, worker B): render <MobileNav> above the page
// content and pass `current`, `onNavigate`, `user` and `onLogout`.
// Theme is controlled by AdminApp when `theme`/`onToggleTheme` are
// passed; otherwise MobileNav manages it itself under the plan's own
// `admin-theme` localStorage key. Language switching is AdminApp's
// state — the toggle row only appears when `onToggleLang` is passed.

import { useCallback, useEffect, useRef, useState } from "react";
import { NAV_SECTIONS, type AdminPageKey } from "./nav";
import {
  translate,
  type AdminLang,
} from "./lang";
import type { AdminUser } from "../adminApi";

/** Extra navigation target for the Quick Actions page (this file's
 *  sibling, pages/Shortcuts.tsx). It is not in nav.ts — that file is
 *  worker B's and lists only the plan's sections. */
export type MobileNavTarget = AdminPageKey | "shortcuts";

export type AdminTheme = "light" | "dark";

/** The plan's own theme key for the admin panel. */
export const ADMIN_THEME_KEY = "admin-theme";

function readAdminTheme(): AdminTheme {
  try {
    const saved = localStorage.getItem(ADMIN_THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    /* private mode: fall through to the document/OS value */
  }
  return document.documentElement.dataset.theme === "dark"
    ? "dark"
    : "light";
}

function applyAdminTheme(theme: AdminTheme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(ADMIN_THEME_KEY, theme);
  } catch {
    /* private mode: the choice lasts for this visit only */
  }
}

const ROLE_LABELS: Record<
  AdminUser["role"],
  { bn: string; en: string }
> = {
  super_admin: { bn: "সুপার অ্যাডমিন", en: "Super Admin" },
  admin: { bn: "অ্যাডমিন", en: "Admin" },
  editor: { bn: "সম্পাদক", en: "Editor" },
  reporter: { bn: "প্রতিবেদক", en: "Reporter" },
  moderator: { bn: "মডারেটর", en: "Moderator" },
};

function roleLabel(role: AdminUser["role"], lang: AdminLang): string {
  return ROLE_LABELS[role][lang];
}

export interface MobileNavProps {
  /** Page currently shown, so the drawer can highlight it. */
  current: MobileNavTarget;
  onNavigate: (page: MobileNavTarget) => void;
  /** Signed-in admin (from adminMe); null while loading. */
  user: AdminUser | null;
  lang: AdminLang;
  /** Optional controlled theme; uncontrolled (admin-theme key) when omitted. */
  theme?: AdminTheme;
  onToggleTheme?: () => void;
  /** Optional language toggle; the row is hidden when omitted. */
  onToggleLang?: () => void;
  onLogout: () => void;
}

export default function MobileNav({
  current,
  onNavigate,
  user,
  lang,
  theme: themeProp,
  onToggleTheme,
  onToggleLang,
  onLogout,
}: MobileNavProps) {
  const [open, setOpen] = useState(false);
  /** Drives the slide-in/out transition; the drawer unmounts after it. */
  const [entered, setEntered] = useState(false);
  const [ownTheme, setOwnTheme] = useState<AdminTheme>(() =>
    typeof document === "undefined" ? "light" : readAdminTheme(),
  );
  const closeTimer = useRef<number | null>(null);

  const theme = themeProp ?? ownTheme;
  const t = useCallback((key: Parameters<typeof translate>[1]) => translate(lang, key), [lang]);

  const close = useCallback(() => {
    setEntered(false);
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
    }
    closeTimer.current = window.setTimeout(() => setOpen(false), 200);
  }, []);

  const openDrawer = useCallback(() => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setOpen(true);
  }, []);

  // Slide in on the next frame after mount so the transition runs.
  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(raf);
  }, [open ]);

  // Close on Escape and lock body scroll while the drawer is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, close]);

  useEffect(
    () => () => {
      if (closeTimer.current !== null) {
        window.clearTimeout(closeTimer.current);
      }
    },
    [],
  );

  const toggleTheme = useCallback(() => {
    if (onToggleTheme) {
      onToggleTheme();
      return;
    }
    setOwnTheme((prev) => {
      const next: AdminTheme = prev === "dark" ? "light" : "dark";
      applyAdminTheme(next);
      return next;
    });
  }, [onToggleTheme]);

  const go = useCallback(
    (page: MobileNavTarget) => {
      close();
      onNavigate(page);
    },
    [close, onNavigate],
  );

  const initial = (user?.name ?? user?.username ?? "?").trim().charAt(0) || "?";
  const isActive = (key: MobileNavTarget) => current === key;

  const itemCls = (active: boolean) =>
    `block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold transition ${
      active
        ? "bg-[#095220] text-white"
        : "text-[var(--text)] hover:bg-[var(--space-surface-alt)]"
    }`;

  return (
    <>
      {/* Compact top bar — mobile only. */}
      <header className="sticky top-0 z-40 flex items-center gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2 lg:hidden">
        <button
          type="button"
          onClick={openDrawer}
          aria-label={t("menu")}
          aria-expanded={open}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text)] transition hover:border-[var(--accent-2)]"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <line x1="3" y1="5" x2="17" y2="5" />
            <line x1="3" y1="10" x2="17" y2="10" />
            <line x1="3" y1="15" x2="17" y2="15" />
          </svg>
        </button>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-sm font-bold text-[var(--text)]">
            {t("appName")}
          </p>
          <p className="truncate text-xs text-[var(--dim)]">
            {t("appTagline")}
          </p>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === "dark" ? t("lightMode") : t("darkMode")}
          title={theme === "dark" ? t("lightMode") : t("darkMode")}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text)] transition hover:border-[var(--accent-2)]"
        >
          {theme === "dark" ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <line x1="12" y1="2" x2="12" y2="4" />
              <line x1="12" y1="20" x2="12" y2="22" />
              <line x1="4.9" y1="4.9" x2="6.5" y2="6.5" />
              <line x1="17.5" y1="17.5" x2="19.1" y2="19.1" />
              <line x1="2" y1="12" x2="4" y2="12" />
              <line x1="20" y1="12" x2="22" y2="12" />
              <line x1="4.9" y1="19.1" x2="6.5" y2="17.5" />
              <line x1="17.5" y1="6.5" x2="19.1" y2="4.9" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          )}
        </button>
      </header>

      {/* Slide-in drawer. */}
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={t("menu")}>
          <button
            type="button"
            aria-label={t("closeMenu")}
            onClick={close}
            className={`absolute inset-0 bg-black/50 transition-opacity duration-200 ${
              entered ? "opacity-100" : "opacity-0"
            }`}
          />
          <nav
            className={`absolute top-0 left-0 flex h-full w-72 max-w-[85vw] flex-col overflow-y-auto bg-[var(--surface)] shadow-xl transition-transform duration-200 ease-out ${
              entered ? "translate-x-0" : "-translate-x-full"
            }`}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
              <div className="min-w-0 leading-tight">
                <p className="truncate text-base font-bold text-[var(--text)]">
                  {t("appName")}
                </p>
                <p className="text-xs text-[var(--dim)]">{t("appTagline")}</p>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label={t("closeMenu")}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text)] transition hover:border-[var(--accent-2)]"
              >
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <line x1="3" y1="3" x2="13" y2="13" />
                  <line x1="13" y1="3" x2="3" y2="13" />
                </svg>
              </button>
            </div>

            {/* Signed-in admin. */}
            {user ? (
              <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3">
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#095220] text-base font-bold text-white"
                >
                  {initial}
                </span>
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-sm font-bold text-[var(--text)]">
                    {user.name}
                  </p>
                  <p className="truncate text-xs text-[var(--dim)]">
                    {roleLabel(user.role, lang)}
                    {user.email ? ` · ${user.email}` : ""}
                  </p>
                </div>
              </div>
            ) : null}

            <div className="flex-1 px-3 py-3">
              {/* Quick Actions sits above the grouped sections. */}
              <button
                type="button"
                onClick={() => go("shortcuts")}
                className={itemCls(isActive("shortcuts"))}
                aria-current={isActive("shortcuts") ? "page" : undefined}
              >
                {t("quickActions")}
              </button>

              {NAV_SECTIONS.map((section) => (
                <div key={section.titleKey} className="mt-4">
                  <p className="px-3 pb-1 text-xs font-bold tracking-wide text-[var(--dim)] uppercase">
                    {t(section.titleKey)}
                  </p>
                  <ul className="space-y-0.5">
                    {section.items.map((item) => (
                      <li key={item.key}>
                        <button
                          type="button"
                          onClick={() => go(item.key)}
                          className={itemCls(isActive(item.key))}
                          aria-current={isActive(item.key) ? "page" : undefined}
                        >
                          {t(item.labelKey)}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-[var(--border)] px-3 py-3">
              <button
                type="button"
                onClick={toggleTheme}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-semibold text-[var(--text)] transition hover:bg-[var(--space-surface-alt)]"
              >
                <span>{theme === "dark" ? t("lightMode") : t("darkMode")}</span>
                <span aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span>
              </button>
              {onToggleLang ? (
                <button
                  type="button"
                  onClick={onToggleLang}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-semibold text-[var(--text)] transition hover:bg-[var(--space-surface-alt)]"
                >
                  <span>{t("language")}</span>
                  <span aria-hidden="true">{lang === "bn" ? "বাং / EN" : "EN / বাং"}</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  close();
                  onLogout();
                }}
                className="w-full rounded-lg bg-[#dd080c] px-3 py-2 text-sm font-bold text-white transition hover:bg-[#b00609]"
              >
                {t("logout")}
              </button>
            </div>
          </nav>
        </div>
      ) : null}
    </>
  );
}
