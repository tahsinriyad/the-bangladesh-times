// Admin — Push Notifications (worker D).
// Create / list / send push notifications. Per ADMIN-PLAN.md, when the
// VAPID env vars are not configured the notification is stored as
// `not_configured` and the server returns exactly which env vars are
// still needed — this page shows them. Nothing is ever faked as sent.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

type PushStatus = "draft" | "sent" | "not_configured";

interface PushNotification {
  id: number;
  title: string;
  body: string;
  url?: string | null;
  status: PushStatus;
  createdAt: string | number | null;
  sentAt?: string | number | null;
}

interface AdminApi {
  adminListPush(args: { token: string }): Promise<{
    notifications: PushNotification[];
  }>;
  adminSavePush(args: {
    token: string;
    id?: number;
    title: string;
    body: string;
    url?: string;
  }): Promise<{ notification?: PushNotification; ok?: boolean }>;
  adminSendPush(args: { token: string; id: number }): Promise<{
    sent: boolean;
    status?: PushStatus | "failed";
    sentCount?: number;
    failedCount?: number;
    totalCount?: number;
    reason?: string;
    /** Exact env vars still needed when VAPID is not configured. */
    missingEnvVars?: string[];
  }>;
  adminGetPushStatus(args: { token: string }): Promise<{
    vapidConfigured: boolean;
    missingEnvVars: string[];
    subscriberCount: number;
  }>;
}

const adminApi = api as unknown as AdminApi;

const VAPID_VARS = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"];

const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]";
const btnPrimary =
  "rounded-lg bg-[#095220] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a6b2a] disabled:opacity-50";
const btnGhost =
  "rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--space-surface-alt)] disabled:opacity-50";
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

const STATUS_BADGE: Record<PushStatus, string> = {
  draft: "bg-[var(--space-surface-alt)] text-[var(--dim)]",
  sent: "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]",
  not_configured: "bg-[#fef3c7] text-[#92400e] dark:bg-[#3a2a08] dark:text-[#fbbf24]",
};

export default function PushPage({ token: tokenProp }: { token?: string }) {
  const token = getToken(tokenProp);
  const [items, setItems] = useState<PushNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [missingVars, setMissingVars] = useState<string[] | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [subscriberCount, setSubscriberCount] = useState<number | null>(null);
  const [vapidConfigured, setVapidConfigured] = useState<boolean | null>(null);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [listRes, statusRes] = await Promise.all([
        adminApi.adminListPush({ token }),
        adminApi.adminGetPushStatus({ token }),
      ]);
      setItems(listRes.notifications ?? []);
      setSubscriberCount(statusRes.subscriberCount);
      setVapidConfigured(statusRes.vapidConfigured);
      setMissingVars(
        statusRes.vapidConfigured ? null : statusRes.missingEnvVars,
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Failed to load notifications.",
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setWarning(null);
    if (!title.trim() || !body.trim()) {
      setError("Title and message are both required.");
      return;
    }
    try {
      await adminApi.adminSavePush({
        token,
        title: title.trim(),
        body: body.trim(),
        url: url.trim() || undefined,
      });
      setNotice("Notification saved as a draft. Send it from the list below.");
      setTitle("");
      setBody("");
      setUrl("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save notification.");
    }
  }

  async function handleSend(n: PushNotification) {
    setBusyId(n.id);
    setError(null);
    setNotice(null);
    setWarning(null);
    setMissingVars(null);
    try {
      const res = await adminApi.adminSendPush({ token, id: n.id });
      if (res.sent) {
        setNotice(
          `“${n.title}” sent to ${res.sentCount ?? 0} of ${res.totalCount ?? 0} subscriber(s)` +
            (res.failedCount ? ` — ${res.failedCount} delivery(ies) failed.` : "."),
        );
      } else if (res.status === "failed") {
        setError(res.reason ?? "Push delivery failed — nothing was sent.");
      } else {
        // VAPID not configured (or no subscribers): stored as not_configured, never faked.
        setMissingVars(res.missingEnvVars ?? VAPID_VARS);
        setWarning(
          (res.reason ??
            "Push is NOT configured — this notification was stored as “not configured” and was NOT sent. ") +
            "Set these environment variables on the server to enable sending:",
        );
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to send notification.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">
        Push Notifications
      </h1>
      <p className="text-sm text-[var(--dim)]">
        Send breaking-news pushes to subscribed readers. Sending needs
        VAPID keys on the server; until they are set, notifications are
        stored only and never faked as sent.
      </p>
      {subscriberCount !== null && (
        <p className="text-sm font-semibold text-[var(--text)]">
          Subscribed readers: {subscriberCount}
          {" · "}
          {vapidConfigured === null
            ? "Checking VAPID…"
            : vapidConfigured
              ? "VAPID configured ✓"
              : "VAPID not configured — pushes are stored, not sent"}
        </p>
      )}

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
      {warning && (
        <div className="rounded-xl border border-[#b45309] bg-[#fef3c7] px-4 py-3 text-sm font-semibold text-[#92400e] dark:bg-[#3a2a08] dark:text-[#fbbf24]">
          {warning}
          {missingVars && (
            <ul className="mt-2 list-disc pl-5 font-mono text-xs">
              {missingVars.map((v) => (
                <li key={v}>{v}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <form onSubmit={handleCreate} className={cardCls}>
        <h2 className="mb-3 text-base font-bold text-[var(--text)]">
          New notification
        </h2>
        <div className="grid gap-3">
          <input
            className={inputCls}
            placeholder="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
          />
          <textarea
            className={`${inputCls} min-h-20 resize-y`}
            placeholder="Message…"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={500}
          />
          <input
            className={inputCls}
            placeholder="Link URL when tapped (optional)"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </div>
        <button type="submit" className={`${btnPrimary} mt-4`}>
          Save as draft
        </button>
      </form>

      <div className={cardCls}>
        <h2 className="mb-3 text-base font-bold text-[var(--text)]">
          Notifications ({items.length})
        </h2>
        {loading ? (
          <p className="text-sm text-[var(--dim)]">Loading…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">
            No notifications yet. Create one above.
          </p>
        ) : (
          <div className="space-y-3">
            {items.map((n) => (
              <article
                key={n.id}
                className="rounded-xl border border-[var(--border)] p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-[var(--text)]">
                    {n.title}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_BADGE[n.status]}`}
                  >
                    {n.status === "not_configured"
                      ? "not configured — not sent"
                      : n.status}
                  </span>
                  <span className="text-xs text-[var(--dim)]">
                    {n.sentAt ? `Sent ${fmtDate(n.sentAt)}` : fmtDate(n.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-sm text-[var(--text)]">{n.body}</p>
                {n.url && (
                  <p className="mt-1 truncate text-xs text-[var(--dim)]">
                    → {n.url}
                  </p>
                )}
                {n.status === "not_configured" && (
                  <p className="mt-2 text-xs font-semibold text-[#92400e] dark:text-[#fbbf24]">
                    VAPID is not configured. Still needed on the server:{" "}
                    <span className="font-mono">
                      {VAPID_VARS.join(", ")}
                    </span>
                    . Fix the env vars, then send again.
                  </p>
                )}
                <div className="mt-3">
                  <button
                    type="button"
                    className={btnGhost}
                    disabled={busyId === n.id || n.status === "sent"}
                    onClick={() => void handleSend(n)}
                  >
                    {n.status === "sent" ? "Sent" : "Send now"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
