// Admin — Contacts (worker D).
// Lists reader contact messages and replies to them. Per ADMIN-PLAN.md,
// adminReplyContact stores the reply and sends it via Resend only when
// Resend is configured — when it is not configured the reply is stored
// only, and this page says so clearly.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

type ContactStatus = "new" | "replied" | "archived";

interface ContactMessage {
  id: number;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: ContactStatus;
  createdAt: string | number | null;
  repliedAt?: string | number | null;
  reply?: string | null;
}

interface AdminApi {
  adminListContacts(args: {
    token: string;
    page?: number;
    limit?: number;
    status?: string;
  }): Promise<{ contacts: ContactMessage[]; total: number; page: number }>;
  adminReplyContact(args: {
    token: string;
    id: number;
    reply: string;
  }): Promise<{
    ok: boolean;
    sent: boolean;
    resendConfigured: boolean;
  }>;
}

const adminApi = api as unknown as AdminApi;

const btnGhost =
  "rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--space-surface-alt)] disabled:opacity-50";
const btnPrimary =
  "rounded-lg bg-[#095220] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a6b2a] disabled:opacity-50";
const cardCls =
  "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm";
const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]";

const PAGE_SIZE = 25;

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

export default function ContactsPage({
  token: tokenProp,
}: {
  token?: string;
}) {
  const token = getToken(tokenProp);
  const [contacts, setContacts] = useState<ContactMessage[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<"all" | ContactStatus>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(
    async (p: number, f: typeof filter) => {
      setLoading(true);
      setError(null);
      try {
        const res = await adminApi.adminListContacts({
          token,
          page: p,
          limit: PAGE_SIZE,
          ...(f === "all" ? {} : { status: f }),
        });
        setContacts(res.contacts ?? []);
        setTotal(res.total ?? 0);
        setPage(res.page ?? p);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load messages.");
      } finally {
        setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    void load(1, filter);
  }, [load, filter]);

  function openReply(c: ContactMessage) {
    setOpenId(openId === c.id ? null : c.id);
    setReplyText(c.reply ?? "");
    setNotice(null);
    setWarning(null);
    setError(null);
  }

  async function handleReply(c: ContactMessage) {
    if (!replyText.trim()) {
      setError("Write a reply first.");
      return;
    }
    setBusyId(c.id);
    setError(null);
    setNotice(null);
    setWarning(null);
    try {
      const res = await adminApi.adminReplyContact({
        token,
        id: c.id,
        reply: replyText.trim(),
      });
      if (res.sent) {
        setNotice(`Reply sent to ${c.email} by email.`);
      } else {
        // Resend not configured: reply stored only (per spec).
        setWarning(
          "Resend is not configured — this reply was stored only and was NOT emailed. " +
            "Configure Resend to send replies by email.",
        );
      }
      setOpenId(null);
      setReplyText("");
      await load(page, filter);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to send reply.");
    } finally {
      setBusyId(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Contacts</h1>
      <p className="text-sm text-[var(--dim)]">
        Messages sent through the Contact page. Replying stores the reply
        and emails it when Resend is configured; otherwise the reply is
        stored only.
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
      {warning && (
        <div className="rounded-xl border border-[#b45309] bg-[#fef3c7] px-4 py-3 text-sm font-semibold text-[#92400e] dark:bg-[#3a2a08] dark:text-[#fbbf24]">
          {warning}
        </div>
      )}

      <div className={cardCls}>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <label className="text-sm font-semibold text-[var(--text)]">
            Show
            <select
              className={`${inputCls} ml-2 w-auto`}
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as typeof filter);
                setPage(1);
              }}
            >
              <option value="all">All messages</option>
              <option value="new">New</option>
              <option value="replied">Replied</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          <span className="text-sm text-[var(--dim)]">
            {total} message{total === 1 ? "" : "s"}
          </span>
        </div>

        {loading ? (
          <p className="text-sm text-[var(--dim)]">Loading…</p>
        ) : contacts.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">No messages found.</p>
        ) : (
          <>
            <div className="space-y-3">
              {contacts.map((c) => (
                <article
                  key={c.id}
                  className="rounded-xl border border-[var(--border)] p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[var(--text)]">
                      {c.name}
                    </span>
                    <span className="text-xs text-[var(--dim)]">
                      {c.email}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                        c.status === "new"
                          ? "bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416]"
                          : c.status === "replied"
                            ? "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]"
                            : "bg-[var(--space-surface-alt)] text-[var(--dim)]"
                      }`}
                    >
                      {c.status}
                    </span>
                    <span className="text-xs text-[var(--dim)]">
                      {fmtDate(c.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[var(--text)]">
                    {c.subject}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text)]">
                    {c.message}
                  </p>
                  {c.reply && (
                    <div className="mt-2 rounded-lg bg-[var(--space-surface-alt)] p-3">
                      <p className="text-xs font-bold text-[var(--dim)]">
                        Your reply
                        {c.repliedAt ? ` — ${fmtDate(c.repliedAt)}` : ""}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text)]">
                        {c.reply}
                      </p>
                    </div>
                  )}
                  <div className="mt-3">
                    <button
                      type="button"
                      className={btnGhost}
                      onClick={() => openReply(c)}
                    >
                      {openId === c.id
                        ? "Close reply"
                        : c.reply
                          ? "Edit reply"
                          : "Reply"}
                    </button>
                  </div>
                  {openId === c.id && (
                    <div className="mt-3 space-y-2">
                      <textarea
                        className={`${inputCls} min-h-24 resize-y`}
                        placeholder={`Reply to ${c.name}…`}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                      />
                      <p className="text-xs text-[var(--dim)]">
                        The reply is stored here. It is emailed only if
                        Resend is configured — otherwise it is stored only
                        and you will be told so after sending.
                      </p>
                      <button
                        type="button"
                        className={btnPrimary}
                        disabled={busyId === c.id}
                        onClick={() => void handleReply(c)}
                      >
                        Send reply
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                className={btnGhost}
                disabled={page <= 1 || loading}
                onClick={() => void load(page - 1, filter)}
              >
                ← Previous
              </button>
              <span className="text-sm text-[var(--dim)]">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                className={btnGhost}
                disabled={page >= totalPages || loading}
                onClick={() => void load(page + 1, filter)}
              >
                Next →
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
