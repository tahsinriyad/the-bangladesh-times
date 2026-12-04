// Quick Actions page (worker B5, Sector B).
// Big cards for the six most common admin jobs: write a new story,
// review pending approvals, moderate comments, send the briefing now,
// view subscribers, open settings. Each card shows a live count badge
// from adminDashboard where a matching count exists.
//
// Counts come from adminDashboard's `counts` record (worker A's
// backend; the keys are still stubs in adminApi.ts). Badge keys are
// matched defensively — a card simply shows no badge when its count
// key is absent, rather than inventing a number.
//
// Navigation: AdminApp passes `onNavigate`. When it is not passed,
// cards dispatch a `tbt-admin-navigate` CustomEvent with
// `{ page }` as detail, which the shell can listen for. "Send the
// briefing now" is a real action, not a navigation: it asks for
// confirmation, then calls adminSendBriefingNow (the same explicit
// admin send as the Newsletter page) and reports the result inline.
//
// Strings live here, not in components/lang.ts — that file is worker
// B's and this page's keys are Shortcuts-only.

import { useCallback, useEffect, useState, type ReactElement } from "react";
import { api } from "../../api";
import {
  ADMIN_TOKEN_KEY,
  adminApi,
  type DashboardData,
} from "../adminApi";
import { ErrorBox, Spinner } from "../components/ui";
import {
  readAdminLang,
  type AdminLang,
} from "../components/lang";
import type { AdminPageKey } from "../components/nav";

interface ShortcutsProps {
  lang?: AdminLang;
  token?: string;
  /** Shell navigation; falls back to a `tbt-admin-navigate` event. */
  onNavigate?: (page: AdminPageKey) => void;
}

type Strings = {
  title: string;
  subtitle: string;
  newStory: string;
  newStoryDesc: string;
  approvals: string;
  approvalsDesc: string;
  comments: string;
  commentsDesc: string;
  briefing: string;
  briefingDesc: string;
  subscribers: string;
  subscribersDesc: string;
  settings: string;
  settingsDesc: string;
  confirmBriefing: string;
  sendingBriefing: string;
  briefingSent: string;
  briefingFailed: string;
  recipients: string;
  open: string;
  loadFailed: string;
  retry: string;
};

const STRINGS: Record<AdminLang, Strings> = {
  bn: {
    title: "দ্রুত কাজ",
    subtitle: "সবচেয়ে বেশি ব্যবহৃত কাজগুলো এক জায়গায়।",
    newStory: "নতুন সংবাদ লিখুন",
    newStoryDesc: "নিজস্ব সংবাদ তৈরি করে প্রকাশের জন্য পাঠান।",
    approvals: "অনুমোদন দেখুন",
    approvalsDesc: "অনুমোদনের অপেক্ষায় থাকা সংবাদগুলো পর্যালোচনা করুন।",
    comments: "মন্তব্য যাচাই করুন",
    commentsDesc: "পাঠকদের মন্তব্য অনুমোদন, লুকানো বা মুছে ফেলুন।",
    briefing: "এখনই ব্রিফিং পাঠান",
    briefingDesc: "আজকের সেরা সংবাদ দিয়ে সব সাবস্ক্রাইবারকে ইমেইল পাঠান।",
    subscribers: "সাবস্ক্রাইবার দেখুন",
    subscribersDesc: "নিউজলেটার সাবস্ক্রাইবারদের তালিকা ও পরিচালনা।",
    settings: "সেটিংস খুলুন",
    settingsDesc: "সাইটের নাম, লোগো, সোশ্যাল লিংক ও অন্যান্য সেটিংস।",
    confirmBriefing:
      "এখনই সব সাবস্ক্রাইবারকে আজকের ব্রিফিং পাঠানো হবে। নিশ্চিত?",
    sendingBriefing: "ব্রিফিং পাঠানো হচ্ছে…",
    briefingSent: "ব্রিফিং পাঠানো হয়েছে।",
    briefingFailed: "ব্রিফিং পাঠানো যায়নি। আবার চেষ্টা করুন।",
    recipients: "জন পেয়েছেন",
    open: "খুলুন",
    loadFailed: "তথ্য লোড করা যায়নি।",
    retry: "আবার চেষ্টা করুন",
  },
  en: {
    title: "Quick Actions",
    subtitle: "The most-used admin jobs, all in one place.",
    newStory: "Write a new story",
    newStoryDesc: "Create an original story and send it for publishing.",
    approvals: "Review pending approvals",
    approvalsDesc: "Review stories waiting for approval.",
    comments: "Moderate comments",
    commentsDesc: "Approve, hide or delete reader comments.",
    briefing: "Send the briefing now",
    briefingDesc: "Email today's top stories to all subscribers.",
    subscribers: "View subscribers",
    subscribersDesc: "List and manage newsletter subscribers.",
    settings: "Open settings",
    settingsDesc: "Site name, logo, social links and other settings.",
    confirmBriefing:
      "This will send today's briefing to all subscribers now. Continue?",
    sendingBriefing: "Sending briefing…",
    briefingSent: "Briefing sent.",
    briefingFailed: "Could not send the briefing. Please try again.",
    recipients: "recipients",
    open: "Open",
    loadFailed: "Could not load the data.",
    retry: "Try again",
  },
};

