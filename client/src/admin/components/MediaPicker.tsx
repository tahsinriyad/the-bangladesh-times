// Media picker modal for the news editor (worker C, Sector C).
// Grid of media items from adminListMedia, with search + folder filter.
// Clicking an image calls onSelect with its URL (the editor inserts it)
// and closes the picker. Upload goes through adminUploadMedia (base64,
// ≤ 5 MB). When the server answers that R2 is not configured, its error
// is shown verbatim — it names the missing env vars — instead of failing
// silently; nothing is ever stored in the repo or on ephemeral disk.
//
// Folders are a `folder` field on each media item, written via
// adminSaveMedia. NOTE (2026-12-05): worker A's backend
// (server/src/admin-actions.ts) has not landed yet, and the in-flight
// `media_items` schema has no `folder` column, so the folder filter /
// file-into-folder behaviour below is spec-derived from ADMIN-PLAN.md
// and will only persist once the server accepts and stores `folder`.
// Until then items without a stored folder show under "Uncategorized".

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";

export interface MediaPickerItem {
  id: number;
  url: string;
  alt?: string | null;
  title?: string | null;
  filename?: string | null;
  /** Folder name; null/empty means Uncategorized. */
  folder?: string | null;
  width?: number | null;
  height?: number | null;
  sizeBytes?: number | null;
  createdAt?: string | null;
}

interface MediaApi {
  adminListMedia: (args: {
    token: string;
  }) => Promise<{ media: MediaPickerItem[] }>;
  adminSaveMedia: (args: {
    token: string;
    id?: number;
    url?: string;
    alt?: string;
    title?: string;
    folder?: string | null;
  }) => Promise<{ media?: MediaPickerItem; id?: number }>;
  adminUploadMedia: (args: {
    token: string;
    filename: string;
    dataBase64: string;
    mimeType: string;
  }) => Promise<{ media?: MediaPickerItem; url?: string }>;
}

const admin = api as unknown as MediaApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** The four R2 env vars ADMIN-PLAN.md says the server checks. */
const R2_ENV_VARS = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
];

export const UNCATEGORIZED = "Uncategorized";

export function folderOf(item: MediaPickerItem): string {
  const folder = (item.folder ?? "").trim();
  return folder === "" ? UNCATEGORIZED : folder;
}

export interface MediaPickerProps {
  /** Whether the modal is shown. */
  open: boolean;
  onClose: () => void;
  /** Called with the chosen image URL (and the item) — the editor inserts it. */
  onSelect: (url: string, item: MediaPickerItem) => void;
  /** Folder to pre-select in the filter when the picker opens. */
  initialFolder?: string;
}

const inputCls =
  "rounded border border-[#d8d5cc] bg-white px-3 py-2 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]";

