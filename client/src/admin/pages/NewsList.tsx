// News list — RSS + original stories (worker C).
// RSS rows are READ-ONLY for full edit: only flag toggles (featured /
// breaking / hidden / archived) via adminSetArticleFlag. Originals get the
// full editor. Bulk actions apply adminBulkOriginal to selected originals
// and adminSetArticleFlag per selected RSS row where applicable.
//
// NOTE: worker A (server/src/admin-actions.ts) has not landed yet, so the
// admin actions below are typed here from ADMIN-PLAN.md with the spec's
// exact names, cast over the existing `api` proxy. When worker A lands,
// remove the cast and use `api.adminListArticles(...)` directly — the
// names and arg shapes must stay as specified here.

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import NewsEditor from "./NewsEditor";
import Scheduled from "./Scheduled";
import Workflow from "./Workflow";

export type AdminArticleKind = "rss" | "original";
export type AdminArticleStatus =
  | "draft"
  | "pending"
  | "approved"
  | "published"
  | "archived"
  | "scheduled"
  | "trashed";

export interface AdminArticleRow {
  id: number;
  kind: AdminArticleKind;
  title: string;
  description?: string | null;
  source?: string | null;
  section?: string | null;
  language?: string | null;
  status: AdminArticleStatus | string;
  featured?: boolean;
  breaking?: boolean;
  hidden?: boolean;
  archived?: boolean;
  views?: number;
  publishedAt?: string | null;
  createdAt?: string | null;
  author?: string | null;
}

interface AdminListArticlesApi {
  adminListArticles: (args: {
    token: string;
    kind?: "all" | "rss" | "original";
    status?: string;
    search?: string;
    section?: string;
    page?: number;
  }) => Promise<{
    articles: AdminArticleRow[];
    total?: number;
    page?: number;
  }>;
  adminBulkOriginal: (args: {
    token: string;
    ids: number[];
    action: "publish" | "archive" | "trash" | "approve";
  }) => Promise<{ ok?: boolean; updated?: number }>;
  adminSetArticleFlag: (args: {
    token: string;
    articleId: number;
    flag: "hidden" | "featured" | "breaking" | "archived";
    value: boolean;
  }) => Promise<{ ok?: boolean }>;
  adminUpdateOriginal: (args: {
    token: string;
    id: number;
    featured?: boolean;
    breaking?: boolean;
  }) => Promise<{ ok?: boolean }>;
  adminDeleteOriginal: (args: {
    token: string;
    id: number;
  }) => Promise<{ ok?: boolean }>;
}

const admin = api as unknown as AdminListArticlesApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "draft", label: "Draft" },
  { value: "pending", label: "Pending review" },
  { value: "approved", label: "Approved" },
  { value: "published", label: "Published" },
  { value: "scheduled", label: "Scheduled" },
  { value: "archived", label: "Archived" },
  { value: "trashed", label: "Trashed" },
];

const SECTIONS = [
  "",
  "National",
  "Politics",
  "World",
  "Business",
  "Sports",
  "Entertainment",
  "Technology",
  "Opinion",
  "Education",
  "Health",
  "Lifestyle",
];

function statusBadge(status: string): string {
  switch (status) {
    case "published":
      return "bg-[#095220] text-white";
    case "draft":
      return "bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-200";
    case "pending":
      return "bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100";
    case "approved":
      return "bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100";
    case "scheduled":
      return "bg-sky-100 text-sky-900 dark:bg-sky-900 dark:text-sky-100";
    case "archived":
      return "bg-stone-200 text-stone-700 dark:bg-stone-700 dark:text-stone-200";
    case "trashed":
      return "bg-[#dd080c] text-white";
    default:
      return "bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-200";
  }
}

export interface NewsListProps {
  /** Called when the shell wants to open the editor for an original. */
  onEditOriginal?: (id: number | null) => void;
}

