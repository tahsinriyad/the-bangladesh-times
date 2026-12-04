// Tags (worker C).
// CRUD over adminListTags / adminSaveTag / adminDeleteTag.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

export interface TagRow {
  id: number;
  name: string;
  slug: string;
  count?: number;
}

interface TagsApi {
  adminListTags: (args: {
    token: string;
  }) => Promise<{ tags: TagRow[] }>;
  adminSaveTag: (args: {
    token: string;
    id?: number;
    name: string;
    slug: string;
  }) => Promise<{ tag?: TagRow; id?: number }>;
  adminDeleteTag: (args: {
    token: string;
    id: number;
  }) => Promise<{ ok?: boolean }>;
}

const admin = api as unknown as TagsApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

const inputCls =
  "w-full rounded border border-[#d8d5cc] bg-white px-3 py-2 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]";
const labelCls =
  "block text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]";

export default function Tags() {
  const [rows, setRows] = useState<TagRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await admin.adminListTags({ token: getToken() });
      setRows(res.tags ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tags.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function startEdit(row: TagRow) {
    setEditingId(row.id);
    setName(row.name);
    setSlug(row.slug);
    setNotice(null);
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setSlug("");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !slug.trim()) {
      setError("Name and slug are required.");
      return;
    }
    setError(null);
    try {
      await admin.adminSaveTag({
        token: getToken(),
        id: editingId ?? undefined,
        name: name.trim(),
        slug: slug.trim().toLowerCase(),
      });
      setNotice(editingId === null ? "Tag created." : "Tag saved.");
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save tag.");
    }
  }

  async function remove(row: TagRow) {
    if (!window.confirm(`Delete tag "${row.name}"?`)) return;
    setError(null);
    try {
      await admin.adminDeleteTag({ token: getToken(), id: row.id });
      setNotice(`Deleted "${row.name}".`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete tag.");
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
        Tags
      </h1>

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

      <div className="grid gap-4 lg:grid-cols-3">
        <form
          onSubmit={(e) => void save(e)}
          className="space-y-3 rounded border border-[#d8d5cc] bg-white p-4 lg:col-span-1 dark:border-[#38352f] dark:bg-[#1a1a1a]"
        >
          <h2 className="text-sm font-bold">
            {editingId === null ? "New Tag" : `Edit #${editingId}`}
          </h2>
          <label className={labelCls}>
            Name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${inputCls} mt-1`}
              placeholder="e.g. Election 2026"
            />
          </label>
          <label className={labelCls}>
            Slug
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className={`${inputCls} mt-1 font-mono`}
              placeholder="e.g. election-2026"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="submit"
              className="rounded bg-[#095220] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a6b2a]"
            >
              {editingId === null ? "Create" : "Save"}
            </button>
            {editingId !== null && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded border border-[#d8d5cc] px-4 py-2 text-sm font-semibold dark:border-[#38352f]"
              >
                Cancel
              </button>
            )}
          </div>
        </form>

        <div className="lg:col-span-2">
          {loading ? (
            <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">
              Loading…
            </p>
          ) : rows.length === 0 ? (
            <p className="rounded border border-dashed border-[#d8d5cc] p-6 text-center text-sm text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
              No tags yet — create the first one.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {rows.map((row) => (
                <span
                  key={row.id}
                  className="flex items-center gap-2 rounded-full border border-[#d8d5cc] bg-white px-3 py-1.5 text-sm dark:border-[#38352f] dark:bg-[#1a1a1a]"
                >
                  <span className="font-semibold">{row.name}</span>
                  <span className="font-mono text-xs text-[#6b675e] dark:text-[#a09a8e]">
                    {row.slug}
                  </span>
                  {row.count !== undefined && (
                    <span className="rounded bg-[#f3f1ea] px-1.5 text-xs dark:bg-[#22201c]">
                      {row.count}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => startEdit(row)}
                    className="text-xs font-semibold text-[#095220] underline dark:text-[#2f9e5f]"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(row)}
                    aria-label={`Delete tag ${row.name}`}
                    className="text-xs font-semibold text-[#dd080c] underline"
                  >
                    Delete
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
