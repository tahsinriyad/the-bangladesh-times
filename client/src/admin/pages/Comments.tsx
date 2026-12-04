// Admin — Comments moderation (worker D).
// Approve / hide / delete reader comments, shown with the story title.
// Actions are the spec's exact names from ADMIN-PLAN.md
// (server/src/admin-actions.ts, worker A).

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

type CommentStatus = "visible" | "hidden" | "deleted";

interface AdminComment {
  id: number;
  articleId: number;
  storyTitle: string;
  authorName: string;
  body: string;
  status: CommentStatus;
  createdAt: string | number | null;
}

interface AdminApi {
  adminListComments(args: {
    token: string;
    status?: string;
    page?: number;
    limit?: number;
  }): Promise<{ comments: AdminComment[]; total: number; page: number }>;
  adminModerateComment(args: {
    token: string;
    id: number;
    action: "approve" | "hide" | "delete";
  }): Promise<{ ok: boolean }>;
}

const adminApi = api as unknown as AdminApi;

const btnGhost =
  "rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--space-surface-alt)] disabled:opacity-50";
const btnDanger =
  "rounded-lg bg-[#dd080c] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b00609] disabled:opacity-50";
const btnPrimary =
  "rounded-lg bg-[#095220] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0a6b2a] disabled:opacity-50";
const cardCls =
  "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm";
const inputCls =
  "rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]";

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

const STATUS_BADGE: Record<CommentStatus, string> = {
  visible:
    "bg-[#e6f2ea] text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]",
  hidden:
    "bg-[var(--space-surface-alt)] text-[var(--dim)]",
  deleted: "bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416]",
};

export default function CommentsPage({
  token: tokenProp,
}: {
  token?: string;
}) {
  const token = getToken(tokenProp);
  const [comments, setComments] = useState<AdminComment[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<"all" | CommentStatus>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(
    async (p: number, f: typeof filter) => {
      setLoading(true);
      setError(null);
      try {
        const res = await adminApi.adminListComments({
          token,
          page: p,
          limit: PAGE_SIZE,
          ...(f === "all" ? {} : { status: f }),
        });
        setComments(res.comments ?? []);
        setTotal(res.total ?? 0);
        setPage(res.page ?? p);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load comments.");
      } finally {
        setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    void load(1, filter);
  }, [load, filter]);

  async function moderate(
    c: AdminComment,
    action: "approve" | "hide" | "delete",
  ) {
    if (
      action === "delete" &&
      !window.confirm("Delete this comment permanently? This cannot be undone.")
    ) {
      return;
    }
    setBusyId(c.id);
    setError(null);
    setNotice(null);
    try {
      await adminApi.adminModerateComment({ token, id: c.id, action });
      setNotice(
        action === "approve"
          ? "Comment approved — visible on the story."
          : action === "hide"
            ? "Comment hidden — no longer visible on the story."
            : "Comment deleted.",
      );
      await load(page, filter);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to moderate comment.");
    } finally {
      setBusyId(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Comments</h1>
      <p className="text-sm text-[var(--dim)]">
        Reader comments on stories. Approve to show, hide to remove from the
        story without deleting, delete to remove permanently.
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

      <div className={cardCls}>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <label className="text-sm font-semibold text-[var(--text)]">
            Show
            <select
              className={`${inputCls} ml-2`}
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as typeof filter);
                setPage(1);
              }}
            >
              <option value="all">All comments</option>
              <option value="visible">Visible</option>
              <option value="hidden">Hidden</option>
              <option value="deleted">Deleted</option>
            </select>
          </label>
          <span className="text-sm text-[var(--dim)]">
            {total} comment{total === 1 ? "" : "s"}
          </span>
        </div>

        {loading ? (
          <p className="text-sm text-[var(--dim)]">Loading…</p>
        ) : comments.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">No comments found.</p>
        ) : (
          <>
            <div className="space-y-3">
              {comments.map((c) => (
                <article
                  key={c.id}
                  className="rounded-xl border border-[var(--border)] p-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[var(--text)]">
                      {c.authorName}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_BADGE[c.status]}`}
                    >
                      {c.status}
                    </span>
                    <span className="text-xs text-[var(--dim)]">
                      {fmtDate(c.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--dim)]">
                    On story:{" "}
                    <span className="font-semibold text-[var(--text)]">
                      {c.storyTitle}
                    </span>
                  </p>
                  <p className="mt-2 text-sm text-[var(--text)]">{c.body}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {c.status !== "visible" && (
                      <button
                        type="button"
                        className={btnPrimary}
                        disabled={busyId === c.id}
                        onClick={() => void moderate(c, "approve")}
                      >
                        Approve
                      </button>
                    )}
                    {c.status !== "hidden" && (
                      <button
                        type="button"
                        className={btnGhost}
                        disabled={busyId === c.id}
                        onClick={() => void moderate(c, "hide")}
                      >
                        Hide
                      </button>
                    )}
                    {c.status !== "deleted" && (
                      <button
                        type="button"
                        className={btnDanger}
                        disabled={busyId === c.id}
                        onClick={() => void moderate(c, "delete")}
                      >
                        Delete
                      </button>
                    )}
                  </div>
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
