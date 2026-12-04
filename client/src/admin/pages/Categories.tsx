// Categories (worker C).
// CRUD over adminListCategories / adminSaveCategory / adminDeleteCategory.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

export interface CategoryRow {
  id: number;
  name: string;
  nameBn?: string | null;
  slug: string;
  description?: string | null;
  sortOrder?: number | null;
  count?: number;
}

interface CategoriesApi {
  adminListCategories: (args: {
    token: string;
  }) => Promise<{ categories: CategoryRow[] }>;
  adminSaveCategory: (args: {
    token: string;
    id?: number;
    name: string;
    nameBn?: string;
    slug: string;
    description?: string;
    sortOrder?: number;
  }) => Promise<{ category?: CategoryRow; id?: number }>;
  adminDeleteCategory: (args: {
    token: string;
    id: number;
  }) => Promise<{ ok?: boolean }>;
}

const admin = api as unknown as CategoriesApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

const inputCls =
  "w-full rounded border border-[#d8d5cc] bg-white px-3 py-2 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]";
const labelCls =
  "block text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]";

export default function Categories() {
  const [rows, setRows] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [nameBn, setNameBn] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [sortOrder, setSortOrder] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await admin.adminListCategories({ token: getToken() });
      setRows(res.categories ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load categories.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function startEdit(row: CategoryRow) {
    setEditingId(row.id);
    setName(row.name);
    setNameBn(row.nameBn ?? "");
    setSlug(row.slug);
    setDescription(row.description ?? "");
    setSortOrder(row.sortOrder === null || row.sortOrder === undefined ? "" : String(row.sortOrder));
    setNotice(null);
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setNameBn("");
    setSlug("");
    setDescription("");
    setSortOrder("");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !slug.trim()) {
      setError("Name and slug are required.");
      return;
    }
    setError(null);
    try {
      await admin.adminSaveCategory({
        token: getToken(),
        id: editingId ?? undefined,
        name: name.trim(),
        nameBn: nameBn.trim() || undefined,
        slug: slug.trim().toLowerCase(),
        description: description.trim() || undefined,
        sortOrder: sortOrder === "" ? undefined : Number(sortOrder),
      });
      setNotice(editingId === null ? "Category created." : "Category saved.");
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save category.");
    }
  }

  async function remove(row: CategoryRow) {
    if (
      !window.confirm(
        `Delete category "${row.name}"? Stories in it will lose their category.`,
      )
    )
      return;
    setError(null);
    try {
      await admin.adminDeleteCategory({ token: getToken(), id: row.id });
      setNotice(`Deleted "${row.name}".`);
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not delete category.",
      );
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
        Categories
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
            {editingId === null ? "New Category" : `Edit #${editingId}`}
          </h2>
          <label className={labelCls}>
            Name (English)
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${inputCls} mt-1`}
              placeholder="e.g. Politics"
            />
          </label>
          <label className={labelCls}>
            Name (Bangla)
            <input
              value={nameBn}
              onChange={(e) => setNameBn(e.target.value)}
              className={`${inputCls} mt-1`}
              placeholder="e.g. রাজনীতি"
            />
          </label>
          <label className={labelCls}>
            Slug
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className={`${inputCls} mt-1 font-mono`}
              placeholder="e.g. politics"
            />
          </label>
          <label className={labelCls}>
            Description
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className={`${inputCls} mt-1`}
            />
          </label>
          <label className={labelCls}>
            Sort order
            <input
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
              inputMode="numeric"
              className={`${inputCls} mt-1`}
              placeholder="0"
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
              No categories yet — create the first one.
            </p>
          ) : (
            <div className="overflow-x-auto rounded border border-[#d8d5cc] bg-white dark:border-[#38352f] dark:bg-[#1a1a1a]">
              <table className="w-full min-w-120 text-left text-sm">
                <thead className="border-b border-[#d8d5cc] bg-[#f3f1ea] dark:border-[#38352f] dark:bg-[#22201c]">
                  <tr>
                    <th className="px-3 py-2">Name</th>
                    <th className="px-3 py-2">Slug</th>
                    <th className="px-3 py-2">Order</th>
                    <th className="px-3 py-2">Stories</th>
                    <th className="px-3 py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-[#d8d5cc] last:border-0 dark:border-[#38352f]"
                    >
                      <td className="px-3 py-2">
                        <span className="font-semibold">{row.name}</span>
                        {row.nameBn ? (
                          <span className="block text-xs text-[#6b675e] dark:text-[#a09a8e]">
                            {row.nameBn}
                          </span>
                        ) : null}
                        {row.description ? (
                          <span className="block max-w-70 truncate text-xs text-[#6b675e] dark:text-[#a09a8e]">
                            {row.description}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">
                        {row.slug}
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {row.sortOrder ?? 0}
                      </td>
                      <td className="px-3 py-2 text-xs">{row.count ?? "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => startEdit(row)}
                          className="mr-3 text-xs font-semibold text-[#095220] underline dark:text-[#2f9e5f]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void remove(row)}
                          className="text-xs font-semibold text-[#dd080c] underline"
                        >
                          Delete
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