export default function NewsList({ onEditOriginal }: NewsListProps) {
  const [kind, setKind] = useState<"all" | "rss" | "original">("all");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [section, setSection] = useState("");
  const [articles, setArticles] = useState<AdminArticleRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  // Sector C sub-pages wired in by the lead: workflow board (C3) and
  // scheduled queue (C4) open inline here until the shell (worker B)
  // registers them as nav items in AdminApp.
  const [subView, setSubView] = useState<"list" | "workflow" | "scheduled">(
    "list",
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await admin.adminListArticles({
        token: getToken(),
        kind,
        status: status || undefined,
        search: search || undefined,
        section: section || undefined,
        page: 1,
      });
      setArticles(res.articles ?? []);
      setTotal(res.total ?? res.articles?.length ?? 0);
      setSelected(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load articles.");
    } finally {
      setLoading(false);
    }
  }, [kind, status, search, section]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedRows = useMemo(
    () => articles.filter((a) => selected.has(a.id)),
    [articles, selected],
  );

  function toggleSelect(id: number, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleSelectAll(checked: boolean) {
    setSelected(checked ? new Set(articles.map((a) => a.id)) : new Set());
  }

  async function runBulk(action: "publish" | "archive" | "trash" | "approve") {
    const originals = selectedRows.filter((r) => r.kind === "original");
    const rss = selectedRows.filter((r) => r.kind === "rss");
    setError(null);
    setNotice(null);
    try {
      if (originals.length > 0) {
        await admin.adminBulkOriginal({
          token: getToken(),
          ids: originals.map((r) => r.id),
          action,
        });
      }
      // RSS rows have no bulk endpoint: archive/trash map to the
      // per-row override flag, publish/approve do not apply to RSS.
      if (rss.length > 0 && (action === "archive" || action === "trash")) {
        for (const row of rss) {
          await admin.adminSetArticleFlag({
            token: getToken(),
            articleId: row.id,
            flag: "archived",
            value: true,
          });
        }
      }
      const skipped =
        rss.length > 0 && (action === "publish" || action === "approve")
          ? ` ${rss.length} RSS row(s) skipped (bulk ${action} does not apply to RSS).`
          : "";
      setNotice(
        `Bulk ${action}: ${originals.length} original(s) updated` +
          (rss.length > 0 && (action === "archive" || action === "trash")
            ? `, ${rss.length} RSS row(s) archived.` 
            : ".") +
          skipped,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk action failed.");
    }
  }

  async function toggleFlag(
    row: AdminArticleRow,
    flag: "featured" | "breaking" | "hidden" | "archived",
  ) {
    const value = !(row[flag] ?? false);
    setBusyId(row.id);
    setError(null);
    try {
      if (row.kind === "rss") {
        await admin.adminSetArticleFlag({
          token: getToken(),
          articleId: row.id,
          flag,
          value,
        });
      } else if (flag === "featured" || flag === "breaking") {
        await admin.adminUpdateOriginal({
          token: getToken(),
          id: row.id,
          [flag]: value,
        });
      } else {
        // hidden/archived on an original maps to a status change via
        // the bulk endpoint (archive) — hidden has no original status,
        // so archive is the honest nearest action.
        await admin.adminBulkOriginal({
          token: getToken(),
          ids: [row.id],
          action: "archive",
        });
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update flag.");
    } finally {
      setBusyId(null);
    }
  }

  async function trashOriginal(row: AdminArticleRow) {
    if (!window.confirm(`Move "${row.title}" to trash?`)) return;
    setError(null);
    try {
      await admin.adminDeleteOriginal({ token: getToken(), id: row.id });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not trash article.");
    }
  }

  function openEditor(row: AdminArticleRow) {
    if (row.kind === "rss") return; // RSS rows are read-only for full edit.
    if (onEditOriginal) onEditOriginal(row.id);
    else setEditingId(row.id);
  }

  function openCreate() {
    if (onEditOriginal) onEditOriginal(null);
    else setCreating(true);
  }

  if (subView === "workflow") {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => {
            setSubView("list");
            void load();
          }}
          className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold dark:border-[#38352f]"
        >
          ← Back to News
        </button>
        <Workflow />
      </div>
    );
  }

  if (subView === "scheduled") {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => {
            setSubView("list");
            void load();
          }}
          className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold dark:border-[#38352f]"
        >
          ← Back to News
        </button>
        <Scheduled />
      </div>
    );
  }

  if (editingId !== null || creating) {
    return (
      <NewsEditor
        articleId={creating ? null : editingId}
        onBack={() => {
          setEditingId(null);
          setCreating(false);
          void load();
        }}
        onSaved={() => {
          setEditingId(null);
          setCreating(false);
          void load();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
          News
        </h1>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubView("workflow")}
            className="rounded border border-[#095220] px-3 py-2 text-sm font-semibold text-[#095220] dark:text-[#2f9e5f]"
          >
            Workflow Board
          </button>
          <button
            type="button"
            onClick={() => setSubView("scheduled")}
            className="rounded border border-[#095220] px-3 py-2 text-sm font-semibold text-[#095220] dark:text-[#2f9e5f]"
          >
            Scheduled Queue
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="rounded bg-[#095220] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a6b2a]"
          >
            + New Original Story
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3 rounded border border-[#d8d5cc] bg-white p-3 dark:border-[#38352f] dark:bg-[#1a1a1a]">
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
          Source
          <select
            value={kind}
            onChange={(e) =>
              setKind(e.target.value as "all" | "rss" | "original")
            }
            className="rounded border border-[#d8d5cc] bg-white px-2 py-1.5 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]"
          >
            <option value="all">All (RSS + Original)</option>
            <option value="rss">RSS only</option>
            <option value="original">Original only</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
          Status
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded border border-[#d8d5cc] bg-white px-2 py-1.5 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]"
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
          Section
          <select
            value={section}
            onChange={(e) => setSection(e.target.value)}
            className="rounded border border-[#d8d5cc] bg-white px-2 py-1.5 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]"
          >
            {SECTIONS.map((s) => (
              <option key={s} value={s}>
                {s === "" ? "All sections" : s}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-52 flex-1 flex-col gap-1 text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
          Search
          <span className="flex gap-2">
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") setSearch(searchInput.trim());
              }}
              placeholder="Title, source, author…"
              className="w-full rounded border border-[#d8d5cc] bg-white px-2 py-1.5 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]"
            />
            <button
              type="button"
              onClick={() => setSearch(searchInput.trim())}
              className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold dark:border-[#38352f]"
            >
              Search
            </button>
          </span>
        </label>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold dark:border-[#38352f]"
        >
          Refresh
        </button>
      </div>

      {/* Bulk actions */}
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded border border-[#095220] bg-emerald-50 p-3 text-sm dark:bg-emerald-950">
          <span className="font-semibold">{selected.size} selected</span>
          {(
            [
              ["publish", "Publish"],
              ["approve", "Approve"],
              ["archive", "Archive"],
              ["trash", "Trash"],
            ] as const
          ).map(([action, label]) => (
            <button
              key={action}
              type="button"
              onClick={() => void runBulk(action)}
              className="rounded bg-[#095220] px-3 py-1 text-xs font-semibold text-white hover:bg-[#0a6b2a]"
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className="rounded border border-[#d8d5cc] px-3 py-1 text-xs font-semibold dark:border-[#38352f]"
          >
            Clear
          </button>
          <span className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
            Bulk publish/approve apply to originals only; archive/trash also
            archive RSS rows.
          </span>
        </div>
      )}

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

      {loading ? (
        <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">Loading…</p>
      ) : articles.length === 0 ? (
        <p className="rounded border border-dashed border-[#d8d5cc] p-6 text-center text-sm text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
          No articles match these filters.
        </p>
      ) : (
        <div className="overflow-x-auto rounded border border-[#d8d5cc] bg-white dark:border-[#38352f] dark:bg-[#1a1a1a]">
          <table className="w-full min-w-180 text-left text-sm">
            <thead className="border-b border-[#d8d5cc] bg-[#f3f1ea] dark:border-[#38352f] dark:bg-[#22201c]">
              <tr>
                <th className="px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    checked={
                      articles.length > 0 && selected.size === articles.length
                    }
                    onChange={(e) => toggleSelectAll(e.target.checked)}
                  />
                </th>
                <th className="px-3 py-2">Title</th>
                <th className="px-3 py-2">Kind</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Source / Section</th>
                <th className="px-3 py-2">Published</th>
                <th className="px-3 py-2">Views</th>
                <th className="px-3 py-2">Flags</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {articles.map((row) => {
                const busy = busyId === row.id;
                return (
                  <tr
                    key={`${row.kind}-${row.id}`}
                    className="border-b border-[#d8d5cc] last:border-0 dark:border-[#38352f]"
                  >
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={`Select ${row.title}`}
                        checked={selected.has(row.id)}
                        onChange={(e) =>
                          toggleSelect(row.id, e.target.checked)
                        }
                      />
                    </td>
                    <td className="max-w-90 px-3 py-2">
                      <span className="block truncate font-semibold">
                        {row.title}
                      </span>
                      {row.kind === "rss" && (
                        <span className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                          RSS — read-only (flags only)
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-semibold ${
                          row.kind === "original"
                            ? "bg-[#095220] text-white"
                            : "bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-200"
                        }`}
                      >
                        {row.kind === "original" ? "Original" : "RSS"}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-semibold ${statusBadge(String(row.status))}`}
                      >
                        {row.hidden
                          ? "hidden"
                          : row.archived
                            ? "archived"
                            : String(row.status)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {row.source ?? "—"}
                      {row.section ? ` · ${row.section}` : ""}
                    </td>
                    <td className="px-3 py-2 text-xs whitespace-nowrap">
                      {row.publishedAt
                        ? new Date(row.publishedAt).toLocaleString()
                        : "—"}
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {row.views ?? 0}
                    </td>
                    <td className="px-3 py-2">
                      <span className="flex flex-wrap gap-1">
                        {(
                          [
                            ["featured", "Featured"],
                            ["breaking", "Breaking"],
                            ["hidden", "Hidden"],
                            ["archived", "Archived"],
                          ] as const
                        ).map(([flag, label]) => {
                          const on = row[flag] ?? false;
                          return (
                            <button
                              key={flag}
                              type="button"
                              disabled={busy}
                              title={`${on ? "Unset" : "Set"} ${label.toLowerCase()}`}
                              onClick={() => void toggleFlag(row, flag)}
                              className={`rounded border px-2 py-0.5 text-xs font-semibold disabled:opacity-50 ${
                                on
                                  ? flag === "hidden" || flag === "archived"
                                    ? "border-[#dd080c] bg-[#fdecec] text-[#dd080c] dark:bg-[#2e1416]"
                                    : "border-[#095220] bg-emerald-50 text-[#095220] dark:bg-emerald-950"
                                  : "border-[#d8d5cc] text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]"
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {row.kind === "original" ? (
                        <span className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => openEditor(row)}
                            className="text-xs font-semibold text-[#095220] underline dark:text-[#2f9e5f]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void trashOriginal(row)}
                            className="text-xs font-semibold text-[#dd080c] underline"
                          >
                            Trash
                          </button>
                        </span>
                      ) : (
                        <span className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                          Read-only
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
        Showing {articles.length} of {total} articles. RSS stories can only
        be flagged, hidden or archived here — their content is never edited
        from the admin panel.
      </p>
    </div>
  );
}
