// Admin — Backup (worker D).
// Export a JSON backup of the admin tables (password hashes, TOTP
// secrets and recovery codes are excluded by the server) and restore a
// validated backup file. Actions are the spec's exact names from
// ADMIN-PLAN.md (server/src/admin-actions.ts, worker A).

import { useRef, useState } from "react";
import { api } from "../../api";

interface AdminApi {
  adminBackup(args: { token: string }): Promise<{
    exportedAt?: string;
    data?: string;
    excludedTables?: string[];
    secretsStripped?: boolean;
  }>;
  adminRestore(args: {
    token: string;
    data: Record<string, unknown>;
  }): Promise<{
    ok: boolean;
    restored?: Record<string, number>;
    skipped?: string[];
  }>;
}

const adminApi = api as unknown as AdminApi;

// The server's backup format: { format: "tbt-admin-backup",
// version: 1, exportedAt, tables: { <table>: [...] } }. Only the
// restorable tables are imported by a restore; the other tables in
// the file are skipped and reported, never imported.
const RESTORABLE_TABLES = [
  "original_articles",
  "categories",
  "tags",
  "site_pages",
  "menus",
  "media_items",
  "ads",
  "admin_settings",
] as const;

// Secret-looking field names that must never appear in a backup
// file. A file containing one is refused here, before it is sent.
const SECRET_FIELD_RE =
  /password[_-]?hash|totp[_-]?secret|recovery[_-]?code|token[_-]?hash|p256dh|vapid|api[_-]?key/i;

const btnPrimary =
  "rounded-lg bg-[#095220] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a6b2a] disabled:opacity-50";
const btnGhost =
  "rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--space-surface-alt)] disabled:opacity-50";
const cardCls =
  "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm";

function getToken(prop?: string): string {
  return prop ?? localStorage.getItem("tbt-admin-token") ?? "";
}

/** Client-side validation of a backup file before it is sent. */
function validateBackup(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return "Not a backup file: the top level must be a JSON object.";
  }
  const obj = data as Record<string, unknown>;
  // The server's own export format (format + tables). The old check
  // looked for top-level "originals"/"categories"/... keys that the
  // server never emits, so a backup exported from this very page was
  // rejected here as "not a backup file" and could never be restored.
  if (obj["format"] !== "tbt-admin-backup" || obj["version"] !== 1) {
    return 'Not a The Bangladesh Times backup: expected format "tbt-admin-backup", version 1.';
  }
  const tables = obj["tables"];
  if (!tables || typeof tables !== "object" || Array.isArray(tables)) {
    return "Invalid backup: missing the “tables” object.";
  }
  const tableNames = Object.keys(tables as Record<string, unknown>);
  if (tableNames.length === 0) {
    return "Invalid backup: the “tables” object is empty.";
  }
  for (const name of tableNames) {
    const rows = (tables as Record<string, unknown>)[name];
    if (!Array.isArray(rows)) {
      return `Invalid backup: table “${name}” must be an array.`;
    }
  }
  if (!tableNames.some((t) => (RESTORABLE_TABLES as readonly string[]).includes(t))) {
    return `Invalid backup: none of the restorable tables (${RESTORABLE_TABLES.join(", ")}) are present.`;
  }
  // Secret scan: refuse any file carrying a secret-looking field,
  // before it is sent to the server (which refuses it too).
  const text = JSON.stringify(data);
  if (SECRET_FIELD_RE.test(text)) {
    return "This backup is refused: it contains a secret-looking field (password hash, TOTP secret, recovery code, token hash, push key or API key). Backups must never contain secrets — export a fresh backup from the panel instead.";
  }
  return null;
}

