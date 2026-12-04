// Admin — Notification Centre (worker B3).
// The important admin / newsroom notifications in one place:
//   - original articles awaiting approval (adminListArticles, pending)
//   - newest reader comments to review (adminListComments — the backend
//     has no distinct "pending" comment status, so the newest comments
//     are surfaced for review; see the gap note at the bottom)
//   - new contact messages (adminListContacts, status "new")
//   - failed feed refreshes (public getFeedStatus — feeds whose
//     lastError is set)
//   - briefing send results (see recordBriefingSendResult below)
//
// Each item shows its time and links to the relevant admin page via the
// shell's `onNavigate` prop. Read state lives in localStorage under
// READ_KEY: individual ids plus a "read all before" timestamp, so a
// notification that appears again later (e.g. a feed failing again)
// shows as unread again.
//
// NOTE: worker A (server/src/admin-actions.ts) has not landed yet, so
// the admin actions below are typed here from ADMIN-PLAN.md with the
// spec's exact names, cast over the existing `api` proxy — the same
// pattern the other admin pages use. When worker A lands, remove the
// cast and use `api.adminListArticles(...)` etc. directly.

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import type { AdminPageKey } from "../components/nav";
import { readAdminLang, t, tf } from "../i18n-admin";
import type { AdminLang } from "../i18n-admin";

/* ------------------------------ local types ------------------------------ */

type NotificationKind =
  | "approval"
  | "comment"
  | "contact"
  | "feed"
  | "briefing";

interface AdminNotification {
  id: string;
  kind: NotificationKind;
  /** Short label, e.g. "Awaiting approval". */
  label: string;
  /** Main text — the article title, comment body, feed source, … */
  title: string;
  /** Extra detail line, e.g. the story a comment belongs to. */
  detail?: string;
  /** Milliseconds since epoch; 0 when the source gives no time. */
  at: number;
  /** Admin page this notification links to. */
  target: AdminPageKey;
}

interface PendingArticle {
  id: number;
  title: string;
  createdAt?: string | null;
}

interface RecentComment {
  id: number;
  articleId: number;
  articleTitle: string | null;
  authorName: string;
  body: string;
  createdAt: string | number | null;
}

interface NewContact {
  id: number;
  name: string;
  email: string;
  subject: string;
  createdAt: string | number | null;
}

interface FeedStatusRow {
  source: string;
  url: string;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  lastCount: number;
}

