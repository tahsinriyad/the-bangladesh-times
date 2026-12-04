// Assignments — assign original stories to reporters / editors (worker C).
// Form: pick a story + a team member (reporter or editor, from
// adminListUsers) + an optional note, via adminAssignStory. Below it:
// every assignment (adminListAssignments, no articleId = all) with who
// is assigned what, its status and due state, plus reporter performance
// (adminReporterStats: published count per reporter).
//
// NOTE: worker A (server/src/admin-actions.ts) has not landed yet, so
// the admin actions below are typed here from ADMIN-PLAN.md with the
// spec's exact names, cast over the existing `api` proxy — same pattern
// as NewsList / NewsEditor. When worker A lands, remove the cast.
// Honest gaps, kept visible in the UI instead of faked:
// - `story_assignments` in server/src/schema.ts has NO due-date column,
//   so a due date cannot be set or stored. The Due column shows the
//   server's due date when it returns one (optional `dueAt`/`dueDate`)
//   and otherwise shows the assignment's age in days.
// - adminAssignStory takes `assignee` as a string (per NewsEditor); this
//   page passes the team member's username. If worker A expects a user
//   id instead, reconcile the arg — the call site is the one place to fix.

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import type { AdminArticleRow } from "./NewsList";
import type { AssignmentRow } from "./NewsEditor";
import type { AdminRole, AdminUser } from "./Users";

interface AssignmentFull extends AssignmentRow {
  /** Assignment status from the schema: assigned / in_progress / done. */
  status?: string;
  /** Optional due date, if the server ever returns one. */
  dueAt?: string | number | null;
  dueDate?: string | number | null;
  updatedAt?: string | null;
}

interface ReporterStatRow {
  reporterId?: number | string | null;
  reporter?: string | null;
  reporterName?: string | null;
  name?: string | null;
  username?: string | null;
  published?: number | null;
  publishedCount?: number | null;
  count?: number | null;
  assigned?: number | null;
  inProgress?: number | null;
  done?: number | null;
  drafts?: number | null;
  pending?: number | null;
}

interface AssignmentsApi {
  adminListArticles: (args: {
    token: string;
    kind: "original";
    page?: number;
  }) => Promise<{
    articles: AdminArticleRow[];
    total?: number;
    page?: number;
  }>;
  adminListUsers: (args: {
    token: string;
  }) => Promise<{ users: AdminUser[] }>;
  adminAssignStory: (args: {
    token: string;
    articleId: number;
    assignee: string;
    note?: string;
  }) => Promise<{ ok?: boolean }>;
  adminListAssignments: (args: {
    token: string;
    articleId?: number;
  }) => Promise<{ assignments: AssignmentFull[] }>;
  adminReporterStats: (args: {
    token: string;
  }) => Promise<{
    stats?: ReporterStatRow[];
    reporters?: ReporterStatRow[];
  }>;
}

const admin = api as unknown as AssignmentsApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

function fmtTime(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
}

function ageDays(value: string | null | undefined): number | null {
  if (!value) return null;
  const d = new Date(value).getTime();
  if (Number.isNaN(d)) return null;
  return Math.max(0, Math.floor((Date.now() - d) / 86_400_000));
}

function statName(row: ReporterStatRow): string {
  return (
    row.reporterName ??
    row.reporter ??
    row.name ??
    row.username ??
    (row.reporterId != null ? `User #${row.reporterId}` : "Unknown reporter")
  );
}

function statPublished(row: ReporterStatRow): number {
  return row.published ?? row.publishedCount ?? row.count ?? 0;
}

const ASSIGNABLE_ROLES: AdminRole[] = ["reporter", "editor"];

const inputCls =
  "rounded border border-[#d8d5cc] bg-white px-2 py-1.5 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]";

