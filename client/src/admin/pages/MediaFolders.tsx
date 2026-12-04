// Media folders page (worker C, Sector C).
// Media organised by folder, with counts per folder. Folders are a
// `folder` field on each media item, written via adminSaveMedia — there
// is no separate folder table on the server. So:
// - Create folder: a new folder exists locally (shown with count 0)
//   until an image is moved into it; moving the first image in saves
//   the folder on the server.
// - Rename folder: every image in the folder is re-saved with the new
//   folder name (an empty local folder is just renamed locally).
// - Move: each image has a "Move to" picker that re-saves it with the
//   chosen folder (or no folder = Uncategorized).
//
// NOTE (2026-12-05): worker A's backend (server/src/admin-actions.ts)
// has not landed yet, and the in-flight `media_items` schema has no
// `folder` column, so folder writes are spec-derived from ADMIN-PLAN.md
// and will only persist once the server accepts and stores `folder`.
// Until then the counts and moves below reflect what the server
// returns; a reload may drop folders the server did not store.

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import {
  UNCATEGORIZED,
  folderOf,
  type MediaPickerItem,
} from "../components/MediaPicker";

interface MediaApi {
  adminListMedia: (args: {
    token: string;
  }) => Promise<{ media: MediaPickerItem[] }>;
  adminSaveMedia: (args: {
    token: string;
    id: number;
    folder?: string | null;
  }) => Promise<{ media?: MediaPickerItem; id?: number }>;
}

const admin = api as unknown as MediaApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

const inputCls =
  "rounded border border-[#d8d5cc] bg-white px-3 py-2 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]";

interface FolderRow {
  name: string;
  count: number;
  /** True when the folder only exists locally (no image filed in it yet). */
  localOnly: boolean;
}

