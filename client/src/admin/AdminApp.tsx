// AdminApp — root of the admin bundle (rendered by main.tsx on the
// admin host; main.tsx routing is worker A's file, not this one).
//
// Auth state machine: boot -> setup (first admin only) | login ->
// totp (when required) -> app shell. Forgot/reset is reachable from
// login. Inactivity: 60-minute auto-logout with a 1-minute warning
// (see INACTIVITY_MS / WARNING_MS).
//
// Page registry: EVERY key in nav.ts renders its real page here —
// worker B's own pages (Dashboard), B2–B5 expansion pages (Traffic,
// Notifications, Help, Shortcuts/Quick Actions), all C pages
// (news/content incl. Workflow, Assignments, Scheduled, Bilingual,
// MediaFolders) and all D pages (readers, ads, people, system incl.
// Subscribers, AdPlacements, ContactReplies, Maintenance). The
// placeholder fallback below only triggers for a nav key whose page
// file has not landed yet; as of this writing there are none left.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  adminApi,
  clearAdminToken,
  getAdminToken,
  setAdminToken,
  type AdminUser,
} from "./adminApi";
import { api } from "../api";
import { AdminLayout, type AdminTheme } from "./components/AdminLayout";
import {
  ADMIN_STRINGS,
  readAdminLang,
  saveAdminLang,
  translate,
  type AdminLang,
  type AdminStringKey,
  type TFn,
} from "./components/lang";
import { navItemFor, type AdminPageKey } from "./components/nav";
import Dashboard from "./pages/Dashboard";
import Forgot from "./pages/Forgot";
import Login from "./pages/Login";
import Setup from "./pages/Setup";
import Totp from "./pages/Totp";

// Sector B expansion pages (B2–B5).
import HelpPage from "./pages/Help";
import NotificationsPage from "./pages/Notifications";
import ShortcutsPage from "./pages/Shortcuts";
import Traffic from "./pages/Traffic";
// Worker C pages (news + content).
import Assignments from "./pages/Assignments";
import Bilingual from "./pages/Bilingual";
import Categories from "./pages/Categories";
import Homepage from "./pages/Homepage";
import Media from "./pages/Media";
import MediaFolders from "./pages/MediaFolders";
import Menus from "./pages/Menus";
import NewsEditor from "./pages/NewsEditor";
import NewsList from "./pages/NewsList";
import Pages from "./pages/Pages";
import Revisions from "./pages/Revisions";
import Scheduled from "./pages/Scheduled";
import Seo from "./pages/Seo";
import Analytics from "./pages/Analytics";
import Tags from "./pages/Tags";
import Workflow from "./pages/Workflow";
// Worker D pages (readers, ads, people, system).
import ActivityLogsPage from "./pages/ActivityLogs";
import AdPlacementsPage from "./pages/AdPlacements";
import AdsPage from "./pages/Ads";
import AuditLogsPage from "./pages/AuditLogs";
import BackupPage from "./pages/Backup";
import CommentsPage from "./pages/Comments";
import ContactRepliesPage from "./pages/ContactReplies";
import ContactsPage from "./pages/Contacts";
import HealthPage from "./pages/Health";
import LoginHistoryPage from "./pages/LoginHistory";
import MaintenancePage from "./pages/Maintenance";
import NewsletterPage from "./pages/Newsletter";
import PushPage from "./pages/Push";
import RolesPage from "./pages/Roles";
import SecurityPage from "./pages/Security";
import SessionsPage from "./pages/Sessions";
import SettingsPage from "./pages/Settings";
import SubscribersPage from "./pages/Subscribers";
import UsersPage from "./pages/Users";
import VerifiedEmailsPage from "./pages/VerifiedEmails";

const THEME_KEY = "admin-theme";
const INACTIVITY_MS = 60 * 60 * 1000; // 60 minutes
const WARNING_MS = 60 * 1000; // 1-minute warning

type Boot = "loading" | "setup" | "login" | "totp" | "forgot" | "app";

function readTheme(): AdminTheme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    /* fall through to OS preference */
  }
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  } catch {
    return "light";
  }
}