export default function Assignments() {
  const [articles, setArticles] = useState<AdminArticleRow[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [assignments, setAssignments] = useState<AssignmentFull[]>([]);
  const [stats, setStats] = useState<ReporterStatRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [storyId, setStoryId] = useState("");
  const [assignee, setAssignee] = useState("");
  const [assignNote, setAssignNote] = useState("");
  const [assigning, setAssigning] = useState(false);

  const [filterAssignee, setFilterAssignee] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const all: AdminArticleRow[] = [];
      let total = Number.POSITIVE_INFINITY;
      let page = 1;
      while (all.length < total && page <= 10) {
        const res = await admin.adminListArticles({
          token: getToken(),
          kind: "original",
          page,
        });
        const rows = res.articles ?? [];
        all.push(...rows);
        total = res.total ?? rows.length;
        if (rows.length === 0) break;
        page += 1;
      }
      const [usersRes, assignRes, statsRes] = await Promise.all([
        admin.adminListUsers({ token: getToken() }),
        admin
          .adminListAssignments({ token: getToken() })
          .catch(() => ({ assignments: [] })),
        admin
          .adminReporterStats({ token: getToken() })
          .catch((): { stats?: ReporterStatRow[]; reporters?: ReporterStatRow[] } => ({
            stats: [],
          })),
      ]);
      setArticles(all);
      setUsers(usersRes.users ?? []);
      setAssignments(assignRes.assignments ?? []);
      setStats(statsRes.stats ?? statsRes.reporters ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load assignments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const titleById = useMemo(() => {
    const map = new Map<number, string>();
    for (const a of articles) map.set(a.id, a.title);
    return map;
  }, [articles]);

  const assignableUsers = useMemo(() => {
    const eligible = users.filter(
      (u) => ASSIGNABLE_ROLES.includes(u.role) && !u.suspended,
    );
    // If no reporter/editor exists yet, fall back to every active user
    // rather than showing an empty picker.
    return eligible.length > 0
      ? eligible
      : users.filter((u) => !u.suspended);
  }, [users]);

  const assigneeNames = useMemo(() => {
    const names = new Set<string>();
    for (const a of assignments) {
      if (a.assignee) names.add(a.assignee);
    }
    return [...names].sort();
  }, [assignments]);

  const filteredAssignments = useMemo(
    () =>
      assignments.filter((a) => {
        if (filterAssignee && a.assignee !== filterAssignee) return false;
        if (filterStatus && (a.status ?? "assigned") !== filterStatus)
          return false;
        return true;
      }),
    [assignments, filterAssignee, filterStatus],
  );

  const sortedStats = useMemo(
    () => [...stats].sort((a, b) => statPublished(b) - statPublished(a)),
    [stats],
  );

  async function assign(e: React.FormEvent) {
    e.preventDefault();
    const articleId = Number(storyId);
    if (!Number.isFinite(articleId) || articleId <= 0) {
      setError("Pick a story to assign.");
      return;
    }
    if (!assignee.trim()) {
      setError("Pick a reporter or editor to assign it to.");
      return;
    }
    setAssigning(true);
    setError(null);
    setNotice(null);
    try {
      await admin.adminAssignStory({
        token: getToken(),
        articleId,
        assignee: assignee.trim(),
        note: assignNote.trim() || undefined,
      });
      setNotice(
        `"${titleById.get(articleId) ?? `Story #${articleId}`}" assigned to ${assignee.trim()}.`,
      );
      setStoryId("");
      setAssignee("");
      setAssignNote("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assign story.");
    } finally {
      setAssigning(false);
    }
  }

  function dueState(a: AssignmentFull): { label: string; cls: string } {
    const dueRaw = a.dueAt ?? a.dueDate ?? null;
    const done = a.status === "done";
    if (dueRaw !== null && dueRaw !== undefined && dueRaw !== "") {
      const due = new Date(dueRaw).getTime();
      if (!Number.isNaN(due)) {
        if (done)
          return { label: `Due ${fmtTime(dueRaw)} · done`, cls: "text-[#095220]" };
        if (due < Date.now())
          return {
            label: `Overdue — was due ${fmtTime(dueRaw)}`,
            cls: "font-semibold text-[#dd080c]",
          };
        if (due - Date.now() < 3 * 86_400_000)
          return {
            label: `Due soon — ${fmtTime(dueRaw)}`,
            cls: "font-semibold text-amber-700 dark:text-amber-300",
          };
        return { label: `Due ${fmtTime(dueRaw)}`, cls: "" };
      }
    }
    // No due date stored for assignments: show age instead, never invent one.
    const age = ageDays(a.createdAt);
    if (done) return { label: "No due date · done", cls: "text-[#095220]" };
    if (age === null) return { label: "No due date set", cls: "" };
    return {
      label: `No due date · assigned ${age}d ago`,
      cls: age >= 7 ? "font-semibold text-amber-700 dark:text-amber-300" : "",
    };
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
            Assignments
          </h1>
          <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">
            Assign original stories to reporters and editors, see who is
            working on what, and how each reporter is performing.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold dark:border-[#38352f]"
        >
          Refresh
        </button>
      </div>

      {error && (
        <p className="rounded border border-[#dd080c] bg-[#fdecec] px-3 py-2 text-sm text-[#dd080c] dark:bg-[#2e1416]">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded border border-[#095220] bg-emerald-50 px-3 py-2 text-sm text-[#095220] dark:bg-emerald-950 dark:text-emerald-200">
          {notice}
        </p>
      )}

      {/* Assign form */}
      <form
        onSubmit={(e) => void assign(e)}
        className="space-y-3 rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]"
      >
        <h2 className="text-sm font-bold text-[#111111] dark:text-[#e8e6e0]">
          Assign a story
        </h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-60 flex-1 flex-col gap-1 text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
            Story
            <select
              value={storyId}
              onChange={(e) => setStoryId(e.target.value)}
              className={inputCls}
            >
              <option value="">Pick an original story…</option>
              {articles.map((a) => (
                <option key={a.id} value={a.id}>
                  #{a.id} — {a.title}
                  {a.status ? ` (${a.status})` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
            Assign to (reporter / editor)
            <select
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
              className={inputCls}
            >
              <option value="">Pick a team member…</option>
              {assignableUsers.map((u) => (
                <option key={u.id} value={u.username}>
                  {u.name} ({u.username} · {u.role})
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-52 flex-1 flex-col gap-1 text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
            Note (optional)
            <input
              value={assignNote}
              onChange={(e) => setAssignNote(e.target.value)}
              placeholder="e.g. Cover the Khulna angle first"
              className={inputCls}
            />
          </label>
          <button
            type="submit"
            disabled={assigning}
            className="rounded bg-[#095220] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a6b2a] disabled:opacity-50"
          >
            {assigning ? "Assigning…" : "Assign story"}
          </button>
        </div>
        <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
          Assigning the same story again creates a new assignment (reassign).
          Assignments have no due date in the system yet — see the Due column
          below.
        </p>
      </form>

      {/* Reporter performance */}
      <section className="rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
        <h2 className="text-sm font-bold text-[#111111] dark:text-[#e8e6e0]">
          Reporter performance
        </h2>
        <p className="mt-0.5 text-xs text-[#6b675e] dark:text-[#a09a8e]">
          Published stories per reporter, most-published first.
        </p>
        {loading ? (
          <p className="mt-3 text-sm text-[#6b675e] dark:text-[#a09a8e]">
            Loading…
          </p>
        ) : sortedStats.length === 0 ? (
          <p className="mt-3 rounded border border-dashed border-[#d8d5cc] p-4 text-center text-sm text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
            No reporter stats yet.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-120 text-left text-sm">
              <thead className="border-b border-[#d8d5cc] dark:border-[#38352f]">
                <tr className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                  <th className="px-2 py-1">Reporter</th>
                  <th className="px-2 py-1">Published</th>
                  <th className="px-2 py-1">Assigned</th>
                  <th className="px-2 py-1">In progress</th>
                  <th className="px-2 py-1">Done</th>
                </tr>
              </thead>
              <tbody>
                {sortedStats.map((row, i) => {
                  const key = `${statName(row)}-${row.reporterId ?? i}`;
                  return (
                    <tr
                      key={key}
                      className="border-b border-[#d8d5cc] last:border-0 dark:border-[#38352f]"
                    >
                      <td className="px-2 py-1.5 font-semibold">{statName(row)}</td>
                      <td className="px-2 py-1.5">
                        <span className="rounded bg-[#095220] px-2 py-0.5 text-xs font-bold text-white">
                          {statPublished(row)}
                        </span>
                      </td>
                      <td className="px-2 py-1.5">{row.assigned ?? "—"}</td>
                      <td className="px-2 py-1.5">{row.inProgress ?? "—"}</td>
                      <td className="px-2 py-1.5">{row.done ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Assignment list */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[#111111] dark:text-[#e8e6e0]">
            All assignments ({filteredAssignments.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            <select
              value={filterAssignee}
              onChange={(e) => setFilterAssignee(e.target.value)}
              aria-label="Filter by assignee"
              className={inputCls}
            >
              <option value="">All assignees</option>
              {assigneeNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              aria-label="Filter by status"
              className={inputCls}
            >
              <option value="">All statuses</option>
              <option value="assigned">Assigned</option>
              <option value="in_progress">In progress</option>
              <option value="done">Done</option>
            </select>
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">Loading…</p>
        ) : filteredAssignments.length === 0 ? (
          <p className="rounded border border-dashed border-[#d8d5cc] p-6 text-center text-sm text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
            No assignments match these filters.
          </p>
        ) : (
          <div className="overflow-x-auto rounded border border-[#d8d5cc] bg-white dark:border-[#38352f] dark:bg-[#1a1a1a]">
            <table className="w-full min-w-180 text-left text-sm">
              <thead className="border-b border-[#d8d5cc] bg-[#f3f1ea] dark:border-[#38352f] dark:bg-[#22201c]">
                <tr>
                  <th className="px-3 py-2">Story</th>
                  <th className="px-3 py-2">Assigned to</th>
                  <th className="px-3 py-2">Assigned by</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Due</th>
                  <th className="px-3 py-2">Note</th>
                  <th className="px-3 py-2">Assigned</th>
                </tr>
              </thead>
              <tbody>
                {filteredAssignments.map((a) => {
                  const due = dueState(a);
                  const status = a.status ?? "assigned";
                  return (
                    <tr
                      key={a.id}
                      className="border-b border-[#d8d5cc] last:border-0 dark:border-[#38352f]"
                    >
                      <td className="max-w-80 px-3 py-2">
                        <span className="block truncate font-semibold">
                          {titleById.get(a.articleId ?? -1) ??
                            `Story #${a.articleId ?? "?"}`}
                        </span>
                        <span className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                          #{a.articleId ?? "?"}
                        </span>
                      </td>
                      <td className="px-3 py-2">{a.assignee ?? "—"}</td>
                      <td className="px-3 py-2 text-xs">
                        {a.assignedBy ?? "—"}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded px-2 py-0.5 text-xs font-semibold ${
                            status === "done"
                              ? "bg-[#095220] text-white"
                              : status === "in_progress"
                                ? "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100"
                                : "bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-200"
                          }`}
                        >
                          {status === "in_progress"
                            ? "In progress"
                            : status === "done"
                              ? "Done"
                              : "Assigned"}
                        </span>
                      </td>
                      <td className={`px-3 py-2 text-xs ${due.cls}`}>
                        {due.label}
                      </td>
                      <td className="max-w-60 px-3 py-2 text-xs">
                        {a.note ?? "—"}
                      </td>
                      <td className="px-3 py-2 text-xs whitespace-nowrap">
                        {fmtTime(a.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
