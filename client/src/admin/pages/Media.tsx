// Media library (worker C).
// adminListMedia / adminSaveMedia (add by URL) / adminDeleteMedia /
// adminUploadMedia (base64 ≤ 5 MB). When the server reports R2 is not
// configured, its error is shown verbatim — uploads are never faked and
// never stored in the repo or on ephemeral disk.
// Image edit is display-only: crop/resize via a CSS preview
// (object-fit / object-position / display size) plus alt text. No image
// bytes are ever processed client-side, so nothing here pretends to
// produce a cropped file.

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { folderOf } from "../components/MediaPicker";

export interface MediaRow {
  id: number;
  url: string;
  alt?: string | null;
  title?: string | null;
  /** Folder name; null/empty means Uncategorized (see MediaPicker). */
  folder?: string | null;
  width?: number | null;
  height?: number | null;
  sizeBytes?: number | null;
  createdAt?: string | null;
}

interface MediaApi {
  adminListMedia: (args: {
    token: string;
  }) => Promise<{ media: MediaRow[] }>;
  adminSaveMedia: (args: {
    token: string;
    id?: number;
    url?: string;
    alt?: string;
    title?: string;
    folder?: string | null;
  }) => Promise<{ media?: MediaRow; id?: number }>;
  adminDeleteMedia: (args: {
    token: string;
    id: number;
  }) => Promise<{ ok?: boolean }>;
  adminUploadMedia: (args: {
    token: string;
    filename: string;
    dataBase64: string;
    mimeType: string;
  }) => Promise<{ media?: MediaRow; url?: string }>;
}

const admin = api as unknown as MediaApi;

