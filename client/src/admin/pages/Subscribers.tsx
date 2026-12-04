// Admin — Subscribers (worker D2).
// Newsletter Subscribers page: searchable, paged subscriber list with
// email, signup date and chosen briefing topics; add/remove; total
// count and growth; "Send Briefing Now" (explicit admin send).
// Actions are the spec's exact names from ADMIN-PLAN.md
// (server/src/admin-actions.ts, worker A). Until that file lands,
// these calls are typed locally against the spec's shapes — same
// pattern as the sibling Newsletter page.
//
// NOTE: there is no backend growth endpoint in the plan, so growth is
// computed client-side from signup dates (see loadGrowth). If worker A
// later adds growth fields to adminListSubscribers, prefer those.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

// The site's real briefing topics (client/src/i18n.ts sections,
// minus "top" — the front page is not a topic). Empty topics means
// the subscriber gets every topic.
const TOPICS = [
  { slug: "world", label: "World" },
  { slug: "bangladesh", label: "Bangladesh" },
  { slug: "opinion", label: "Opinion" },
  { slug: "business", label: "Business" },
  { slug: "technology", label: "Technology" },
  { slug: "sports", label: "Sports" },
  { slug: "entertainment", label: "Entertainment" },
  { slug: "health", label: "Health" },
  { slug: "science", label: "Science & Environment" },
  { slug: "bangla", label: "Bangla" },
] as const;

interface Subscriber {
  id: number;
  email: string;
  topics: string[] | null;
  createdAt: string | number | null;
}

interface AdminApi {
  adminListSubscribers(args: {
    token: string;
    page?: number;
    limit?: number;
    search?: string;
  }): Promise<{ subscribers: Subscriber[]; total: number; page: number }>;
  adminAddSubscriber(args: {
    token: string;
    email: string;
    topics?: string[];
  }): Promise<{ subscriber?: Subscriber; ok?: boolean }>;
  adminRemoveSubscriber(args: {
    token: string;
    id: number;
  }): Promise<{ ok: boolean }>;
  adminSendBriefingNow(args: { token: string }): Promise<{
    sent: boolean;
    recipients: number;
    status?: string;
    error: string | null;
  }>;
}

const adminApi = api as unknown as AdminApi;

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

const PAGE_SIZE = 25;
/** Rows pulled in one call only to compute growth from signup dates. */
const GROWTH_LIMIT = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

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
  });
}

function topicLabel(slug: string): string {
  return TOPICS.find((t) => t.slug === slug)?.label ?? slug;
}

interface Growth {
  last7: number;
  last30: number;
  prev30: number;
  /** Percent change of last 30 days vs the 30 days before; null when undefined. */
  pct: number | null;
  /** How many signup dates the counts were computed from. */
  sample: number;
}

