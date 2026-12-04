// Editorial workflow board — original stories by stage (worker C).
// Columns: Reporter (draft) → Sub Editor (pending) → News Editor
// (approved) → Publish (published / scheduled). Each card shows the
// latest assignment and has an expandable internal-notes thread.
// Actions: approve / request-changes / reject move the story between
// stages via adminBulkOriginal (approve, publish, archive) and
// adminUpdateOriginal (send back to draft / send for review).
//
// NOTE: worker A (server/src/admin-actions.ts) has not landed yet, so
// the admin actions below are typed here from ADMIN-PLAN.md with the
// spec's exact names, cast over the existing `api` proxy — same pattern
// as NewsList / NewsEditor. When worker A lands, remove the cast.
// One honest caveat: the `original_articles.status` enum in
// server/src/schema.ts lists draft / pending / published / scheduled /
// archived / trashed but NOT "approved", while the plan's bulk action
// is "approve" and NewsList already treats "approved" as a status. The
// News Editor column therefore shows stories whose status is
// "approved" when the server returns them; if worker A maps approve to
// a different stored value, the column stays empty until reconciled.

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import type { AdminArticleRow } from "./NewsList";
import type { AssignmentRow } from "./NewsEditor";

interface WorkflowApi {
  adminListArticles: (args: {
    token: string;
    kind: "original";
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
  adminUpdateOriginal: (args: {
    token: string;
    id: number;
    status?: string;
  }) => Promise<{ ok?: boolean }>;
  adminListAssignments: (args: {
    token: string;
    articleId?: number;
  }) => Promise<{ assignments: AssignmentRow[] }>;
  adminInternalNotes: (args: {
    token: string;
    articleId: number;
    note?: string;
  }) => Promise<{ notes?: string; note?: string }>;
}

const admin = api as unknown as WorkflowApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

type StageKey = "draft" | "pending" | "approved" | "published";

const STAGES: {
  key: StageKey;
  title: string;
  subtitle: string;
  headerCls: string;
}[] = [
  {
    key: "draft",
    title: "Reporter",
    subtitle: "Drafts being written",
    headerCls: "bg-gray-100 dark:bg-[#22201c]",
  },
  {
    key: "pending",
    title: "Sub Editor",
    subtitle: "Waiting for sub-editing",
    headerCls: "bg-amber-50 dark:bg-amber-950",
  },
  {
    key: "approved",
    title: "News Editor",
    subtitle: "Approved, waiting to publish",
    headerCls: "bg-emerald-50 dark:bg-emerald-950",
  },
  {
    key: "published",
    title: "Publish",
    subtitle: "Published & scheduled",
    headerCls: "bg-[#095220] text-white",
  },
];

function stageOf(row: AdminArticleRow): StageKey | null {
  switch (String(row.status)) {
    case "draft":
      return "draft";
    case "pending":
      return "pending";
    case "approved":
      return "approved";
    case "published":
    case "scheduled":
      return "published";
    default:
      return null; // archived / trashed: off the board
  }
}

function fmtTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
}

const btnGreen =
  "rounded bg-[#095220] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#0a6b2a] disabled:opacity-50";
const btnGhost =
  "rounded border border-[#d8d5cc] px-2.5 py-1 text-xs font-semibold dark:border-[#38352f] disabled:opacity-50";
const btnRed =
  "rounded border border-[#dd080c] px-2.5 py-1 text-xs font-semibold text-[#dd080c] disabled:opacity-50";

export default function Workflow() {
  const [articles, setArticles] = useState<AdminArticleRow[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [notesDraft, setNotesDraft] = useState("");
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesSaving, setNotesSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // adminListArticles is paged: walk pages until we have `total`.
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
      const assignRes = await admin
        .adminListAssignments({ token: getToken() })
        .catch(() => ({ assignments: [] }));
      setArticles(all);
      setAssignments(assignRes.assignments ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load board.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const byStage = useMemo(() => {
    const map: Record<StageKey, AdminArticleRow[]> = {
      draft: [],
      pending: [],
      approved: [],
      published: [],
    };
    for (const row of articles) {
      const stage = stageOf(row);
      if (stage) map[stage].push(row);
    }
    return map;
  }, [articles]);

  const offBoard = useMemo(
    () => articles.filter((a) => stageOf(a) === null),
    [articles],
  );

  const latestAssignment = useCallback(
    (articleId: number): AssignmentRow | undefined => {
      const rows = assignments.filter((a) => a.articleId === articleId);
      return rows[rows.length - 1];
    },
    [assignments],
  );

  async function moveStory(
    row: AdminArticleRow,
    action:
      | { kind: "status"; status: "pending" | "draft" }
      | { kind: "bulk"; bulk: "approve" | "publish" | "archive" },
    verb: string,
  ) {
    setBusyId(row.id);
    setError(null);
    setNotice(null);
    try {
      if (action.kind === "bulk") {
        await admin.adminBulkOriginal({
          token: getToken(),
          ids: [row.id],
          action: action.bulk,
        });
      } else {
        await admin.adminUpdateOriginal({
          token: getToken(),
          id: row.id,
          status: action.status,
        });
      }
      setNotice(`"${row.title}" — ${verb}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  }

  /** Send back to the Reporter stage with an internal note explaining why. */
  async function sendBack(
    row: AdminArticleRow,
    kind: "Rejected" | "Changes requested",
  ) {
    const reason = window.prompt(
      `${kind} — reason for the reporter (saved as an internal note):`,
      "",
    );
    if (reason === null) return; // cancelled
    setBusyId(row.id);
    setError(null);
    setNotice(null);
    try {
      if (reason.trim()) {
        const current = await admin
          .adminInternalNotes({ token: getToken(), articleId: row.id })
          .catch((): { notes?: string; note?: string } => ({ notes: "" }));
        const prev = current.notes ?? current.note ?? "";
        const stamped = `[${kind}] ${reason.trim()}`;
        await admin.adminInternalNotes({
          token: getToken(),
          articleId: row.id,
          note: prev ? `${prev}\n${stamped}` : stamped,
        });
        setNotes((prevNotes) => ({
          ...prevNotes,
          [row.id]: prev ? `${prev}\n${stamped}` : stamped,
        }));
      }
      await admin.adminUpdateOriginal({
        token: getToken(),
        id: row.id,
        status: "draft",
      });
      setNotice(`"${row.title}" — sent back to Reporter (${kind.toLowerCase()}).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleNotes(row: AdminArticleRow) {
    if (expandedId === row.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(row.id);
    if (notes[row.id] !== undefined) {
      setNotesDraft(notes[row.id] ?? "");
      return;
    }
    setNotesLoading(true);
    setError(null);
    try {
      const res = await admin.adminInternalNotes({
        token: getToken(),
        articleId: row.id,
      });
      const text = res.notes ?? res.note ?? "";
      setNotes((prev) => ({ ...prev, [row.id]: text }));
      setNotesDraft(text);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load internal notes.",
      );
      setExpandedId(null);
    } finally {
      setNotesLoading(false);
    }
  }

  async function saveNotes(row: AdminArticleRow) {
    setNotesSaving(true);
    setError(null);
    try {
      await admin.adminInternalNotes({
        token: getToken(),
        articleId: row.id,
        note: notesDraft,
      });
      setNotes((prev) => ({ ...prev, [row.id]: notesDraft }));
      setNotice(`Internal note saved for "${row.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save note.");
    } finally {
      setNotesSaving(false);
    }
  }

  function actionsFor(row: AdminArticleRow) {
    const busy = busyId === row.id;
    const stage = stageOf(row);
    if (stage === "draft") {
      return (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void moveStory(
              row,
              { kind: "status", status: "pending" },
              "sent to Sub Editor",
            )
          }
          className={btnGreen}
        >
          Send to Sub Editor →
        </button>
      );
    }
    if (stage === "pending") {
      return (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void moveStory(
                row,
                { kind: "bulk", bulk: "approve" },
                "approved, moved to News Editor",
              )
            }
            className={btnGreen}
          >
            Approve
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void sendBack(row, "Changes requested")}
            className={btnGhost}
          >
            Request changes
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void sendBack(row, "Rejected")}
            className={btnRed}
          >
            Reject
          </button>
        </>
      );
    }
    if (stage === "approved") {
      return (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void moveStory(
                row,
                { kind: "bulk", bulk: "publish" },
                "published",
              )
            }
            className={btnGreen}
          >
            Publish
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void sendBack(row, "Changes requested")}
            className={btnGhost}
          >
            Request changes
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void sendBack(row, "Rejected")}
            className={btnRed}
          >
            Reject
          </button>
        </>
      );
    }
    // published / scheduled
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          void moveStory(row, { kind: "bulk", bulk: "archive" }, "archived")
        }
        className={btnGhost}
      >
        Archive
      </button>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
            Workflow
          </h1>
          <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">
            Editorial board — Reporter → Sub Editor → News Editor → Publish.
            Approve moves a story forward; request changes or reject sends it
            back to the Reporter with an internal note.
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

      {loading ? (
        <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">Loading…</p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-4">
          {STAGES.map((stage) => {
            const rows = byStage[stage.key];
            return (
              <section
                key={stage.key}
                className="overflow-hidden rounded border border-[#d8d5cc] bg-white dark:border-[#38352f] dark:bg-[#1a1a1a]"
              >
                <header
                  className={`flex items-baseline justify-between gap-2 border-b border-[#d8d5cc] px-3 py-2 dark:border-[#38352f] ${stage.headerCls}`}
                >
                  <div>
                    <h2 className="text-sm font-bold text-[#111111] dark:text-[#e8e6e0]">
                      {stage.title}
                    </h2>
                    <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                      {stage.subtitle}
                    </p>
                  </div>
                  <span className="rounded bg-[#095220] px-2 py-0.5 text-xs font-bold text-white">
                    {rows.length}
                  </span>
                </header>
                <div className="space-y-3 p-3">
                  {rows.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[#6b675e] dark:text-[#a09a8e]">
                      No stories at this stage.
                    </p>
                  ) : (
                    rows.map((row) => {
                      const assignment = latestAssignment(row.id);
                      const expanded = expandedId === row.id;
                      return (
                        <article
                          key={row.id}
                          className="rounded border border-[#d8d5cc] p-3 dark:border-[#38352f]"
                        >
                          <p className="text-sm font-semibold text-[#111111] dark:text-[#e8e6e0]">
                            {row.title}
                          </p>
                          <p className="mt-1 text-xs text-[#6b675e] dark:text-[#a09a8e]">
                            #{row.id}
                            {row.section ? ` · ${row.section}` : ""}
                            {row.language ? ` · ${row.language}` : ""}
                            {row.status === "scheduled" && row.publishedAt
                              ? ` · scheduled ${fmtTime(row.publishedAt)}`
                              : ""}
                          </p>
                          <p className="mt-0.5 text-xs text-[#6b675e] dark:text-[#a09a8e]">
                            {row.author ? `By ${row.author} · ` : ""}
                            {row.views != null ? `${row.views} views · ` : ""}
                            Updated {fmtTime(row.createdAt)}
                          </p>
                          <p className="mt-1 text-xs">
                            <span className="font-semibold text-[#6b675e] dark:text-[#a09a8e]">
                              Assigned:{" "}
                            </span>
                            {assignment?.assignee ?? "Unassigned"}
                            {assignment?.createdAt
                              ? ` · ${fmtTime(assignment.createdAt)}`
                              : ""}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {actionsFor(row)}
                          </div>
                          <button
                            type="button"
                            onClick={() => void toggleNotes(row)}
                            className="mt-2 text-xs font-semibold text-[#095220] underline dark:text-[#2f9e5f]"
                          >
                            {expanded
                              ? "Hide internal notes"
                              : "Internal notes"}
                          </button>
                          {expanded && (
                            <div className="mt-2 space-y-2">
                              {notesLoading ? (
                                <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                                  Loading notes…
                                </p>
                              ) : (
                                <>
                                  <textarea
                                    value={notesDraft}
                                    onChange={(e) =>
                                      setNotesDraft(e.target.value)
                                    }
                                    rows={4}
                                    placeholder="Internal note — never shown to readers…"
                                    className="w-full rounded border border-[#d8d5cc] bg-white px-2 py-1.5 text-xs text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]"
                                  />
                                  <button
                                    type="button"
                                    disabled={notesSaving}
                                    onClick={() => void saveNotes(row)}
                                    className={btnGreen}
                                  >
                                    {notesSaving ? "Saving…" : "Save note"}
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
        Showing {articles.length - offBoard.length} of {articles.length}{" "}
        original stories on the board
        {offBoard.length > 0
          ? ` — ${offBoard.length} archived/trashed stor${
              offBoard.length === 1 ? "y is" : "ies are"
            } off the board (see News).`
          : "."}
      </p>
    </div>
  );
}