function getToken(): string {
  return localStorage.getItem("tbt-admin-token") ?? "";
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const inputCls =
  "w-full rounded border border-[#d8d5cc] bg-white px-3 py-2 text-sm text-[#111111] dark:border-[#38352f] dark:bg-[#1a1a1a] dark:text-[#e8e6e0]";
const labelCls =
  "block text-xs font-semibold text-[#6b675e] dark:text-[#a09a8e]";

export default function Media() {
  const [rows, setRows] = useState<MediaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [r2Error, setR2Error] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [altInput, setAltInput] = useState("");
  const [folderInput, setFolderInput] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Image-edit (display) state — CSS preview only, never processed bytes.
  const [editing, setEditing] = useState<MediaRow | null>(null);
  const [editAlt, setEditAlt] = useState("");
  const [editFolder, setEditFolder] = useState("");
  const [fit, setFit] = useState<"cover" | "contain">("cover");
  const [posX, setPosX] = useState(50);
  const [posY, setPosY] = useState(50);
  const [displayWidth, setDisplayWidth] = useState(100);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await admin.adminListMedia({ token: getToken() });
      setRows(res.media ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load media.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function isR2Error(message: string): boolean {
    return /r2/i.test(message);
  }

  async function addByUrl(e: React.FormEvent) {
    e.preventDefault();
    if (!urlInput.trim()) {
      setError("Paste an image URL first.");
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await admin.adminSaveMedia({
        token: getToken(),
        url: urlInput.trim(),
        alt: altInput.trim() || undefined,
        folder: folderInput.trim() || undefined,
      });
      setUrlInput("");
      setAltInput("");
      setFolderInput("");
      setNotice("Image added to the library.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add image.");
    }
  }

  async function onFilePicked(file: File | undefined) {
    if (!file) return;
    setError(null);
    setR2Error(null);
    setNotice(null);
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
      await admin.adminUploadMedia({
        token: getToken(),
        filename: file.name,
        dataBase64: base64,
        mimeType: file.type || "application/octet-stream",
      });
      setNotice(`Uploaded "${file.name}".`);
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

  async function remove(row: MediaRow) {
    if (!window.confirm(`Delete this image from the library?`)) return;
    setError(null);
    try {
      await admin.adminDeleteMedia({ token: getToken(), id: row.id });
      setNotice("Image deleted.");
      if (editing?.id === row.id) setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete image.");
    }
  }

  function startEdit(row: MediaRow) {
    setEditing(row);
    setEditAlt(row.alt ?? "");
    setEditFolder(row.folder ?? "");
    setFit("cover");
    setPosX(50);
    setPosY(50);
    setDisplayWidth(100);
  }

  async function saveEdit() {
    if (!editing) return;
    setError(null);
    try {
      await admin.adminSaveMedia({
        token: getToken(),
        id: editing.id,
        alt: editAlt.trim(),
        folder: editFolder.trim() || null,
      });
      setNotice("Alt text and folder saved. Display crop/resize is a preview only — it does not change the stored image.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save alt text.");
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-[#111111] dark:text-[#e8e6e0]">
        Media Library
      </h1>

      {error && (
        <p className="rounded border border-[#dd080c] bg-[#fdecec] px-3 py-2 text-sm text-[#dd080c] dark:bg-[#2e1416]">
          {error}
        </p>
      )}
      {r2Error && (
        <div className="rounded border border-amber-600 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <p className="font-bold">R2 not configured — upload unavailable</p>
          <p className="mt-1 font-mono text-xs break-words">{r2Error}</p>
          <p className="mt-1 text-xs">
            Add the R2 environment variables on the server to enable uploads.
            Adding by URL below still works.
          </p>
        </div>
      )}
      {notice && (
        <p className="rounded border border-[#095220] bg-emerald-50 px-3 py-2 text-sm text-[#095220] dark:bg-emerald-950 dark:text-emerald-200">
          {notice}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <form
          onSubmit={(e) => void addByUrl(e)}
          className="space-y-3 rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]"
        >
          <h2 className="text-sm font-bold">Add by URL</h2>
          <label className={labelCls}>
            Image URL
            <input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://…"
              className={`${inputCls} mt-1`}
            />
          </label>
          <label className={labelCls}>
            Alt text
            <input
              value={altInput}
              onChange={(e) => setAltInput(e.target.value)}
              placeholder="Describe the image"
              className={`${inputCls} mt-1`}
            />
          </label>
          <label className={labelCls}>
            Folder (optional)
            <input
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              placeholder="e.g. News, Sports — blank = Uncategorized"
              className={`${inputCls} mt-1`}
            />
          </label>
          <button
            type="submit"
            className="rounded bg-[#095220] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a6b2a]"
          >
            Add Image
          </button>
        </form>

        <div className="space-y-3 rounded border border-[#d8d5cc] bg-white p-4 dark:border-[#38352f] dark:bg-[#1a1a1a]">
          <h2 className="text-sm font-bold">Upload (R2)</h2>
          <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
            Images up to 5 MB. Uploads go to Cloudflare R2 when it is
            configured on the server; if it is not, the server says so and
            nothing is stored anywhere else.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            disabled={uploading}
            onChange={(e) => void onFilePicked(e.target.files?.[0])}
            className="text-sm"
          />
          {uploading && (
            <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">
              Uploading…
            </p>
          )}
        </div>
      </div>

      {/* Image edit — CSS preview only */}
      {editing && (
        <div className="space-y-3 rounded border border-[#095220] bg-white p-4 dark:border-[#2f9e5f] dark:bg-[#1a1a1a]">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">
              Edit image #{editing.id} — display preview only
            </h2>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="text-xs font-semibold text-[#6b675e] underline dark:text-[#a09a8e]"
            >
              Close
            </button>
          </div>
          <p className="text-xs text-[#6b675e] dark:text-[#a09a8e]">
            Crop and resize here only change how the image is previewed with
            CSS. The stored image file is not altered — only the alt text is
            saved.
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <div
              className="flex items-center justify-center overflow-hidden rounded border border-[#d8d5cc] bg-[#f3f1ea] dark:border-[#38352f] dark:bg-[#22201c]"
              style={{ height: 220 }}
            >
              <img
                src={editing.url}
                alt={editAlt || "preview"}
                style={{
                  width: `${displayWidth}%`,
                  height: "100%",
                  objectFit: fit,
                  objectPosition: `${posX}% ${posY}%`,
                }}
              />
            </div>
            <div className="space-y-3">
              <label className={labelCls}>
                Alt text
                <input
                  value={editAlt}
                  onChange={(e) => setEditAlt(e.target.value)}
                  className={`${inputCls} mt-1`}
                  placeholder="Describe the image"
                />
              </label>
              <label className={labelCls}>
                Folder
                <input
                  value={editFolder}
                  onChange={(e) => setEditFolder(e.target.value)}
                  className={`${inputCls} mt-1`}
                  placeholder="Blank = Uncategorized"
                />
              </label>
              <label className={labelCls}>
                Fit: {fit}
                <select
                  value={fit}
                  onChange={(e) =>
                    setFit(e.target.value as "cover" | "contain")
                  }
                  className={`${inputCls} mt-1`}
                >
                  <option value="cover">Cover (crop to fill)</option>
                  <option value="contain">Contain (fit whole image)</option>
                </select>
              </label>
              <label className={labelCls}>
                Crop position — horizontal {posX}%
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={posX}
                  onChange={(e) => setPosX(Number(e.target.value))}
                  className="w-full"
                />
              </label>
              <label className={labelCls}>
                Crop position — vertical {posY}%
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={posY}
                  onChange={(e) => setPosY(Number(e.target.value))}
                  className="w-full"
                />
              </label>
              <label className={labelCls}>
                Display width {displayWidth}%
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={displayWidth}
                  onChange={(e) => setDisplayWidth(Number(e.target.value))}
                  className="w-full"
                />
              </label>
              <button
                type="button"
                onClick={() => void saveEdit()}
                className="rounded bg-[#095220] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a6b2a]"
              >
                Save Alt Text &amp; Folder
              </button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#6b675e] dark:text-[#a09a8e]">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="rounded border border-dashed border-[#d8d5cc] p-6 text-center text-sm text-[#6b675e] dark:border-[#38352f] dark:text-[#a09a8e]">
          Library is empty — add an image by URL or upload one.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {rows.map((row) => (
            <figure
              key={row.id}
              className="overflow-hidden rounded border border-[#d8d5cc] bg-white dark:border-[#38352f] dark:bg-[#1a1a1a]"
            >
              <img
                src={row.url}
                alt={row.alt ?? ""}
                className="h-36 w-full object-cover"
                loading="lazy"
              />
              <figcaption className="space-y-1 p-2 text-xs">
                <span className="block truncate font-semibold">
                  {row.title ?? row.url.split("/").pop() ?? `Image #${row.id}`}
                </span>
                <span className="block truncate text-[#6b675e] dark:text-[#a09a8e]">
                  {folderOf(row)}
                  {row.alt ? ` · Alt: ${row.alt}` : " · No alt text"}
                  {row.sizeBytes
                    ? ` · ${(row.sizeBytes / 1024).toFixed(0)} KB`
                    : ""}
                </span>
                <span className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => startEdit(row)}
                    className="font-semibold text-[#095220] underline dark:text-[#2f9e5f]"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(row)}
                    className="font-semibold text-[#dd080c] underline"
                  >
                    Delete
                  </button>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
