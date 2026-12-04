// Admin — Backup (worker D).
// Export a JSON backup of the admin tables (password hashes, TOTP
// secrets and recovery codes are excluded by the server) and restore a
// validated backup file. Actions are the spec's exact names from
// ADMIN-PLAN.md (server/src/admin-actions.ts, worker A).

import { useRef, useState } from "react";
import { api } from "../../api";

interface AdminApi {
  adminBackup(args: { token: string }): Promise<Record<string, unknown>>;
  adminRestore(args: {
    token: string;
    data: Record<string, unknown>;
  }): Promise<{
    ok: boolean;
    restored?: Record<string, number>;
  }>;
}

const adminApi = api as unknown as AdminApi;

// Top-level keys adminRestore accepts (ADMIN-PLAN.md): the backup
// document's `tables` object holds one array per table — originals,
// categories, tags, pages, menus, media, ads, settings, plus the
// story cache, flags, revisions, comments, subscribers and the rest.
// The server's adminBackup returns the document as its `data`
// string; the downloaded file is that document, so validation reads
// the document shape, not the response wrapper around it.
function validateBackup(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return "Not a backup file: the top level must be a JSON object.";
  }
  const obj = data as Record<string, unknown>;
  if (obj["format"] !== "tbt-admin-backup") {
    return "Not a backup file: expected format “tbt-admin-backup”.";
  }
  if (obj["version"] !== 1) {
    return "Not a backup file: expected version 1.";
  }
  const tables = obj["tables"];
  if (!tables || typeof tables !== "object" || Array.isArray(tables)) {
    return "Invalid backup: “tables” must be an object of table arrays.";
  }
  const entries = Object.entries(tables as Record<string, unknown>);
  if (entries.length === 0) {
    return "Invalid backup: “tables” is empty.";
  }
  for (const [key, v] of entries) {
    if (!Array.isArray(v)) {
      return `Invalid backup: table “${key}” must be an array.`;
    }
  }
  return null;
}

/** The table names (with row counts) inside a validated backup. */
function backupSections(data: Record<string, unknown>): { key: string; rows: number }[] {
  const tables = data["tables"] as Record<string, unknown> | undefined;
  if (!tables) return [];
  return Object.keys(tables)
    .sort()
    .map((key) => ({
      key,
      rows: Array.isArray(tables[key]) ? (tables[key] as unknown[]).length : 0,
    }));
}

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
      // The backup document itself is the response's `data` string.
      // Downloading the whole response wrapped it in a second object
      // ({exportedAt, tables: counts, data: "<the backup>"}), and
      // that file failed validation on restore — the download and the
      // restore never agreed on the shape.
      const doc = res["data"];
      if (typeof doc !== "string" || doc.length === 0) {
        throw new Error("The server returned an empty backup.");
      }
      let text: string;
      try {
        text = JSON.stringify(JSON.parse(doc) as unknown, null, 2);
      } catch {
        text = doc;
      }
      const blob = new Blob([text], {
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
      setNotice("Backup downloaded as a JSON file.");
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
        "Restore this backup? It replaces the current portal content (originals, categories, tags, pages, menus, media, ads, settings, story cache, comments and the rest) with the backup's contents. This cannot be undone — export a backup first if you have not already.",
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
      setNotice(`Backup restored (${counts}).`);
      setParsed(null);
      setFileName(null);
      if (fileRef.current) fileRef.current.value = "";
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to restore backup.");
    } finally {
      setRestoring(false);
    }
  }

  const sections = parsed ? backupSections(parsed) : [];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Backup</h1>
      <p className="text-sm text-[var(--dim)]">
        Export the panel&apos;s content as JSON, or restore from a backup
        file. Backups never include password hashes, TOTP secrets or
        recovery codes.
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
          Downloads a JSON file with the portal&apos;s tables: original
          articles, categories, tags, pages, menus, media, ads and
          settings, plus the story cache, flags, revisions, comments,
          subscribers and the rest. Admin users, sessions and logs are
          never in a backup.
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
          Upload a backup JSON file. It is validated here first — every
          table in it is restored with its fields intact, and articles
          come back with their original status. Admin users, sessions
          and logs are never touched by a restore.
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
              {sections.map((s) => (
                <li key={s.key}>
                  {s.key} ({s.rows} rows)
                </li>
              ))}
            </ul>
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
