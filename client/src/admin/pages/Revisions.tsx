// Revision history — original stories (worker C).
// Read-only view of adminListRevisions: every saved version of a story
// with its snapshot title/body, status, author and time. There is no
// restore action in the spec, so none is offered here.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import type { ArticleRevisionRow } from "./NewsEditor";

interface RevisionsApi {
  adminListRevisions: (args: {
    token: string;
    articleId: number;
  }) => Promise<{ revisions: ArticleRevisionRow[] }>;
}

const admin = api as unknown as RevisionsApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

export interface RevisionsProps {
  articleId?: number | null;
}

export default function Revisions({ articleId = null }: RevisionsProps) {
  const [inputId, setInputId] = useState(
    articleId === null ? "" : String(articleId),
  );
  const [activeId, setActiveId] = useState<number | null>(articleId);
  const [revisions, setRevisions] = useState<ArticleRevisionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);

  const load = useCallback(async (id: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await admin.adminListRevisions({
        token: getToken(),
        articleId: id,
      });
      setRevisions(res.revisions ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load revisions.",
      );
      setRevisions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeId !== null) void load(activeId);
  }, [activeId, load]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const id = Number(inputId);
    if (!Number.isFinite(id) || id <= 0) {
      setError("Enter a valid original story id.");
      return;
    }
    setActiveId(id);
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
        Revision History
      </h1>
      <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">
        Every saved version of an original story. Revisions are a read-only
        record — restoring an old version is not part of the admin spec.
      </p>

      <form
        onSubmit={submit}
        className="flex flex-wrap items-end gap-2 rounded border border-[#d8d5cc] bg-white p-3 dark:border-[#38352f] dark:bg-[#1a1a1a]"
      >
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]">
          Original story id
          <input
            value={inputId}
            onChange={(e) => setInputId(e.target.value)}
            inputMode="numeric"
            placeholder="e.g. 12"
            className="rounded border border-[#d8d5cc] bg-white px-2 py-1.5 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]"
          />
        </label>
        <button
          type="submit"
          className="rounded bg-[#095220] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#0a6b2a]"
        >
          Load revisions
        </button>
      </form>

      {error && (
        <p className="rounded border border-[#dd080c] bg-[#fdecec] px-3 py-2 text-sm text-[#dd080c] dark:bg-[#2e1416]">
          {error}
        </p>
      )}

      {activeId === null ? (
        <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">
          Enter a story id above, or open revisions from the news editor.
        </p>
      ) : loading ? (
        <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">Loading…</p>
      ) : revisions.length === 0 ? (
        <p className="rounded border border-dashed border-[#d8d5cc] p-6 text-center text-sm text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
          No revisions recorded for story #{activeId}.
        </p>
      ) : (
        <ol className="space-y-3">
          {revisions.map((r, i) => (
            <li
              key={r.id}
              className="rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold">
                  {i === 0 ? "Latest — " : ""}Revision #{r.id}
                  {r.status ? ` · ${r.status}` : ""}
                </span>
                <span className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
                  {r.createdBy ? `by ${r.createdBy} · ` : ""}
                  {r.createdAt
                    ? new Date(r.createdAt).toLocaleString()
                    : "time unknown"}
                </span>
              </div>
              {r.note && (
                <p className="mt-1 text-xs italic text-[#6b675e] dark:text-[#a09a8e]">
                  {r.note}
                </p>
              )}
              {r.title && (
                <p className="mt-2 text-sm font-semibold">{r.title}</p>
              )}
              <button
                type="button"
                onClick={() => setOpenId(openId === r.id ? null : r.id)}
                className="mt-2 text-xs font-semibold text-[#095220] underline dark:text-[#2f9e5f]"
              >
                {openId === r.id ? "Hide snapshot body" : "Show snapshot body"}
              </button>
              {openId === r.id && (
                <pre className="mt-2 max-h-80 overflow-auto rounded bg-[#f3f1ea] p-3 text-xs whitespace-pre-wrap dark:bg-[#22201c]">
                  {r.body ?? "(no body snapshot stored)"}
                </pre>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
