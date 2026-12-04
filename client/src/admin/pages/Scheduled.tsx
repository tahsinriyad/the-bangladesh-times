// Scheduled page — scheduled publishing queue (worker C4).
// Original stories with a future scheduled_at, sorted by publish time,
// with edit / cancel / publish-now actions via adminUpdateOriginal and
// adminBulkOriginal.
//
// NOTE: worker A (server/src/admin-actions.ts) has not landed yet, so
// the admin actions below are typed here from ADMIN-PLAN.md with the
// spec's exact names, cast over the existing `api` proxy — same pattern
// as NewsList/NewsEditor. When worker A lands, remove the cast and use
// `api.adminListArticles(...)` directly.

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api";

export interface ScheduledStory {
  id: number;
  title: string;
  slug?: string | null;
  section?: string | null;
  language?: string | null;
  status?: string | null;
  scheduledAt?: string | null;
  publishedAt?: string | null;
  createdAt?: string | null;
  author?: string | null;
}

interface ScheduledApi {
  adminListArticles: (args: {
    token: string;
    kind: "original";
    status?: string;
    search?: string;
    page?: number;
  }) => Promise<{
    articles: ScheduledStory[];
    total?: number;
    page?: number;
  }>;
  adminUpdateOriginal: (args: {
    token: string;
    id: number;
    [key: string]: unknown;
  }) => Promise<{ article?: ScheduledStory; ok?: boolean }>;
  adminBulkOriginal: (args: {
    token: string;
    ids: number[];
    action: "publish" | "archive" | "trash" | "approve";
  }) => Promise<{ ok?: boolean; updated?: number }>;
}

const admin = api as unknown as ScheduledApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

const inputCls =
  "w-full rounded border border-[#d8d5cc] bg-white px-3 py-2 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]";
const labelCls =
  "block text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]";