export default function MediaPicker({
  open,
  onClose,
  onSelect,
  initialFolder,
}: MediaPickerProps) {
  const [items, setItems] = useState<MediaPickerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [r2Error, setR2Error] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [folderFilter, setFolderFilter] = useState<string>("all");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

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

  // (Re)load and reset the filter each time the picker opens.
  useEffect(() => {
    if (!open) return;
    setSearch("");
    setNotice(null);
    setR2Error(null);
    setFolderFilter(initialFolder ? initialFolder.trim() || "all" : "all");
    void load();
  }, [open, initialFolder, load]);

  // Escape closes the picker.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const folders = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      const folder = folderOf(item);
      counts.set(folder, (counts.get(folder) ?? 0) + 1);
    }
    // Alphabetical, "Uncategorized" last.
    return [...counts.entries()].sort(([a], [b]) => {
      if (a === UNCATEGORIZED) return 1;
      if (b === UNCATEGORIZED) return -1;
      return a.localeCompare(b);
    });
  }, [items]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (folderFilter !== "all" && folderOf(item) !== folderFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        item.title ?? "",
        item.alt ?? "",
        item.filename ?? "",
        item.url,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, folderFilter, search]);

  function isR2Error(message: string): boolean {
    return /r2/i.test(message);
  }

  async function onFilePicked(file: File | undefined) {
    if (!file) return;
    setError(null);
    setR2Error(null);
    setNotice(null);
    if (!file.type.startsWith("image/")) {
      setError("Only image files can be uploaded.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(
        `File is ${(file.size / 1024 / 1024).toFixed(1)} MB — uploads are limited to 5 MB.`,
      );
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Could not read file."));
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.split(",")[1] ?? "";
      const res = await admin.adminUploadMedia({
        token: getToken(),
        filename: file.name,
        dataBase64: base64,
        mimeType: file.type || "application/octet-stream",
      });
      // File the new image into the folder currently being browsed, so
      // an upload from inside a folder lands in that folder.
      const uploadedId = res.media?.id;
      if (folderFilter !== "all" && uploadedId !== undefined) {
        try {
          await admin.adminSaveMedia({
            token: getToken(),
            id: uploadedId,
            folder: folderFilter,
          });
          setNotice(`Uploaded "${file.name}" into “${folderFilter}”.`);
        } catch {
          setNotice(
            `Uploaded "${file.name}", but it could not be filed into “${folderFilter}” — the server may not store the folder field yet.`,
          );
        }
      } else {
        setNotice(`Uploaded "${file.name}".`);
      }
      await load();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Upload failed.";
      // The server names the missing R2 env vars when R2 is not
      // configured — surface that exactly, do not paraphrase it away.
      if (isR2Error(message)) setR2Error(message);
      else setError(message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function choose(item: MediaPickerItem) {
    onSelect(item.url, item);
    onClose();
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Choose an image"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-xl bg-white shadow-xl sm:rounded-xl dark:bg-[#1a1a1a]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#d8d5cc] px-4 py-3 dark:border-[#38352f]">
          <h2 className="text-base font-bold text-[#111111] dark:text-[#e8e6e0]">
            Choose an image
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close picker"
            className="rounded px-2 py-1 text-lg leading-none text-[#6b675e] hover:bg-[#f3f1ea] dark:text-[#a09a8e] dark:hover:bg-[#22201c]"
          >
            ×
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-[#d8d5cc] px-4 py-3 dark:border-[#38352f]">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search images…"
            aria-label="Search images"
            className={`${inputCls} min-w-0 flex-1`}
          />
          <select
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            aria-label="Filter by folder"
            className={inputCls}
          >
            <option value="all">All folders ({items.length})</option>
            {folders.map(([name, count]) => (
              <option key={name} value={name}>
                {name} ({count})
              </option>
            ))}
          </select>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            disabled={uploading}
            onChange={(e) => void onFilePicked(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="rounded bg-[#095220] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a6b2a] disabled:opacity-50"
          >
            {uploading ? "Uploading…" : "Upload image"}
          </button>
        </div>

        <div className="overflow-y-auto px-4 py-3">
          {error && (
            <p className="mb-3 rounded border border-[#dd080c] bg-[#fdecec] px-3 py-2 text-sm text-[#dd080c] dark:bg-[#2e1416]">
              {error}
            </p>
          )}
          {r2Error && (
            <div className="mb-3 rounded border border-amber-600 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
              <p className="font-bold">R2 not configured — upload unavailable</p>
              <p className="mt-1 font-mono text-xs break-words">{r2Error}</p>
              <p className="mt-1 text-xs">
                The server checks these environment variables:{" "}
                <span className="font-mono">{R2_ENV_VARS.join(", ")}</span>.
                Add the missing ones on the server to enable uploads. Images
                already in the library can still be picked below.
              </p>
            </div>
          )}
          {notice && (
            <p className="mb-3 rounded border border-[#095220] bg-emerald-50 px-3 py-2 text-sm text-[#095220] dark:bg-emerald-950 dark:text-emerald-200">
              {notice}
            </p>
          )}

          {loading ? (
            <p className="py-8 text-center text-sm text-[#6b675e] dark:text-[#a09a8e]">
              Loading…
            </p>
          ) : visible.length === 0 ? (
            <p className="rounded border border-dashed border-[#d8d5cc] p-6 text-center text-sm text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
              {items.length === 0
                ? "Library is empty — upload an image to add the first one."
                : "No images match this search / folder."}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {visible.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => choose(item)}
                  className="overflow-hidden rounded border border-[#d8d5cc] bg-white text-left hover:border-[#095220] hover:ring-2 hover:ring-[#09522033] focus:outline-none focus:ring-2 focus:ring-[#095220] dark:border-[#38352f] dark:bg-[#22201c]"
                >
                  <img
                    src={item.url}
                    alt={item.alt ?? ""}
                    className="h-28 w-full object-cover"
                    loading="lazy"
                  />
                  <span className="block space-y-0.5 p-2 text-xs">
                    <span className="block truncate font-semibold text-[#111111] dark:text-[#e8e6e0]">
                      {item.title ??
                        item.filename ??
                        item.url.split("/").pop() ??
                        `Image #${item.id}`}
                    </span>
                    <span className="block truncate text-[#6b675e] dark:text-[#a09a8e]">
                      {folderOf(item)}
                      {item.sizeBytes
                        ? ` · ${(item.sizeBytes / 1024).toFixed(0)} KB`
                        : ""}
                    </span>
                    <span className="block pt-0.5 font-semibold text-[#095220] dark:text-[#2f9e5f]">
                      Click to insert
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-[#d8d5cc] px-4 py-2 text-xs text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
          {visible.length} of {items.length} images
          {folderFilter !== "all" ? ` in “${folderFilter}”` : ""} · uploads
          are limited to 5 MB
        </div>
      </div>
    </div>
  );
}