interface NotificationsApi {
  adminListArticles(args: {
    token: string;
    kind?: "all" | "rss" | "original";
    status?: string;
    page?: number;
  }): Promise<{ articles: PendingArticle[]; total?: number }>;
  adminListComments(args: {
    token: string;
    page?: number;
    limit?: number;
  }): Promise<{ comments: RecentComment[]; total?: number }>;
  adminListContacts(args: {
    token: string;
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<{ contacts: NewContact[]; total?: number }>;
  getFeedStatus(args: Record<string, never>): Promise<{
    feeds: FeedStatusRow[];
  }>;
}

const adminApi = api as unknown as NotificationsApi;

/* --------------------------- briefing record ----------------------------- */

/**
 * localStorage key holding the result of the most recent briefing send.
 * The Newsletter page should call `recordBriefingSendResult` right after
 * `adminSendBriefingNow` resolves, so the result shows up here. There is
 * no server action that lists `briefing_sends`, so until that call is
 * wired in, this centre honestly shows "no briefing send recorded yet".
 */
export const BRIEFING_RECORD_KEY = "tbt-admin-last-briefing";

export interface BriefingSendRecord {
  sent: boolean;
  recipients: number;
  /** e.g. "no_subscribers" when nothing went out. */
  status?: string;
  /** Milliseconds since epoch. */
  at: number;
}

export function recordBriefingSendResult(
  result: Omit<BriefingSendRecord, "at"> & { at?: number },
): void {
  try {
    const record: BriefingSendRecord = {
      ...result,
      at: result.at ?? Date.now(),
    };
    localStorage.setItem(BRIEFING_RECORD_KEY, JSON.stringify(record));
  } catch {
    /* private mode: the record lasts for this visit only */
  }
}

export function readLastBriefingResult(): BriefingSendRecord | null {
  try {
    const raw = localStorage.getItem(BRIEFING_RECORD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BriefingSendRecord>;
    if (typeof parsed.sent !== "boolean") return null;
    return {
      sent: parsed.sent,
      recipients: typeof parsed.recipients === "number" ? parsed.recipients : 0,
      status: typeof parsed.status === "string" ? parsed.status : undefined,
      at: typeof parsed.at === "number" ? parsed.at : 0,
    };
  } catch {
    return null;
  }
}

/* ----------------------------- read state -------------------------------- */

/** localStorage key for which notifications have been read. */
export const NOTIFICATIONS_READ_KEY = "tbt-admin-notifications-read";

interface ReadState {
  readIds: string[];
  /** Everything at or before this time counts as read. */
  readAllBefore: number;
}

function readReadState(): ReadState {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_READ_KEY);
    if (!raw) return { readIds: [], readAllBefore: 0 };
    const parsed = JSON.parse(raw) as Partial<ReadState>;
    return {
      readIds: Array.isArray(parsed.readIds)
        ? parsed.readIds.filter((x): x is string => typeof x === "string")
        : [],
      readAllBefore:
        typeof parsed.readAllBefore === "number" ? parsed.readAllBefore : 0,
    };
  } catch {
    return { readIds: [], readAllBefore: 0 };
  }
}

function saveReadState(state: ReadState): void {
  try {
    localStorage.setItem(NOTIFICATIONS_READ_KEY, JSON.stringify(state));
  } catch {
    /* private mode: read state lasts for this visit only */
  }
}

/* ------------------------------ formatting ------------------------------- */

function toMs(v: string | number | null | undefined): number {
  if (v === null || v === undefined) return 0;
  const ms = typeof v === "number" ? v : Date.parse(v);
  return Number.isNaN(ms) ? 0 : ms;
}

function fmtDate(v: number, lang: AdminLang): string {
  if (!v) return "—";
  return new Date(v).toLocaleString(lang === "bn" ? "bn-BD" : "en-GB", {
    timeZone: "Asia/Dhaka",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtRelative(v: number, lang: AdminLang): string {
  if (!v) return "—";
  const diffMin = Math.max(0, Math.floor((Date.now() - v) / 60000));
  if (diffMin < 1) return t("notifJustNow", lang);
  if (diffMin < 60) return tf("notifMinutesAgo", lang, { n: diffMin });
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return tf("notifHoursAgo", lang, { n: diffH });
  return tf("notifDaysAgo", lang, { n: Math.floor(diffH / 24) });
}

/* --------------------------------- style --------------------------------- */

const btnGhost =
  "rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--space-surface-alt)] disabled:opacity-50";
const btnPrimary =
  "rounded-lg bg-[#095220] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0a6b2a] disabled:opacity-50";
const cardCls =
  "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm";

const KIND_DOT: Record<NotificationKind, string> = {
  approval: "bg-amber-500",
  comment: "bg-sky-500",
  contact: "bg-emerald-500",
  feed: "bg-[#dd080c]",
  briefing: "bg-[#095220]",
};

const KIND_BADGE: Record<NotificationKind, string> = {
  approval:
    "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100",
  comment: "bg-sky-100 text-sky-900 dark:bg-sky-900 dark:text-sky-100",
  contact:
    "bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100",
  feed: "bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416]",
  briefing:
    "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]",
};

/* -------------------------------- component ------------------------------ */

export interface NotificationsPageProps {
  token?: string;
  lang?: AdminLang;
  /**
   * Called when a notification is opened. The shell (AdminApp) passes
   * its page switcher here; without it the rows still show which page
   * each item belongs to, but cannot navigate.
   */
  onNavigate?: (page: AdminPageKey) => void;
}

export default function NotificationsPage({
  token: tokenProp,
  lang: langProp,
  onNavigate,
}: NotificationsPageProps) {
  const lang: AdminLang = langProp ?? readAdminLang();
  const token = tokenProp ?? localStorage.getItem("tbt-admin-token") ?? "";

  const [items, setItems] = useState<AdminNotification[]>([]);
  const [briefing, setBriefing] = useState<BriefingSendRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [partialError, setPartialError] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [readState, setReadState] = useState<ReadState>(() => readReadState());

  const isUnread = useCallback(
    (n: AdminNotification): boolean =>
      !readState.readIds.includes(n.id) && n.at > readState.readAllBefore,
    [readState],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setPartialError(false);
    try {
      const [approvals, comments, contacts, feeds] = await Promise.allSettled([
        adminApi.adminListArticles({
          token,
          kind: "original",
          status: "pending",
          page: 1,
        }),
        adminApi.adminListComments({ token, page: 1, limit: 25 }),
        adminApi.adminListContacts({
          token,
          status: "new",
          page: 1,
          limit: 25,
        }),
        adminApi.getFeedStatus({}),
      ]);

      const found: AdminNotification[] = [];
      let failed = 0;

      if (approvals.status === "fulfilled") {
        for (const a of (approvals.value.articles ?? []).slice(0, 10)) {
          found.push({
            id: `approval:${a.id}`,
            kind: "approval",
            label: t("notifApproval", lang),
            title: a.title,
            at: toMs(a.createdAt),
            target: "news-list",
          });
        }
      } else {
        failed += 1;
      }

      if (comments.status === "fulfilled") {
        for (const c of (comments.value.comments ?? []).slice(0, 10)) {
          found.push({
            id: `comment:${c.id}`,
            kind: "comment",
            label: t("notifCommentNew", lang),
            title: c.body.length > 120 ? `${c.body.slice(0, 120)}…` : c.body,
            detail: c.articleTitle
              ? tf("commentOnStory", lang, { title: c.articleTitle })
              : undefined,
            at: toMs(c.createdAt),
            target: "comments",
          });
        }
      } else {
        failed += 1;
      }

      if (contacts.status === "fulfilled") {
        for (const m of (contacts.value.contacts ?? []).slice(0, 10)) {
          found.push({
            id: `contact:${m.id}`,
            kind: "contact",
            label: t("notifContactNew", lang),
            title: m.subject,
            detail: tf("notifFrom", lang, { name: m.name, email: m.email }),
            at: toMs(m.createdAt),
            target: "contacts",
          });
        }
      } else {
        failed += 1;
      }

      if (feeds.status === "fulfilled") {
        for (const f of feeds.value.feeds ?? []) {
          if (!f.lastError) continue;
          found.push({
            id: `feed:${f.source}:${f.lastErrorAt ?? "none"}`,
            kind: "feed",
            label: t("notifFeedFailed", lang),
            title: f.source,
            detail: f.lastErrorAt
              ? tf("notifFeedErrorDetail", lang, { error: f.lastError })
              : `${tf("notifFeedErrorDetail", lang, { error: f.lastError })} · ${t("notifNeverSucceeded", lang)}`,
            at: toMs(f.lastErrorAt) || toMs(f.lastSuccessAt),
            target: "health",
          });
        }
      } else {
        failed += 1;
      }

      found.sort((a, b) => b.at - a.at);
      setItems(found);
      setBriefing(readLastBriefingResult());
      if (failed > 0) setPartialError(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("loadFailed", lang));
    } finally {
      setLoading(false);
    }
  }, [token, lang]);

  useEffect(() => {
    void load();
  }, [load]);

  function markRead(id: string): void {
    setReadState((prev) => {
      if (prev.readIds.includes(id)) return prev;
      const next = { ...prev, readIds: [...prev.readIds, id] };
      saveReadState(next);
      return next;
    });
  }

  function markAllRead(): void {
    const next: ReadState = { readIds: [], readAllBefore: Date.now() };
    saveReadState(next);
    setReadState(next);
  }

  function openItem(n: AdminNotification): void {
    markRead(n.id);
    onNavigate?.(n.target);
  }

  const unreadCount = useMemo(
    () => items.filter((n) => isUnread(n)).length,
    [items, isUnread],
  );
  const visibleItems = unreadOnly
    ? items.filter((n) => isUnread(n))
    : items;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-[var(--text)]">
            {t("notifications", lang)}
          </h1>
          <p className="text-sm text-[var(--dim)]">
            {t("notifSubtitle", lang)}
          </p>
        </div>
        <button
          type="button"
          className={btnGhost}
          onClick={() => void load()}
          disabled={loading}
        >
          {t("refresh", lang)}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#dd080c] bg-[#fdecec] px-4 py-3 text-sm font-semibold text-[#dd080c] dark:bg-[#2e1416]">
          {error}
        </div>
      )}
      {partialError && !error && (
        <div className="rounded-xl border border-amber-500 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 dark:bg-amber-900 dark:text-amber-100">
          {t("notifLoadPartial", lang)}
        </div>
      )}

      <div className={cardCls}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={unreadOnly ? btnGhost : btnPrimary}
            onClick={() => setUnreadOnly(false)}
          >
            {t("notifShowAll", lang)}
          </button>
          <button
            type="button"
            className={unreadOnly ? btnPrimary : btnGhost}
            onClick={() => setUnreadOnly(true)}
          >
            {t("notifUnreadOnly", lang)}
            {unreadCount > 0 ? ` (${unreadCount})` : ""}
          </button>
          <span className="text-sm text-[var(--dim)]">
            {unreadCount > 0
              ? tf("notifUnreadCount", lang, { count: unreadCount })
              : t("notifAllCaughtUp", lang)}
          </span>
          <span className="flex-1" />
          <button
            type="button"
            className={btnGhost}
            onClick={markAllRead}
            disabled={unreadCount === 0}
          >
            {t("notifMarkAllRead", lang)}
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-[var(--dim)]">{t("loading", lang)}</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">{t("notifEmpty", lang)}</p>
        ) : visibleItems.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">
            {t("notifNoUnread", lang)}
          </p>
        ) : (
          <ul className="space-y-3">
            {visibleItems.map((n) => {
              const unread = isUnread(n);
              return (
                <li
                  key={n.id}
                  className={`rounded-xl border p-3 ${
                    unread
                      ? "border-[#095220] bg-[#e6f2ea] dark:bg-[#14301f]"
                      : "border-[var(--border)]"
                  }`}
                >
                  <button
                    type="button"
                    className="flex w-full items-start gap-3 text-left"
                    onClick={() => openItem(n)}
                  >
                    <span
                      className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${KIND_DOT[n.kind]}`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-bold ${KIND_BADGE[n.kind]}`}
                        >
                          {n.label}
                        </span>
                        {unread && (
                          <span className="rounded-full bg-[#095220] px-2 py-0.5 text-xs font-bold text-white">
                            {t("statusNew", lang)}
                          </span>
                        )}
                        <span
                          className="text-xs text-[var(--dim)]"
                          title={fmtDate(n.at, lang)}
                        >
                          {fmtRelative(n.at, lang)}
                        </span>
                      </span>
                      <span className="mt-1 block text-sm font-bold text-[var(--text)]">
                        {n.title}
                      </span>
                      {n.detail && (
                        <span className="mt-0.5 block truncate text-xs text-[var(--dim)]">
                          {n.detail}
                        </span>
                      )}
                      <span className="mt-1 block text-xs font-semibold text-[#095220] dark:text-[#2f9e5f]">
                        {t("notifGoTo", lang)}: {t(n.target === "news-list"
                          ? "newsList"
                          : n.target === "comments"
                            ? "comments"
                            : n.target === "contacts"
                              ? "contacts"
                              : n.target === "newsletter"
                                ? "newsletter"
                                : "health", lang)}
                        {onNavigate ? " →" : ""}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Briefing send results — recorded locally, see header note. */}
      <div className={cardCls}>
        <h2 className="text-base font-bold text-[var(--text)]">
          {t("newsletter", lang)}
        </h2>
        {briefing ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                briefing.sent
                  ? "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]"
                  : "bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416]"
              }`}
            >
              {briefing.sent ? t("statusSent", lang) : t("statusFailed", lang)}
            </span>
            <span className="text-sm text-[var(--text)]">
              {briefing.sent
                ? tf("notifBriefingSent", lang, {
                    count: briefing.recipients,
                  })
                : t("notifBriefingNotSent", lang)}
              {briefing.status ? ` (${briefing.status})` : ""}
            </span>
            <span
              className="text-xs text-[var(--dim)]"
              title={fmtDate(briefing.at, lang)}
            >
              {fmtRelative(briefing.at, lang)}
            </span>
            <span className="flex-1" />
            {onNavigate && (
              <button
                type="button"
                className={btnGhost}
                onClick={() => onNavigate("newsletter")}
              >
                {t("notifGoTo", lang)}: {t("newsletter", lang)} →
              </button>
            )}
          </div>
        ) : (
          <p className="mt-2 text-sm text-[var(--dim)]">
            {t("notifBriefingNone", lang)}
          </p>
        )}
      </div>
    </div>
  );
}
