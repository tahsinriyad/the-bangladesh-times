// Static pages — About / Contact / Privacy / Terms etc. (worker C).
// adminListPages / adminSavePage. The spec defines no delete action for
// pages, so none is offered; a page is unpublished instead.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

export interface SitePageRow {
  id: number;
  title: string;
  slug: string;
  body?: string | null;
  published?: boolean;
  updatedAt?: string | null;
}

interface PagesApi {
  adminListPages: (args: {
    token: string;
  }) => Promise<{ pages: SitePageRow[] }>;
  adminSavePage: (args: {
    token: string;
    id?: number;
    title: string;
    slug: string;
    body?: string;
    published?: boolean;
  }) => Promise<{ page?: SitePageRow; id?: number }>;
}

const admin = api as unknown as PagesApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

const inputCls =
  "w-full rounded border border-[#d8d5cc] bg-white px-3 py-2 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]";
const labelCls =
  "block text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]";

export default function Pages() {
  const [rows, setRows] = useState<SitePageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [body, setBody] = useState("");
  const [published, setPublished] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await admin.adminListPages({ token: getToken() });
      setRows(res.pages ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load pages.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function startEdit(row: SitePageRow) {
    setEditingId(row.id);
    setTitle(row.title);
    setSlug(row.slug);
    setBody(row.body ?? "");
    setPublished(row.published ?? true);
    setNotice(null);
  }

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setSlug("");
    setBody("");
    setPublished(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !slug.trim()) {
      setError("Title and slug are required.");
      return;
    }
    setError(null);
    try {
      await admin.adminSavePage({
        token: getToken(),
        id: editingId ?? undefined,
        title: title.trim(),
        slug: slug.trim().toLowerCase(),
        body,
        published,
      });
      setNotice(editingId === null ? "Page created." : "Page saved.");
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save page.");
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
        Pages
      </h1>
      <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">
        Static pages such as About, Contact, Privacy Policy and Terms. Pages
        have no delete action — unpublish a page to take it down.
      </p>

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
            {editingId === null ? "New Page" : `Edit #${editingId}`}
          </h2>
          <label className={labelCls}>
            Title
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={`${inputCls} mt-1`}
              placeholder="e.g. About Us"
            />
          </label>
          <label className={labelCls}>
            Slug
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className={`${inputCls} mt-1 font-mono`}
              placeholder="e.g. about"
            />
          </label>
          <label className={labelCls}>
            Body
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={14}
              className={`${inputCls} mt-1`}
              placeholder="Page content…"
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={published}
              onChange={(e) => setPublished(e.target.checked)}
            />
            Published (visible on the public site)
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
              No pages yet — create the first one.
            </p>
          ) : (
            <div className="overflow-x-auto rounded border border-[#d8d5cc] bg-white dark:border-[#38352f] dark:bg-[#1a1a1a]">
              <table className="w-full min-w-120 text-left text-sm">
                <thead className="border-b border-[#d8d5cc] bg-[#f3f1ea] dark:border-[#38352f] dark:bg-[#22201c]">
                  <tr>
                    <th className="px-3 py-2">Title</th>
                    <th className="px-3 py-2">Slug</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Updated</th>
                    <th className="px-3 py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-[#d8d5cc] last:border-0 dark:border-[#38352f]"
                    >
                      <td className="px-3 py-2 font-semibold">{row.title}</td>
                      <td className="px-3 py-2 font-mono text-xs">
                        /{row.slug}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded px-2 py-0.5 text-xs font-semibold ${
                            row.published
                              ? "bg-[#095220] text-white"
                              : "bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-200"
                          }`}
                        >
                          {row.published ? "Published" : "Draft"}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {row.updatedAt
                          ? new Date(row.updatedAt).toLocaleString()
                          : "—"}
                      </td>
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => startEdit(row)}
                          className="text-xs font-semibold text-[#095220] underline dark:text-[#2f9e5f]"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