export default function MediaFolders() {
  const [items, setItems] = useState<MediaPickerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeFolder, setActiveFolder] = useState<string>("all");
  // Folders created here before any image is filed into them. They are
  // local-only until a move saves them on the server (see header note).
  const [customFolders, setCustomFolders] = useState<string[]>([]);
  const [newFolderName, setNewFolderName] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [movingId, setMovingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await admin.adminListMedia({ token: getToken() });
      setItems(res.media ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load media.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const folders = useMemo<FolderRow[]>(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      const folder = folderOf(item);
      counts.set(folder, (counts.get(folder) ?? 0) + 1);
    }
    for (const name of customFolders) {
      if (!counts.has(name)) counts.set(name, 0);
    }
    const rows: FolderRow[] = [...counts.entries()].map(([name, count]) => ({
      name,
      count,
      localOnly: count === 0 && customFolders.includes(name),
    }));
    // Alphabetical, "Uncategorized" last.
    rows.sort((a, b) => {
      if (a.name === UNCATEGORIZED) return 1;
      if (b.name === UNCATEGORIZED) return -1;
      return a.name.localeCompare(b.name);
    });
    return rows;
  }, [items, customFolders]);

  const folderNames = useMemo(() => folders.map((f) => f.name), [folders]);

  const visible = useMemo(() => {
    if (activeFolder === "all") return items;
    return items.filter((item) => folderOf(item) === activeFolder);
  }, [items, activeFolder]);

  function createFolder(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const name = newFolderName.trim();
    if (!name) {
      setError("Type a folder name first.");
      return;
    }
    if (name.length > 60) {
      setError("Folder names are limited to 60 characters.");
      return;
    }
    if (
      folderNames.some((f) => f.toLowerCase() === name.toLowerCase()) ||
      name.toLowerCase() === "all"
    ) {
      setError(`A folder named “${name}” already exists.`);
      return;
    }
    setCustomFolders((prev) => [...prev, name]);
    setNewFolderName("");
    setActiveFolder(name);
    setNotice(
      `Folder “${name}” created — move an image into it to save it on the server.`,
    );
  }

  function startRename(folder: FolderRow) {
    if (folder.name === UNCATEGORIZED) return;
    setRenaming(folder.name);
    setRenameValue(folder.name);
    setError(null);
    setNotice(null);
  }

  async function saveRename() {
    if (!renaming) return;
    const oldName = renaming;
    const newName = renameValue.trim();
    if (!newName) {
      setError("A folder name cannot be empty.");
      return;
    }
    if (newName.length > 60) {
      setError("Folder names are limited to 60 characters.");
      return;
    }
    if (
      newName.toLowerCase() !== oldName.toLowerCase() &&
      folderNames.some((f) => f.toLowerCase() === newName.toLowerCase())
    ) {
      setError(`A folder named “${newName}” already exists.`);
      return;
    }
    const inFolder = items.filter((item) => folderOf(item) === oldName);
    setBusy(true);
    setError(null);
    try {
      if (inFolder.length === 0) {
        // Empty local-only folder: rename locally, nothing to save.
        setCustomFolders((prev) =>
          prev.map((f) => (f === oldName ? newName : f)),
        );
      } else {
        let failed = 0;
        for (const item of inFolder) {
          try {
            await admin.adminSaveMedia({
              token: getToken(),
              id: item.id,
              folder: newName,
            });
          } catch {
            failed += 1;
          }
        }
        if (failed > 0) {
          setError(
            `Renamed “${oldName}” to “${newName}” for ${inFolder.length - failed} of ${inFolder.length} images — ${failed} could not be saved (the server may not store the folder field yet).`,
          );
        } else {
          setNotice(
            `Folder renamed to “${newName}” (${inFolder.length} image${inFolder.length === 1 ? "" : "s"} moved).`,
          );
        }
        setCustomFolders((prev) => prev.filter((f) => f !== oldName));
      }
      if (activeFolder === oldName) setActiveFolder(newName);
      setRenaming(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  function removeLocalFolder(name: string) {
    setCustomFolders((prev) => prev.filter((f) => f !== name));
    if (activeFolder === name) setActiveFolder("all");
    setNotice(`Empty folder “${name}” removed.`);
  }

  async function moveItem(item: MediaPickerItem, target: string) {
    const folder = target === "" ? null : target;
    const label = folder ?? UNCATEGORIZED;
    setMovingId(item.id);
    setError(null);
    setNotice(null);
    try {
      await admin.adminSaveMedia({
        token: getToken(),
        id: item.id,
        folder,
      });
      setCustomFolders((prev) => prev.filter((f) => f !== target));
      setNotice(`Moved image #${item.id} to “${label}”.`);
      await load();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Could not move image to “${label}”.`,
      );
    } finally {
      setMovingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
          Media Folders
        </h1>
        <p className="mt-1 text-sm text-[#6b675e] dark:text-[#a09a8e]">
          {items.length} image{items.length === 1 ? "" : "s"} in{" "}
          {folders.length} folder{folders.length === 1 ? "" : "s"}. Folders
          are stored as a field on each image — a folder only exists on the
          server once an image is filed into it.
        </p>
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

      <form
        onSubmit={createFolder}
        className="flex flex-wrap items-center gap-2 rounded border border-[#d8d5cc] bg-white p-3 dark:border-[#38352f] dark:bg-[#1a1a1a]"
      >
        <input
          value={newFolderName}
          onChange={(e) => setNewFolderName(e.target.value)}
          placeholder="New folder name…"
          aria-label="New folder name"
          maxLength={60}
          className={`${inputCls} min-w-0 flex-1`}
        />
        <button
          type="submit"
          className="rounded bg-[#095220] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a6b2a]"
        >
          Create Folder
        </button>
      </form>

      <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
        {/* Folder list with counts */}
        <nav
          aria-label="Folders"
          className="space-y-1 self-start rounded border border-[#d8d5cc] bg-white p-2 dark:border-[#38352f] dark:bg-[#1a1a1a]"
        >
          <button
            type="button"
            onClick={() => setActiveFolder("all")}
            className={`flex w-full items-center justify-between rounded px-3 py-2 text-left text-sm font-semibold ${
              activeFolder === "all"
                ? "bg-[#095220] text-white"
                : "text-[#111111] hover:bg-[#f3f1ea] dark:text-[#e8e6e0] dark:hover:bg-[#22201c]"
            }`}
          >
            <span>All media</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${
                activeFolder === "all"
                  ? "bg-white/25 text-white"
                  : "bg-[#f3f1ea] text-[#6b675e] dark:bg-[#22201c] dark:text-[#a09a8e]"
              }`}
            >
              {items.length}
            </span>
          </button>
          {folders.map((folder) => (
            <div
              key={folder.name}
              className={`rounded ${
                activeFolder === folder.name
                  ? "bg-[#095220]"
                  : "hover:bg-[#f3f1ea] dark:hover:bg-[#22201c]"
              }`}
            >
              {renaming === folder.name ? (
                <span className="flex items-center gap-1 px-2 py-1.5">
                  <input
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    maxLength={60}
                    aria-label="Folder name"
                    autoFocus
                    className="min-w-0 flex-1 rounded border border-[#d8d5cc] bg-white px-2 py-1 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void saveRename()}
                    className="rounded bg-white px-2 py-1 text-xs font-bold text-[#095220] disabled:opacity-50"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenaming(null)}
                    className="rounded px-2 py-1 text-xs font-semibold text-white/90 underline"
                  >
                    Cancel
                  </button>
                </span>
              ) : (
                <span className="flex items-center justify-between gap-1 px-1 py-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveFolder(folder.name)}
                    className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm font-semibold ${
                      activeFolder === folder.name
                        ? "text-white"
                        : "text-[#111111] dark:text-[#e8e6e0]"
                    }`}
                  >
                    <span className="truncate">
                      {folder.name}
                      {folder.localOnly ? " (not saved yet)" : ""}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs tabular-nums ${
                        activeFolder === folder.name
                          ? "bg-white/25 text-white"
                          : "bg-[#f3f1ea] text-[#6b675e] dark:bg-[#22201c] dark:text-[#a09a8e]"
                      }`}
                    >
                      {folder.count}
                    </span>
                  </button>
                  {folder.name !== UNCATEGORIZED && (
                    <button
                      type="button"
                      onClick={() => startRename(folder)}
                      aria-label={`Rename ${folder.name}`}
                      className={`shrink-0 rounded px-1.5 py-1 text-xs font-semibold underline ${
                        activeFolder === folder.name
                          ? "text-white"
                          : "text-[#095220] dark:text-[#2f9e5f]"
                      }`}
                    >
                      Rename
                    </button>
                  )}
                  {folder.localOnly && (
                    <button
                      type="button"
                      onClick={() => removeLocalFolder(folder.name)}
                      aria-label={`Remove empty folder ${folder.name}`}
                      className={`shrink-0 rounded px-1.5 py-1 text-xs font-semibold underline ${
                        activeFolder === folder.name
                          ? "text-white"
                          : "text-[#dd080c]"
                      }`}
                    >
                      Remove
                    </button>
                  )}
                </span>
              )}
            </div>
          ))}
          {folders.length === 0 && !loading && (
            <p className="px-3 py-2 text-sm text-[#6b675e] dark:text-[#a09a8e]">
              No folders yet — create one above.
            </p>
          )}
        </nav>

        {/* Images in the active folder */}
        <div>
          <h2 className="mb-2 text-sm font-bold text-[#111111] dark:text-[#e8e6e0]">
            {activeFolder === "all"
              ? "All media"
              : `“${activeFolder}” — ${visible.length} image${visible.length === 1 ? "" : "s"}`}
          </h2>
          {loading ? (
            <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">
              Loading…
            </p>
          ) : visible.length === 0 ? (
            <p className="rounded border border-dashed border-[#d8d5cc] p-6 text-center text-sm text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
              {items.length === 0
                ? "Library is empty — add images from the Media Library first."
                : "This folder is empty — move an image into it from another folder."}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {visible.map((item) => (
                <figure
                  key={item.id}
                  className="overflow-hidden rounded border border-[#d8d5cc] bg-white dark:border-[#38352f] dark:bg-[#1a1a1a]"
                >
                  <img
                    src={item.url}
                    alt={item.alt ?? ""}
                    className="h-32 w-full object-cover"
                    loading="lazy"
                  />
                  <figcaption className="space-y-2 p-2 text-xs">
                    <span className="block truncate font-semibold text-[#111111] dark:text-[#e8e6e0]">
                      {item.title ??
                        item.filename ??
                        item.url.split("/").pop() ??
                        `Image #${item.id}`}
                    </span>
                    <label className="block">
                      <span className="mb-1 block font-semibold text-[#6b675e] dark:text-[#a09a8e]">
                        Move to folder
                      </span>
                      <select
                        value={
                          folderOf(item) === UNCATEGORIZED ? "" : folderOf(item)
                        }
                        disabled={movingId === item.id}
                        onChange={(e) =>
                          void moveItem(item, e.target.value)
                        }
                        aria-label={`Move image #${item.id} to folder`}
                        className={`${inputCls} w-full py-1.5`}
                      >
                        <option value="">{UNCATEGORIZED}</option>
                        {folderNames
                          .filter((name) => name !== UNCATEGORIZED)
                          .map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                      </select>
                    </label>
                    {movingId === item.id && (
                      <span className="block text-[#6b675e] dark:text-[#a09a8e]">
                        Moving…
                      </span>
                    )}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
