// Admin — Contact Replies (worker D).
// Reply-focused view over reader contact messages: search by name /
// email / subject, status (new / replied), a reply composer per
// message, mark-as-read, and a visible note on every stored reply
// stating whether that reply was actually emailed (Resend configured)
// or only stored (Resend not configured).
//
// Per ADMIN-PLAN.md, adminReplyContact stores the reply and sends it
// via Resend only when Resend is configured; otherwise it stores the
// reply only and returns { sent: false, resendConfigured: false }.
// This page records that outcome per message (localStorage) so the
// sent/stored note survives reloads, and shows "delivery unknown"
// for replies stored before any outcome was recorded here.
//
// GAPS (honest, not faked):
// - Worker A's backend (server/src/admin-actions.ts) does not exist
//   yet, so adminListContacts / adminReplyContact are typed here as
//   spec-derived stubs cast over the `api` proxy, exactly like the
//   sibling Contacts.tsx does. Reconcile against worker A's zod
//   schemas when they land.
// - There is NO server action for mark-as-read in ADMIN-PLAN.md, so
//   "Mark as read" is stored on this device only (localStorage) and
//   labelled as such; the message stays "new" on the server until it
//   is replied to.
// - Search is sent to the server as `search` when present, but the
//   plan does not specify a server-side search parameter, so the page
//   ALSO filters client-side (name / email / subject) over up to 100
//   fetched messages while a search is active.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

type ContactStatus = "new" | "read" | "replied" | "archived";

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
    search?: string;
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

/** Per-message reply-delivery outcome recorded at send time. */
interface DeliveryRecord {
  sent: boolean;
  at: number;
}

const READ_KEY = "tbt-contact-read-ids";
const DELIVERY_KEY = "tbt-contact-reply-delivery";

const btnGhost =
  "rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--space-surface-alt)] disabled:opacity-50";
const btnPrimary =
  "rounded-lg bg-[#095220] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a6b2a] disabled:opacity-50";
const cardCls =
  "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm";
const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]";

const PAGE_SIZE = 25;
/** Wider fetch while searching so client-side search covers more. */
const SEARCH_LIMIT = 100;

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

function loadReadIds(): Set<number> {
  try {
    const raw = localStorage.getItem(READ_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is number => typeof v === "number"));
  } catch {
    return new Set();
  }
}