/** First defined numeric value among the candidate count keys.
 * Keys may be dotted paths into the nested dashboard counts
 * (e.g. "originals.pending"). */
function pickCount(
  counts: DashboardData["counts"] | undefined,
  keys: string[],
): number | undefined {
  if (!counts) return undefined;
  for (const key of keys) {
    const parts = key.split(".");
    let v: unknown = counts;
    for (const part of parts) {
      if (v === null || typeof v !== "object") {
        v = undefined;
        break;
      }
      v = (v as Record<string, unknown>)[part];
    }
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return undefined;
}

function getToken(prop?: string): string {
  return prop ?? localStorage.getItem(ADMIN_TOKEN_KEY) ?? "";
}

interface BriefingApi {
  adminSendBriefingNow(args: { token: string }): Promise<{
    sent: boolean;
    recipients: number;
    status?: string;
    error: string | null;
  }>;
}

const briefingApi = api as unknown as BriefingApi;

type CardDef = {
  id: string;
  title: string;
  desc: string;
  /** adminDashboard count key(s); undefined = no badge. */
  countKeys?: string[];
  /** Navigation target; omitted for the send-briefing action card. */
  target?: AdminPageKey;
  /** True for the card that performs an action instead of navigating. */
  action?: "sendBriefing";
  icon: ReactElement;
};

const ICON_CLS = "h-7 w-7";

function PenIcon() {
  return (
    <svg className={ICON_CLS} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg className={ICON_CLS} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </svg>
  );
}

function ChatIcon() {
  return (
    <svg className={ICON_CLS} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg className={ICON_CLS} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-10 6L2 7" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg className={ICON_CLS} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg className={ICON_CLS} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  );
}

export default function ShortcutsPage({
  lang: langProp,
  token: tokenProp,
  onNavigate,
}: ShortcutsProps) {
  const lang: AdminLang = langProp ?? readAdminLang();
  const s = STRINGS[lang];
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [briefingMsg, setBriefingMsg] = useState<string | null>(null);
  const [briefingOk, setBriefingOk] = useState<boolean | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.adminDashboard({ token: getToken(tokenProp) });
      setData(res);
    } catch {
      setError(s.loadFailed);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [tokenProp, s.loadFailed]);

  useEffect(() => {
    void load();
  }, [load]);

  const navigate = useCallback(
    (page: AdminPageKey) => {
      if (onNavigate) {
        onNavigate(page);
        return;
      }
      window.dispatchEvent(
        new CustomEvent("tbt-admin-navigate", { detail: { page } }),
      );
    },
    [onNavigate],
  );

  const sendBriefing = useCallback(async () => {
    if (sending) return;
    if (!window.confirm(s.confirmBriefing)) return;
    setSending(true);
    setBriefingMsg(null);
    setBriefingOk(null);
    try {
      const res = await briefingApi.adminSendBriefingNow({
        token: getToken(tokenProp),
      });
      if (res.sent) {
        setBriefingOk(true);
        setBriefingMsg(
          `${s.briefingSent} ${res.recipients.toLocaleString("en-US")} ${s.recipients}`,
        );
      } else {
        setBriefingOk(false);
        setBriefingMsg(
          res.error ? `${s.briefingFailed} ${res.error}` : s.briefingFailed,
        );
      }
    } catch (err) {
      setBriefingOk(false);
      // A 401 is a dead admin session, not a send failure: say so
      // plainly so the admin logs in again instead of retrying a
      // send that can never go out on this session.
      setBriefingMsg(
        (err as { status?: unknown } | null)?.status === 401
          ? "Your admin session has expired — please log in again."
          : s.briefingFailed,
      );
    } finally {
      setSending(false);
    }
  }, [sending, s, tokenProp]);

  const counts = data?.counts;
  const cards: CardDef[] = [
    {
      id: "new-story",
      title: s.newStory,
      desc: s.newStoryDesc,
      target: "news-editor",
      icon: <PenIcon />,
    },
    {
      id: "approvals",
      title: s.approvals,
      desc: s.approvalsDesc,
      target: "news-list",
      countKeys: ["originals.pending"],
      icon: <CheckIcon />,
    },
    {
      id: "comments",
      title: s.comments,
      desc: s.commentsDesc,
      target: "comments",
      // No badge: the dashboard has no pending-comments count, and
      // showing the total comment count here would misread as "pending".
      icon: <ChatIcon />,
    },
    {
      id: "briefing",
      title: s.briefing,
      desc: s.briefingDesc,
      countKeys: ["subscribers"],
      action: "sendBriefing",
      icon: <MailIcon />,
    },
    {
      id: "subscribers",
      title: s.subscribers,
      desc: s.subscribersDesc,
      target: "newsletter",
      countKeys: ["subscribers"],
      icon: <UsersIcon />,
    },
    {
      id: "settings",
      title: s.settings,
      desc: s.settingsDesc,
      target: "settings",
      icon: <GearIcon />,
    },
  ];

  if (loading) return <Spinner label={s.title} />;
  if (error) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-[var(--text)]">{s.title}</h1>
        <ErrorBox message={s.loadFailed} onRetry={() => void load()} retryLabel={s.retry} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-bold text-[var(--text)]">{s.title}</h1>
        <p className="mt-0.5 text-sm text-[var(--dim)]">{s.subtitle}</p>
      </header>

      {briefingMsg ? (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            briefingOk
              ? "border-[#09522055] bg-[#eef7f0] text-[#095220] dark:bg-[#12291a] dark:text-[#7ddba4]"
              : "border-[#dd080c55] bg-[#fdecec] text-[#8f0609] dark:bg-[#2e1416] dark:text-[#fda4a7]"
          }`}
        >
          {briefingMsg}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => {
          const badge =
            card.countKeys !== undefined
              ? pickCount(counts, card.countKeys)
              : undefined;
          const isAction = card.action === "sendBriefing";
          return (
            <button
              key={card.id}
              type="button"
              disabled={isAction && sending}
              onClick={() => {
                if (isAction) void sendBriefing();
                else if (card.target) navigate(card.target);
              }}
              className="group relative flex min-h-[132px] flex-col items-start gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left shadow-sm transition hover:border-[#095220] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#09522066] disabled:cursor-wait disabled:opacity-60"
            >
              {badge !== undefined ? (
                <span className="absolute top-3 right-3 rounded-full bg-[#095220] px-2.5 py-0.5 text-xs font-bold text-white tabular-nums">
                  {badge.toLocaleString("en-US")}
                </span>
              ) : null}
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0952201a] text-[#095220] transition group-hover:bg-[#095220] group-hover:text-white dark:text-[#7ddba4]">
                {card.icon}
              </span>
              <span className="text-base font-bold text-[var(--text)]">
                {isAction && sending ? s.sendingBriefing : card.title}
              </span>
              <span className="text-sm text-[var(--dim)]">{card.desc}</span>
              <span className="mt-auto pt-1 text-sm font-bold text-[#095220] dark:text-[#7ddba4]">
                {s.open} →
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