export default function BackupPage({ token: tokenProp }: { token?: string }) {
  const token = getToken(tokenProp);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<Record<string, unknown> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleExport() {
    setExporting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.adminBackup({ token });
      // The server returns { exportedAt, formatVersion, tables, data }
      // where `data` is the backup document itself (a JSON string).
      // The old code downloaded the whole wrapper, so the downloaded
      // file was not a backup at all and could never be restored.
      const docText =
        typeof res.data === "string"
          ? res.data
          : JSON.stringify(res, null, 2);
      const blob = new Blob([docText], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `the-bangladesh-times-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice(
        `Backup downloaded as a JSON file.${res.excludedTables && res.excludedTables.length > 0 ? ` Sessions and push subscriptions are never included in a backup (${res.excludedTables.join(", ")} excluded).` : ""}`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to export backup.");
    } finally {
      setExporting(false);
    }
  }

  async function handleFilePicked(file: File) {
    setError(null);
    setNotice(null);
    setParsed(null);
    setFileName(file.name);
    let text: string;
    try {
      text = await file.text();
    } catch {
      setError("Could not read that file.");
      return;
    }
    let data: unknown;
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      setError("That file is not valid JSON.");
      return;
    }
    const problem = validateBackup(data);
    if (problem) {
      setError(problem);
      return;
    }
    setParsed(data as Record<string, unknown>);
    setNotice(
      `“${file.name}” looks like a valid backup. Review the sections below, then restore.`,
    );
  }

  async function handleRestore() {
    if (!parsed) return;
    if (
      !window.confirm(
        "Restore this backup? It replaces the current originals, categories, tags, pages, menus, media, ads and settings with the backup's contents. This cannot be undone — export a backup first if you have not already.",
      )
    ) {
      return;
    }
    setRestoring(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.adminRestore({ token, data: parsed });
      const counts = res.restored
        ? Object.entries(res.restored)
            .map(([k, n]) => `${k}: ${n}`)
            .join(", ")
        : "done";
      const skippedText =
        res.skipped && res.skipped.length > 0
          ? ` Skipped (not restorable): ${res.skipped.join("; ")}.`
          : "";
      setNotice(`Backup restored (${counts}).${skippedText}`);
      setParsed(null);
      setFileName(null);
      if (fileRef.current) fileRef.current.value = "";
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to restore backup.");
    } finally {
      setRestoring(false);
    }
  }

  const tablesObj =
    parsed && typeof parsed["tables"] === "object" && parsed["tables"] !== null
      ? (parsed["tables"] as Record<string, unknown>)
      : {};
  const sections = Object.keys(tablesObj).filter((k) =>
    (RESTORABLE_TABLES as readonly string[]).includes(k),
  );
  const skippedSections = Object.keys(tablesObj).filter(
    (k) => !(RESTORABLE_TABLES as readonly string[]).includes(k),
  );

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Backup</h1>
      <p className="text-sm text-[var(--dim)]">
        Export the panel&apos;s content as JSON, or restore from a backup
        file. Backups never include password hashes, TOTP secrets,
        recovery codes, session token hashes or push subscription keys.
      </p>

      {error && (
        <div className="rounded-xl border border-[#dd080c] bg-[#fdecec] px-4 py-3 text-sm font-semibold text-[#dd080c] dark:bg-[#2e1416]">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-[#095220] bg-[#e6f2ea] px-4 py-3 text-sm font-semibold text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]">
          {notice}
        </div>
      )}

      <section className={cardCls}>
        <h2 className="text-base font-bold text-[var(--text)]">
          Export backup
        </h2>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Downloads a JSON file with the admin tables: original articles,
          categories, tags, pages, menus, media, ads and settings.
        </p>
        <button
          type="button"
          className={`${btnPrimary} mt-3`}
          disabled={exporting}
          onClick={() => void handleExport()}
        >
          {exporting ? "Exporting…" : "Download backup (JSON)"}
        </button>
      </section>

      <section className={cardCls}>
        <h2 className="text-base font-bold text-[var(--text)]">
          Restore from backup
        </h2>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Upload a backup JSON file. It is validated here first — only
          originals, categories, tags, pages, menus, media, ads and
          settings are restored. Admin users, sessions and logs are never
          touched by a restore.
        </p>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="mt-3 block text-sm text-[var(--text)]"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFilePicked(f);
          }}
        />
        {fileName && parsed && (
          <div className="mt-3 rounded-xl border border-[var(--border)] p-3">
            <p className="text-sm font-semibold text-[var(--text)]">
              {fileName} — sections found:
            </p>
            <ul className="mt-1 list-disc pl-5 text-sm text-[var(--text)]">
              {sections.map((k) => (
                <li key={k}>
                  {k}
                  {Array.isArray(tablesObj[k])
                    ? ` (${(tablesObj[k] as unknown[]).length} rows)`
                    : ""}
                </li>
              ))}
            </ul>
            {skippedSections.length > 0 && (
              <p className="mt-2 text-xs text-[var(--dim)]">
                Also in the file, skipped by a restore (never imported):{" "}
                {skippedSections.join(", ")}.
              </p>
            )}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className="rounded-lg bg-[#dd080c] px-4 py-2 text-sm font-bold text-white hover:bg-[#b00609] disabled:opacity-50"
                disabled={restoring}
                onClick={() => void handleRestore()}
              >
                {restoring ? "Restoring…" : "Restore this backup"}
              </button>
              <button
                type="button"
                className={btnGhost}
                onClick={() => {
                  setParsed(null);
                  setFileName(null);
                  if (fileRef.current) fileRef.current.value = "";
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