/** "YYYY-MM-DDTHH:mm" for a datetime-local input, in local time. */
function toInputValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Human countdown, e.g. "in 2h 15m" or "in 3d 4h". */
function countdown(iso: string | null | undefined): string {
  if (!iso) return "—";
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return "due now";
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `in ${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `in ${hours}h ${mins % 60}m`;
  const days = Math.floor(hours / 24);
  return `in ${days}d ${hours % 24}h`;
}

export default function Scheduled() {
  const [stories, setStories] = useState<ScheduledStory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busyId, setBusyId] = useState<number | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  // Edit-schedule state (one row at a time).
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTime, setEditTime] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Ask for scheduled originals first; also pull the full originals
      // list as a fallback in case the server ignores the status filter
      // — the client-side filter below is the source of truth either way.
      const [byStatus, all] = await Promise.all([
        admin
          .adminListArticles({
            token: getToken(),
            kind: "original",
            status: "scheduled",
            page: 1,
          })
          .catch(() => ({ articles: [] as ScheduledStory[] })),
        admin
          .adminListArticles({
            token: getToken(),
            kind: "original",
            page: 1,
          })
          .catch(() => ({ articles: [] as ScheduledStory[] })),
      ]);
      const merged = new Map<number, ScheduledStory>();
      for (const s of [...(byStatus.articles ?? []), ...(all.articles ?? [])]) {
        merged.set(s.id, s);
      }
      const now = Date.now();
      const queue = [...merged.values()]
        .filter((s) => {
          if (!s.scheduledAt) return false;
          const t = new Date(s.scheduledAt).getTime();
          return !Number.isNaN(t) && t > now;
        })
        .sort(
          (a, b) =>
            new Date(a.scheduledAt as string).getTime() -
            new Date(b.scheduledAt as string).getTime(),
        );
      setStories(queue);
      setSelected(new Set());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load the queue.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return stories;
    return stories.filter((s) =>
      `${s.title} ${s.slug ?? ""} ${s.section ?? ""} ${s.author ?? ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [stories, search]);

  function toggleSelect(id: number, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function toggleSelectAll(checked: boolean) {
    setSelected(checked ? new Set(filtered.map((s) => s.id)) : new Set());
  }

  async function publishNow(ids: number[]) {
    if (ids.length === 0) return;
    setError(null);
    setNotice(null);
    if (ids.length === 1) setBusyId(ids[0] ?? null);
    else setBulkBusy(true);
    try {
      await admin.adminBulkOriginal({
        token: getToken(),
        ids,
        action: "publish",
      });
      setNotice(
        ids.length === 1
          ? "Story published now."
          : `${ids.length} stories published now.`,
      );
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not publish now.",
      );
    } finally {
      setBusyId(null);
      setBulkBusy(false);
    }
  }

  async function cancelSchedule(story: ScheduledStory) {
    if (
      !window.confirm(
        `Cancel the scheduled publish of "${story.title}"? It will return to draft.`,
      )
    ) {
      return;
    }
    setBusyId(story.id);
    setError(null);
    setNotice(null);
    try {
      // Clear the time and drop the status back to draft, mirroring
      // how NewsEditor saves status + scheduledAt together.
      await admin.adminUpdateOriginal({
        token: getToken(),
        id: story.id,
        scheduledAt: null,
        status: "draft",
      });
      setNotice(`Scheduled publish cancelled for “${story.title}”.`);
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not cancel schedule.",
      );
    } finally {
      setBusyId(null);
    }
  }

  function startEdit(story: ScheduledStory) {
    setEditingId(story.id);
    setEditTime(toInputValue(story.scheduledAt));
    setNotice(null);
  }

  async function saveEdit(story: ScheduledStory) {
    if (!editTime) {
      setError("Pick a publish time first.");
      return;
    }
    const when = new Date(editTime);
    if (Number.isNaN(when.getTime())) {
      setError("That publish time is not valid.");
      return;
    }
    if (when.getTime() <= Date.now()) {
      setError(
        "That time is in the past — pick a future time, or use Publish now.",
      );
      return;
    }
    setBusyId(story.id);
    setError(null);
    try {
      await admin.adminUpdateOriginal({
        token: getToken(),
        id: story.id,
        scheduledAt: when.toISOString(),
        status: "scheduled",
      });
      setNotice(`“${story.title}” rescheduled for ${when.toLocaleString()}.`);
      setEditingId(null);
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not reschedule.",
      );
    } finally {
      setBusyId(null);
    }
  }

  const selectedCount = selected.size;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
          Scheduled Publishing
        </h1>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold dark:border-[#38352f]"
        >
          Refresh
        </button>
      </div>
      <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">
        Original stories with a future publish time, earliest first. Times
        are shown in your local timezone.
      </p>

      {/* Search */}
      <label className="flex min-w-52 max-w-md flex-col gap-1 text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
        Search the queue
        <span className="flex gap-2">
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") setSearch(searchInput.trim());
            }}
            placeholder="Title, slug, section, author…"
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

      {/* Bulk publish-now */}
      {selectedCount > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded border border-[#095220] bg-emerald-50 p-3 text-sm dark:bg-emerald-950">
          <span className="font-semibold">{selectedCount} selected</span>
          <button
            type="button"
            disabled={bulkBusy}
            onClick={() =>
              void publishNow(filtered.filter((s) => selected.has(s.id)).map((s) => s.id))
            }
            className="rounded bg-[#095220] px-3 py-1 text-xs font-semibold text-white hover:bg-[#0a6b2a] disabled:opacity-50"
          >
            {bulkBusy ? "Publishing…" : "Publish now"}
          </button>
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            className="rounded border border-[#d8d5cc] px-3 py-1 text-xs font-semibold dark:border-[#38352f]"
          >
            Clear
          </button>
          <span className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
            Publishes the selected stories immediately, ahead of schedule.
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
      ) : filtered.length === 0 ? (
        <p className="rounded border border-dashed border-[#d8d5cc] p-6 text-center text-sm text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
          {stories.length === 0
            ? "Nothing is scheduled — no original story has a future publish time."
            : "No scheduled stories match this search."}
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
                      filtered.length > 0 &&
                      selectedCount === filtered.length
                    }
                    onChange={(e) => toggleSelectAll(e.target.checked)}
                  />
                </th>
                <th className="px-3 py-2">Story</th>
                <th className="px-3 py-2">Publish at</th>
                <th className="px-3 py-2">In</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((story) => {
                const busy = busyId === story.id;
                const editing = editingId === story.id;
                return (
                  <tr
                    key={story.id}
                    className="border-b border-[#d8d5cc] align-top last:border-0 dark:border-[#38352f]"
                  >
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={`Select ${story.title}`}
                        checked={selected.has(story.id)}
                        onChange={(e) =>
                          toggleSelect(story.id, e.target.checked)
                        }
                      />
                    </td>
                    <td className="max-w-90 px-3 py-2">
                      <span className="block font-semibold text-[#111111] dark:text-[#e8e6e0]">
                        {story.title}
                      </span>
                      <span className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                        {story.slug ? `/${story.slug}` : "No slug"}
                        {story.section ? ` · ${story.section}` : ""}
                        {story.language === "bn" ? " · বাংলা" : " · English"}
                        {story.author ? ` · ${story.author}` : ""}
                      </span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {editing ? (
                        <label className={labelCls}>
                          New publish time
                          <input
                            type="datetime-local"
                            value={editTime}
                            onChange={(e) => setEditTime(e.target.value)}
                            className={inputCls}
                          />
                        </label>
                      ) : (
                        <span className="text-xs">
                          {story.scheduledAt
                            ? new Date(story.scheduledAt).toLocaleString()
                            : "—"}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className="rounded bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-900 dark:bg-sky-900 dark:text-sky-100">
                        {countdown(story.scheduledAt)}
                      </span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {editing ? (
                        <span className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void saveEdit(story)}
                            className="rounded bg-[#095220] px-3 py-1 text-xs font-semibold text-white hover:bg-[#0a6b2a] disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded border border-[#d8d5cc] px-3 py-1 text-xs font-semibold dark:border-[#38352f]"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <span className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => startEdit(story)}
                            className="text-xs font-semibold text-[#095220] underline disabled:opacity-50 dark:text-[#2f9e5f]"
                          >
                            Edit time
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void publishNow([story.id])}
                            className="text-xs font-semibold text-[#095220] underline disabled:opacity-50 dark:text-[#2f9e5f]"
                          >
                            Publish now
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void cancelSchedule(story)}
                            className="text-xs font-semibold text-[#dd080c] underline disabled:opacity-50"
                          >
                            Cancel
                          </button>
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
        Showing {filtered.length} of {stories.length} scheduled stories.
        “Publish now” publishes immediately via adminBulkOriginal; “Cancel”
        clears the scheduled time and returns the story to draft.
      </p>
    </div>
  );
}
