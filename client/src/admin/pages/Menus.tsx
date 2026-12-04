// Menus (worker C).
// adminListMenus / adminSaveMenu. Each menu has a location (header /
// footer) and an ordered list of links (label + URL), edited inline.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

export interface MenuItem {
  label: string;
  url: string;
}

export interface MenuRow {
  id: number;
  name: string;
  location: string;
  items: MenuItem[];
}

interface MenusApi {
  adminListMenus: (args: {
    token: string;
  }) => Promise<{ menus: MenuRow[] }>;
  adminSaveMenu: (args: {
    token: string;
    id?: number;
    name: string;
    location: string;
    items: MenuItem[];
  }) => Promise<{ menu?: MenuRow; id?: number }>;
}

const admin = api as unknown as MenusApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

const inputCls =
  "w-full rounded border border-[#d8d5cc] bg-white px-3 py-2 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]";
const labelCls =
  "block text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]";

export default function Menus() {
  const [rows, setRows] = useState<MenuRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [location, setLocation] = useState("header");
  const [items, setItems] = useState<MenuItem[]>([{ label: "", url: "" }]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await admin.adminListMenus({ token: getToken() });
      setRows(res.menus ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load menus.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function startEdit(row: MenuRow) {
    setEditingId(row.id);
    setName(row.name);
    setLocation(row.location);
    setItems(row.items.length > 0 ? row.items : [{ label: "", url: "" }]);
    setNotice(null);
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setLocation("header");
    setItems([{ label: "", url: "" }]);
  }

  function moveItem(index: number, dir: -1 | 1) {
    setItems((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      const a = next[index];
      const b = next[target];
      if (a === undefined || b === undefined) return prev;
      next[index] = b;
      next[target] = a;
      return next;
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const clean = items.filter(
      (it) => it.label.trim() !== "" && it.url.trim() !== "",
    );
    if (!name.trim()) {
      setError("Menu name is required.");
      return;
    }
    if (clean.length === 0) {
      setError("Add at least one link with both a label and a URL.");
      return;
    }
    setError(null);
    try {
      await admin.adminSaveMenu({
        token: getToken(),
        id: editingId ?? undefined,
        name: name.trim(),
        location,
        items: clean.map((it) => ({
          label: it.label.trim(),
          url: it.url.trim(),
        })),
      });
      setNotice(editingId === null ? "Menu created." : "Menu saved.");
      resetForm();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save menu.");
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
        Menus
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
            {editingId === null ? "New Menu" : `Edit #${editingId}`}
          </h2>
          <label className={labelCls}>
            Name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={`${inputCls} mt-1`}
              placeholder="e.g. Main Navigation"
            />
          </label>
          <label className={labelCls}>
            Location
            <select
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className={`${inputCls} mt-1`}
            >
              <option value="header">Header</option>
              <option value="footer">Footer</option>
            </select>
          </label>

          <fieldset className="space-y-2">
            <legend className={labelCls}>Links (in order)</legend>
            {items.map((item, i) => (
              <div
                key={i}
                className="space-y-1 rounded border border-[#d8d5cc] p-2 dark:border-[#38352f]"
              >
                <input
                  value={item.label}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((it, j) =>
                        j === i ? { ...it, label: e.target.value } : it,
                      ),
                    )
                  }
                  placeholder="Label"
                  className={inputCls}
                />
                <input
                  value={item.url}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((it, j) =>
                        j === i ? { ...it, url: e.target.value } : it,
                      ),
                    )
                  }
                  placeholder="/section or https://…"
                  className={inputCls}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => moveItem(i, -1)}
                    disabled={i === 0}
                    className="text-xs font-semibold text-[#095220] underline disabled:opacity-40 dark:text-[#2f9e5f]"
                  >
                    ↑ Up
                  </button>
                  <button
                    type="button"
                    onClick={() => moveItem(i, 1)}
                    disabled={i === items.length - 1}
                    className="text-xs font-semibold text-[#095220] underline disabled:opacity-40 dark:text-[#2f9e5f]"
                  >
                    ↓ Down
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) => prev.filter((_, j) => j !== i))
                    }
                    disabled={items.length <= 1}
                    className="text-xs font-semibold text-[#dd080c] underline disabled:opacity-40"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setItems((prev) => [...prev, { label: "", url: "" }])
              }
              className="rounded border border-[#d8d5cc] px-3 py-1.5 text-sm font-semibold dark:border-[#38352f]"
            >
              + Add link
            </button>
          </fieldset>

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

        <div className="space-y-3 lg:col-span-2">
          {loading ? (
            <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">
              Loading…
            </p>
          ) : rows.length === 0 ? (
            <p className="rounded border border-dashed border-[#d8d5cc] p-6 text-center text-sm text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
              No menus yet — create the first one.
            </p>
          ) : (
            rows.map((row) => (
              <div
                key={row.id}
                className="rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold">
                    {row.name}{" "}
                    <span className="rounded bg-[#f3f1ea] px-2 py-0.5 text-xs font-semibold dark:bg-[#22201c]">
                      {row.location}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => startEdit(row)}
                    className="text-xs font-semibold text-[#095220] underline dark:text-[#2f9e5f]"
                  >
                    Edit
                  </button>
                </div>
                <ul className="mt-2 space-y-1 text-sm">
                  {row.items.map((it, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-[#6b675e] dark:text-[#a09a8e]">
                        {i + 1}.
                      </span>
                      <span className="font-semibold">{it.label}</span>
                      <span className="truncate font-mono text-xs text-[#6b675e] dark:text-[#a09a8e]">
                        {it.url}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