function loadDelivery(): Record<number, DeliveryRecord> {
  try {
    const raw = localStorage.getItem(DELIVERY_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const out: Record<number, DeliveryRecord> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (
        typeof v === "object" &&
        v !== null &&
        typeof (v as { sent?: unknown }).sent === "boolean" &&
        typeof (v as { at?: unknown }).at === "number"
      ) {
        out[Number(k)] = {
          sent: (v as DeliveryRecord).sent,
          at: (v as DeliveryRecord).at,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export default function ContactRepliesPage({
  token: tokenProp,
}: {
  token?: string;
}) {
  const token = getToken(tokenProp);
  const [contacts, setContacts] = useState<ContactMessage[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<"all" | "new" | "replied">("all");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [readIds, setReadIds] = useState<Set<number>>(() => loadReadIds());
  const [delivery, setDelivery] = useState<Record<number, DeliveryRecord>>(
    () => loadDelivery(),
  );

  const searching = appliedQuery.trim().length > 0;

  const load = useCallback(
    async (p: number, f: typeof filter, q: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await adminApi.adminListContacts({
          token,
          page: p,
          limit: q.trim() ? SEARCH_LIMIT : PAGE_SIZE,
          ...(f === "all" ? {} : { status: f }),
          ...(q.trim() ? { search: q.trim() } : {}),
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
    void load(1, filter, appliedQuery);
  }, [load, filter, appliedQuery]);

  /** Client-side search (name / email / subject) over fetched rows. */
  const visible = searching
    ? contacts.filter((c) => {
        const hay = `${c.name} ${c.email} ${c.subject}`.toLowerCase();
        return hay.includes(appliedQuery.trim().toLowerCase());
      })
    : contacts;

  /** Effective status: a server-"new" message marked read on this
   *  device shows as "read" (local-only — see header note). */
  function effectiveStatus(c: ContactMessage): ContactStatus {
    if (c.status === "new" && readIds.has(c.id)) return "read";
    return c.status;
  }

  function markRead(id: number, read: boolean) {
    setReadIds((prev) => {
      const next = new Set(prev);
      if (read) {
        next.add(id);
      } else {
        next.delete(id);
      }
      try {
        localStorage.setItem(READ_KEY, JSON.stringify([...next]));
      } catch {
        /* private mode: the mark lasts for this visit only */
      }
      return next;
    });
  }

  function recordDelivery(id: number, sent: boolean) {
    const rec: DeliveryRecord = { sent, at: Date.now() };
    setDelivery((prev) => {
      const next = { ...prev, [id]: rec };
      try {
        localStorage.setItem(DELIVERY_KEY, JSON.stringify(next));
      } catch {
        /* private mode: the note lasts for this visit only */
      }
      return next;
    });
  }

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
      recordDelivery(c.id, res.sent);
      if (res.sent) {
        setNotice(`Reply emailed to ${c.email} via Resend.`);
      } else {
        // Resend not configured: reply stored only (per spec).
        setWarning(
          "Resend is not configured — this reply was stored only and was NOT emailed. " +
            "Configure Resend to send replies by email.",
        );
      }
      setOpenId(null);
      setReplyText("");
      await load(page, filter, appliedQuery);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to send reply.");
    } finally {
      setBusyId(null);
    }
  }

  function submitSearch() {
    setPage(1);
    setAppliedQuery(query);
  }

  const totalPages = Math.max(
    1,
    Math.ceil(total / (searching ? SEARCH_LIMIT : PAGE_SIZE)),
  );
  const newCount = contacts.filter((c) => c.status === "new").length;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">
        Contact Replies
      </h1>
      <p className="text-sm text-[var(--dim)]">
        Reply to messages sent through the Contact page. A reply is stored
        here and emailed to the reader only when Resend is configured —
        otherwise it is stored only, and each reply below says so.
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
            </select>
          </label>
          <span className="text-sm text-[var(--dim)]">
            {total} message{total === 1 ? "" : "s"}
            {newCount > 0 ? ` · ${newCount} new on this page` : ""}
          </span>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input
            className={`${inputCls} min-w-52 flex-1`}
            type="search"
            placeholder="Search by name, email or subject…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitSearch();
            }}
          />
          <button
            type="button"
            className={btnPrimary}
            onClick={submitSearch}
          >
            Search
          </button>
          {searching && (
            <button
              type="button"
              className={btnGhost}
              onClick={() => {
                setQuery("");
                setAppliedQuery("");
                setPage(1);
              }}
            >
              Clear search
            </button>
          )}
        </div>
        {searching && (
          <p className="mb-3 text-xs text-[var(--dim)]">
            Searching by name, email or subject across the first{" "}
            {SEARCH_LIMIT} messages.
          </p>
        )}

        {loading ? (
          <p className="text-sm text-[var(--dim)]">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">
            {searching
              ? `No messages match “${appliedQuery.trim()}”.`
              : "No messages found."}
          </p>
        ) : (
          <>
            <div className="space-y-3">
              {visible.map((c) => {
                const status = effectiveStatus(c);
                const rec = delivery[c.id];
                return (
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
                          status === "new"
                            ? "bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416]"
                            : status === "replied"
                              ? "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]"
                              : "bg-[var(--space-surface-alt)] text-[var(--dim)]"
                        }`}
                        title={
                          status === "read"
                            ? "Marked read on this device only — still “new” on the server"
                            : undefined
                        }
                      >
                        {status}
                        {status === "read" ? " (this device)" : ""}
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
                        {rec !== undefined ? (
                          rec.sent ? (
                            <p className="mt-2 rounded-lg border border-[#095220] bg-[#e6f2ea] px-2 py-1 text-xs font-semibold text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]">
                              ✓ Emailed to {c.email} via Resend —{" "}
                              {fmtDate(rec.at)}.
                            </p>
                          ) : (
                            <p className="mt-2 rounded-lg border border-[#b45309] bg-[#fef3c7] px-2 py-1 text-xs font-semibold text-[#92400e] dark:bg-[#3a2a08] dark:text-[#fbbf24]">
                              Stored only — Resend is not configured, so this
                              reply was NOT emailed to {c.email}.
                            </p>
                          )
                        ) : (
                          <p className="mt-2 rounded-lg border border-[var(--border)] px-2 py-1 text-xs font-semibold text-[var(--dim)]">
                            Delivery unknown — this reply was stored before
                            this page recorded whether it was emailed.
                          </p>
                        )}
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-2">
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
                      {c.status === "new" && !readIds.has(c.id) && (
                        <button
                          type="button"
                          className={btnGhost}
                          onClick={() => markRead(c.id, true)}
                        >
                          Mark as read
                        </button>
                      )}
                      {c.status === "new" && readIds.has(c.id) && (
                        <button
                          type="button"
                          className={btnGhost}
                          onClick={() => markRead(c.id, false)}
                        >
                          Mark unread
                        </button>
                      )}
                    </div>
                    {c.status === "new" && (
                      <p className="mt-1 text-xs text-[var(--dim)]">
                        Marking as read only affects this device — there is
                        no server action for it yet, so the message stays
                        “new” until you reply.
                      </p>
                    )}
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
                          and the note under the reply will say so.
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
                );
              })}
            </div>
            {!searching && (
              <div className="mt-4 flex items-center gap-3">
                <button
                  type="button"
                  className={btnGhost}
                  disabled={page <= 1 || loading}
                  onClick={() => void load(page - 1, filter, appliedQuery)}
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
                  onClick={() => void load(page + 1, filter, appliedQuery)}
                >
                  Next →
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