export default function AdminApp() {
  const [boot, setBoot] = useState<Boot>("loading");
  const [lang, setLang] = useState<AdminLang>(() => readAdminLang());
  const [theme, setTheme] = useState<AdminTheme>(() => readTheme());
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [page, setPage] = useState<AdminPageKey>("dashboard");
  const [editingArticleId, setEditingArticleId] = useState<number | null>(
    null,
  );
  const [pendingCreds, setPendingCreds] = useState<{
    email: string;
    password: string;
    totpSetupRequired?: boolean;
  } | null>(null);
  const [warnSeconds, setWarnSeconds] = useState<number | null>(null);
  // Current site mode (Admin → Maintenance), shown as a red banner at
  // the top of every admin page while it is not Normal. Refreshed
  // whenever the admin navigates, so a mode change on the Maintenance
  // page shows up everywhere at once.
  type SiteMode = "normal" | "maintenance" | "under_attack" | "freeze";
  const [siteMode, setSiteMode] = useState<SiteMode | null>(null);

  const lastActivityRef = useRef<number>(Date.now());
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;

  const t: TFn = useCallback(
    (key: AdminStringKey) => translate(lang, key),
    [lang],
  );

  /* ------------------------------ theme / lang ----------------------------- */
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* private mode */
    }
  }, [theme]);

  /* --------------------------- current site mode --------------------------- */
  useEffect(() => {
    if (boot !== "app" || !token) return;
    let cancelled = false;
    (
      api as unknown as {
        adminGetSettings: (a: { token: string }) => Promise<{
          settings: Record<string, unknown>;
        }>;
      }
    )
      .adminGetSettings({ token })
      .then((res) => {
        if (cancelled) return;
        const raw =
          res.settings?.["site_mode"] ?? res.settings?.["siteMode"];
        setSiteMode(
          raw === "maintenance" || raw === "under_attack" || raw === "freeze"
            ? raw
            : "normal",
        );
      })
      .catch(() => {
        if (!cancelled) setSiteMode(null);
      });
    return () => {
      cancelled = true;
    };
  }, [boot, token, page]);

  const changeLang = useCallback((next: AdminLang) => {
    saveAdminLang(next);
    setLang(next);
  }, []);

  /* --------------------------------- boot ---------------------------------- */
  useEffect(() => {
    let cancelled = false;
    void adminApi
      .adminSetupStatus({})
      .then((res) => {
        if (cancelled) return;
        if (!res.setupComplete) {
          setBoot("setup");
          return;
        }
        const saved = getAdminToken();
        if (!saved) {
          setBoot("login");
          return;
        }
        void adminApi
          .adminMe({ token: saved })
          .then((me) => {
            if (cancelled) return;
            if (!me.ok || !me.user) {
              clearAdminToken();
              setBoot("login");
              return;
            }
            setToken(saved);
            setUser(me.user);
            setBoot("app");
          })
          .catch(() => {
            if (cancelled) return;
            clearAdminToken();
            setBoot("login");
          });
      })
      .catch(() => {
        if (!cancelled) setBoot("login");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* --------------------------------- logout -------------------------------- */
  const logout = useCallback(() => {
    const tok = tokenRef.current;
    if (tok) {
      void adminApi.adminLogout({ token: tok }).catch(() => {
        /* server logout is best-effort; local session ends regardless */
      });
    }
    clearAdminToken();
    setToken(null);
    setUser(null);
    setPendingCreds(null);
    setWarnSeconds(null);
    setPage("dashboard");
    setBoot("login");
  }, []);

  /* --------------------------- inactivity logout --------------------------- */
  const poke = useCallback(() => {
    lastActivityRef.current = Date.now();
    setWarnSeconds(null);
  }, []);

  useEffect(() => {
    if (boot !== "app") return;
    lastActivityRef.current = Date.now();
    const events = ["pointerdown", "keydown", "scroll", "touchstart"];
    const onActivity = () => {
      lastActivityRef.current = Date.now();
    };
    for (const ev of events) {
      window.addEventListener(ev, onActivity, { passive: true });
    }
    const timer = window.setInterval(() => {
      const remaining =
        INACTIVITY_MS - (Date.now() - lastActivityRef.current);
      if (remaining <= 0) {
        logout();
      } else if (remaining <= WARNING_MS) {
        setWarnSeconds(Math.ceil(remaining / 1000));
      } else {
        setWarnSeconds(null);
      }
    }, 1000);
    return () => {
      window.clearInterval(timer);
      for (const ev of events) {
        window.removeEventListener(ev, onActivity);
      }
    };
  }, [boot, logout]);

  /* ------------------------------ navigation ------------------------------- */
  const navigate = useCallback(
    (next: AdminPageKey, editId?: number | null) => {
      if (next === "news-editor") {
        setEditingArticleId(editId ?? null);
      }
      setPage(next);
    },
    [],
  );

  const enterApp = useCallback((tok: string, u: AdminUser) => {
    setAdminToken(tok);
    setToken(tok);
    setUser(u);
    lastActivityRef.current = Date.now();
    setPage("dashboard");
    setBoot("app");
  }, []);

  /* ------------------------------ placeholders ----------------------------- */
  const placeholder = (key: AdminPageKey) => {
    const item = navItemFor(key);
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
        <h1 className="text-xl font-bold text-[var(--text)]">
          {item ? t(item.labelKey) : key}
        </h1>
        <p className="mt-2 text-sm text-[var(--dim)]">{t("comingSoonBody")}</p>
        <p className="mt-2 text-xs font-semibold text-[var(--dim)]">
          {t("comingSoon")}
          {item ? ` · worker ${item.owner}` : ""}
        </p>
      </div>
    );
  };

  const renderPage = () => {
    const tok = token ?? "";
    switch (page) {
      case "dashboard":
        return <Dashboard t={t} token={tok} onNavigate={navigate} />;
      case "news-list":
        return (
          <NewsList onEditOriginal={(id) => navigate("news-editor", id)} />
        );
      case "news-editor":
        return (
          <NewsEditor
            articleId={editingArticleId}
            onBack={() => navigate("news-list")}
            onSaved={() => navigate("news-list")}
          />
        );
      case "workflow":
        return <Workflow />;
      case "assignments":
        return <Assignments />;
      case "scheduled":
        return <Scheduled />;
      case "revisions":
        return <Revisions />;
      case "categories":
        return <Categories />;
      case "tags":
        return <Tags />;
      case "pages":
        return <Pages />;
      case "menus":
        return <Menus />;
      case "homepage":
        return <Homepage />;
      case "media":
        return <Media />;
      case "media-folders":
        return <MediaFolders />;
      case "bilingual":
        return <Bilingual />;
      case "seo":
        return <Seo />;
      case "analytics":
        return <Analytics />;
      case "traffic":
        return <Traffic />;
      case "comments":
        return <CommentsPage token={tok} />;
      case "verified-emails":
        return <VerifiedEmailsPage token={tok} />;
      case "contacts":
        return <ContactsPage token={tok} />;
      case "contact-replies":
        return <ContactRepliesPage token={tok} />;
      case "newsletter":
        return <NewsletterPage token={tok} />;
      case "subscribers":
        return <SubscribersPage token={tok} />;
      case "ads":
        return <AdsPage token={tok} />;
      case "ad-placements":
        return <AdPlacementsPage token={tok} />;
      case "push":
        return <PushPage token={tok} />;
      case "users":
        return <UsersPage token={tok} />;
      case "roles":
        return <RolesPage />;
      case "security":
        return <SecurityPage token={tok} />;
      case "sessions":
        return <SessionsPage token={tok} />;
      case "login-history":
        return <LoginHistoryPage token={tok} />;
      case "activity-logs":
        return <ActivityLogsPage token={tok} />;
      case "audit-logs":
        return <AuditLogsPage token={tok} />;
      case "settings":
        return <SettingsPage token={tok} />;
      case "backup":
        return <BackupPage token={tok} />;
      case "health":
        return <HealthPage token={tok} />;
      case "maintenance":
        return <MaintenancePage token={tok} />;
      case "quick-actions":
        return (
          <ShortcutsPage token={tok} lang={lang} onNavigate={navigate} />
        );
      case "notifications":
        return (
          <NotificationsPage token={tok} lang={lang} onNavigate={navigate} />
        );
      case "help":
        return <HelpPage />;
      default:
        // A nav key with no page file yet — none remain as of this
        // writing, but the fallback stays so a future key never
        // renders a blank screen.
        return placeholder(page);
    }
  };

  /* --------------------------------- render -------------------------------- */
  if (boot === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)]">
        <p className="text-sm text-[var(--dim)]">
          {ADMIN_STRINGS[lang].loading}
        </p>
      </div>
    );
  }

  if (boot === "setup") {
    return <Setup t={t} onDone={() => setBoot("login")} />;
  }

  if (boot === "login") {
    return (
      <Login
        t={t}
        onLoggedIn={enterApp}
        onTotpRequired={(email, password, totpSetupRequired) => {
          setPendingCreds({ email, password, totpSetupRequired });
          setBoot("totp");
        }}
        onForgotPassword={() => setBoot("forgot")}
      />
    );
  }

  if (boot === "totp" && pendingCreds) {
    return (
      <Totp
        t={t}
        email={pendingCreds.email}
        password={pendingCreds.password}
        totpSetupRequired={pendingCreds.totpSetupRequired}
        onLoggedIn={enterApp}
        onBack={() => setBoot("login")}
      />
    );
  }

  if (boot === "forgot") {
    return <Forgot t={t} onBackToLogin={() => setBoot("login")} />;
  }

  if (boot !== "app" || !user || !token) {
    return (
      <Login
        t={t}
        onLoggedIn={enterApp}
        onTotpRequired={(email, password, totpSetupRequired) => {
          setPendingCreds({ email, password, totpSetupRequired });
          setBoot("totp");
        }}
        onForgotPassword={() => setBoot("forgot")}
      />
    );
  }

  return (
    <AdminLayout
      t={t}
      lang={lang}
      onLangChange={changeLang}
      theme={theme}
      onThemeToggle={() => setTheme((v) => (v === "dark" ? "light" : "dark"))}
      user={user}
      token={token}
      page={page}
      onNavigate={navigate}
      onLogout={logout}
      warnSeconds={warnSeconds}
      onStaySignedIn={poke}
    >
      {siteMode && siteMode !== "normal" ? (
        <div
          className="mb-4 rounded-xl border-2 border-[#dd080c] bg-[#fdecec] px-4 py-3 text-sm font-bold text-[#dd080c] dark:bg-[#2e1416]"
          role="alert"
        >
          ● Site mode:{" "}
          {siteMode === "maintenance"
            ? "Maintenance Mode — the public site shows only the red maintenance notice"
            : siteMode === "under_attack"
              ? "Under Attack Mode — news readable, no new feeds, robot check on comments/messages"
              : "Freeze Mode — the site is paused, no new activity"}
          {" — "}
          <button
            type="button"
            className="underline"
            onClick={() => navigate("maintenance")}
          >
            Change in Maintenance
          </button>
        </div>
      ) : null}
      {renderPage()}
    </AdminLayout>
  );
}