export default function SubscribersPage({
  token: tokenProp,
}: {
  token?: string;
}) {
  const token = getToken(tokenProp);
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [sending, setSending] = useState(false);

  const [growth, setGrowth] = useState<Growth | null>(null);
  const [growthNote, setGrowthNote] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState("");
  const [newTopics, setNewTopics] = useState<string[]>([]);

  const load = useCallback(
    async (p: number, q: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await adminApi.adminListSubscribers({
          token,
          page: p,
          limit: PAGE_SIZE,
          search: q.trim() || undefined,
        });
        setSubscribers(res.subscribers ?? []);
        setTotal(res.total ?? 0);
        setPage(res.page ?? p);
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Failed to load subscribers.",
        );
      } finally {
        setLoading(false);
      }
    },
    [token],
  );

  // Growth: computed from real signup dates. One extra list call with
  // a large limit; if the server caps it below the total, the counts
  // cover only the rows returned and we say so (never fake full
  // coverage). Refreshes after add/remove so the numbers stay true.
  const loadGrowth = useCallback(async () => {
    setGrowthNote(null);
    try {
      const res = await adminApi.adminListSubscribers({
        token,
        page: 1,
        limit: GROWTH_LIMIT,
      });
      const rows = res.subscribers ?? [];
      const totalCount = res.total ?? rows.length;
      const now = Date.now();
      let last7 = 0;
      let last30 = 0;
      let prev30 = 0;
      for (const s of rows) {
        if (s.createdAt === null || s.createdAt === undefined) continue;
        const t = new Date(s.createdAt).getTime();
        if (Number.isNaN(t)) continue;
        const age = now - t;
        if (age < 0) continue;
        if (age <= 7 * DAY_MS) last7 += 1;
        if (age <= 30 * DAY_MS) last30 += 1;
        else if (age <= 60 * DAY_MS) prev30 += 1;
      }
      setGrowth({
        last7,
        last30,
        prev30,
        pct:
          prev30 > 0
            ? Math.round(((last30 - prev30) / prev30) * 100)
            : null,
        sample: rows.length,
      });
      if (rows.length < totalCount) {
        setGrowthNote(
          `Growth counts cover ${rows.length} of ${totalCount} subscribers (server returned at most ${GROWTH_LIMIT} rows).`,
        );
      }
    } catch {
      // Growth is a nice-to-have; the list still works without it.
      setGrowth(null);
      setGrowthNote("Growth could not be loaded.");
    }
  }, [token]);

  useEffect(() => {
    void load(1, "");
    void loadGrowth();
  }, [load, loadGrowth]);

  // Debounced search: typing filters the list; clearing restores it.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setAppliedSearch(search);
    }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    void load(1, appliedSearch);
  }, [appliedSearch, load]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!newEmail.trim()) {
      setError("Enter an email address.");
      return;
    }
    try {
      await adminApi.adminAddSubscriber({
        token,
        email: newEmail.trim(),
        topics: newTopics,
      });
      setNotice(
        `${newEmail.trim()} subscribed${
          newTopics.length > 0
            ? ` (topics: ${newTopics.map(topicLabel).join(", ")})`
            : " (all topics)"
        }.`,
      );
      setNewEmail("");
      setNewTopics([]);
      await load(1, appliedSearch);
      await loadGrowth();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add subscriber.");
    }
  }

  async function handleRemove(s: Subscriber) {
    if (
      !window.confirm(
        `Remove ${s.email} from the newsletter? They will stop receiving The Morning Briefing.`,
      )
    ) {
      return;
    }
    setBusyId(s.id);
    setError(null);
    setNotice(null);
    try {
      await adminApi.adminRemoveSubscriber({ token, id: s.id });
      setNotice(`${s.email} removed.`);
      await load(page, appliedSearch);
      await loadGrowth();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to remove subscriber.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendBriefing() {
    if (
      !window.confirm(
        "Send The Morning Briefing now to all subscribers? This sends once per click, even if today's scheduled briefing already went out.",
      )
    ) {
      return;
    }
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.adminSendBriefingNow({ token });
      if (res.sent) {
        const groups = (
          res as {
            groups?: { topics: string[]; recipients: number; stories: number; skipped: boolean }[];
          }
        ).groups;
        const groupText =
          groups && groups.length > 0
            ? ` Sent in ${groups.length} topic group${groups.length === 1 ? "" : "s"} — each subscriber got only their chosen topics${groups.some((g) => g.skipped) ? ` (${groups.filter((g) => g.skipped).length} group${groups.filter((g) => g.skipped).length === 1 ? "" : "s"} skipped — no stories in those topics)` : ""}.`
            : "";
        setNotice(
          `Briefing sent to ${res.recipients} subscriber${res.recipients === 1 ? "" : "s"}.${groupText}`,
        );
      } else if (res.status === "no_subscribers") {
        setNotice("No subscribers — nothing was sent.");
      } else {
        setNotice(
          `Briefing was not sent${res.error ? `: ${res.error}` : res.status ? ` (${res.status}).` : "."}`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send briefing.");
    } finally {
      setSending(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const growthLabel =
    growth === null
      ? "—"
      : growth.pct === null
        ? growth.last30 > 0
          ? "new"
          : "—"
        : `${growth.pct >= 0 ? "+" : ""}${growth.pct}%`;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Subscribers</h1>
      <p className="text-sm text-[var(--dim)]">
        Newsletter subscribers for The Morning Briefing. Each subscriber
        picks topics; an empty topic list means every topic.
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

      {/* Total + growth */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className={cardCls}>
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
            Total subscribers
          </p>
          <p className="mt-1 text-3xl font-black text-[var(--text)]">
            {total.toLocaleString("en-GB")}
          </p>
        </div>
        <div className={cardCls}>
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
            New — last 7 days
          </p>
          <p className="mt-1 text-3xl font-black text-[var(--text)]">
            {growth === null ? "—" : growth.last7.toLocaleString("en-GB")}
          </p>
        </div>
        <div className={cardCls}>
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
            New — last 30 days
          </p>
          <p className="mt-1 text-3xl font-black text-[var(--text)]">
            {growth === null ? "—" : growth.last30.toLocaleString("en-GB")}
          </p>
        </div>
        <div className={cardCls}>
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
            Growth vs previous 30 days
          </p>
          <p
            className={`mt-1 text-3xl font-black ${
              growth !== null && growth.pct !== null && growth.pct < 0
                ? "text-[#dd080c]"
                : "text-[#095220] dark:text-[#2f9e5f]"
            }`}
          >
            {growthLabel}
          </p>
          <p className="mt-1 text-xs text-[var(--dim)]">
            {growth === null
              ? "Signups in the last 30 days vs the 30 days before."
              : `${growth.last30} signups vs ${growth.prev30} in the previous 30 days.`}
          </p>
        </div>
      </div>
      {growthNote && (
        <p className="text-xs text-[var(--dim)]">{growthNote}</p>
      )}

      {/* Send briefing now */}
      <div className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text)]">
              Send Briefing Now
            </h2>
            <p className="text-sm text-[var(--dim)]">
              Compose from the current top stories and email every
              subscriber now. This is an explicit admin send — it sends once
              per click.
            </p>
          </div>
          <button
            type="button"
            className={btnPrimary}
            disabled={sending || total === 0}
            onClick={() => void handleSendBriefing()}
          >
            {sending ? "Sending…" : "Send Briefing Now"}
          </button>
        </div>
      </div>

      {/* Add subscriber */}
      <form onSubmit={handleAdd} className={cardCls}>
        <h2 className="mb-3 text-base font-bold text-[var(--text)]">
          Add subscriber
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            className={inputCls}
            placeholder="Email address"
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
          />
        </div>
        <fieldset className="mt-3">
          <legend className="text-sm font-semibold text-[var(--text)]">
            Topics (leave all unchecked for every topic)
          </legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {TOPICS.map((t) => (
              <label
                key={t.slug}
                className="flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--text)]"
              >
                <input
                  type="checkbox"
                  checked={newTopics.includes(t.slug)}
                  onChange={(e) =>
                    setNewTopics(
                      e.target.checked
                        ? [...newTopics, t.slug]
                        : newTopics.filter((x) => x !== t.slug),
                    )
                  }
                  className="h-4 w-4 accent-[#095220]"
                />
                {t.label}
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" className={`${btnPrimary} mt-4`}>
          Add subscriber
        </button>
      </form>

      {/* Subscriber list */}
      <div className={cardCls}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[var(--text)]">
            Subscribers ({total.toLocaleString("en-GB")})
          </h2>
          <div className="flex items-center gap-2">
            <input
              className={`${inputCls} w-64`}
              placeholder="Search by email…"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {appliedSearch && (
              <button
                type="button"
                className={btnGhost}
                onClick={() => setSearch("")}
              >
                Clear
              </button>
            )}
          </div>
        </div>
        {loading ? (
          <p className="text-sm text-[var(--dim)]">Loading…</p>
        ) : subscribers.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">
            {appliedSearch
              ? `No subscribers match “${appliedSearch}”.`
              : "No subscribers yet."}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--dim)]">
                    <th className="py-2 pr-3">Email</th>
                    <th className="py-2 pr-3">Topics</th>
                    <th className="py-2 pr-3">Subscribed</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {subscribers.map((s) => (
                    <tr
                      key={s.id}
                      className="border-b border-[var(--border)] last:border-0"
                    >
                      <td className="py-2 pr-3 font-semibold text-[var(--text)]">
                        {s.email}
                      </td>
                      <td className="py-2 pr-3">
                        {!s.topics || s.topics.length === 0 ? (
                          <span className="text-xs text-[var(--dim)]">
                            All topics
                          </span>
                        ) : (
                          <span className="flex flex-wrap gap-1">
                            {s.topics.map((t) => (
                              <span
                                key={t}
                                className="rounded-full bg-[#e6f2ea] px-2 py-0.5 text-xs font-bold text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]"
                              >
                                {topicLabel(t)}
                              </span>
                            ))}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-xs text-[var(--dim)]">
                        {fmtDate(s.createdAt)}
                      </td>
                      <td className="py-2">
                        <button
                          type="button"
                          className={btnDanger}
                          disabled={busyId === s.id}
                          onClick={() => void handleRemove(s)}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex items-center gap-3">
              <button
                type="button"
                className={btnGhost}
                disabled={page <= 1 || loading}
                onClick={() => void load(page - 1, appliedSearch)}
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
                onClick={() => void load(page + 1, appliedSearch)}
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
