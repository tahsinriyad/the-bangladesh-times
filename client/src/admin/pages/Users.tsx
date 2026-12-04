// Admin — Users (worker D).
// Manages admin users: create / edit / suspend, roles and per-user
// permission overrides. Actions are the spec's exact names from
// ADMIN-PLAN.md (server/src/admin-actions.ts, worker A). Until that
// file lands, these calls are typed locally against the spec's shapes.

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

export type AdminRole =
  | "super_admin"
  | "admin"
  | "editor"
  | "reporter"
  | "moderator";

export const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  editor: "Editor",
  reporter: "Reporter",
  moderator: "Moderator",
};

export const PERMISSION_KEYS = [
  "news.*",
  "users.*",
  "comments.*",
  "newsletter.*",
  "ads.*",
  "media.*",
  "settings.*",
  "seo.*",
  "backup.*",
] as const;

export const PERMISSION_LABELS: Record<string, string> = {
  "news.*": "News — articles, flags, assignments",
  "users.*": "Users — manage admin users",
  "comments.*": "Comments — moderation",
  "newsletter.*": "Newsletter — subscribers & briefing",
  "ads.*": "Ads — manage ad slots (internal counters only)",
  "media.*": "Media — library & uploads",
  "settings.*": "Settings — site settings",
  "seo.*": "SEO — meta, sitemap, analytics",
  "backup.*": "Backup — export & restore",
};

export interface AdminUser {
  id: number;
  email: string;
  username: string;
  name: string;
  role: AdminRole;
  suspended: boolean;
  permissions: string[] | null;
  createdAt: string | number | null;
  lastLoginAt?: string | number | null;
}

interface AdminApi {
  adminListUsers(args: { token: string }): Promise<{ users: AdminUser[] }>;
  adminCreateUser(args: {
    token: string;
    email: string;
    username: string;
    name: string;
    password: string;
    role: AdminRole;
    permissions: string[];
  }): Promise<{ user?: AdminUser; ok?: boolean }>;
  adminUpdateUser(args: {
    token: string;
    id: number;
    name?: string;
    role?: AdminRole;
    permissions?: string[];
  }): Promise<{ user?: AdminUser; ok?: boolean }>;
  adminSuspendUser(args: {
    token: string;
    id: number;
    suspended: boolean;
  }): Promise<{ ok: boolean }>;
}

const adminApi = api as unknown as AdminApi;

const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]";
const btnPrimary =
  "rounded-lg bg-[#095220] px-4 py-2 text-sm font-bold text-white hover:bg-[#0a6b2a] disabled:opacity-50";
const btnGhost =
  "rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--space-surface-alt)] disabled:opacity-50";
const btnDanger =
  "rounded-lg bg-[#dd080c] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b00609] disabled:opacity-50";
const cardCls =
  "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm";

function getToken(prop?: string): string {
  return prop ?? localStorage.getItem("tbt-admin-token") ?? "";
}

function fmtDate(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function UsersPage({ token: tokenProp }: { token?: string }) {
  const token = getToken(tokenProp);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  // Create form
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AdminRole>("reporter");
  const [perms, setPerms] = useState<string[]>([]);

  // Edit form (one user at a time)
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState<AdminRole>("reporter");
  const [editPerms, setEditPerms] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.adminListUsers({ token });
      setUsers(res.users ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  // (no helper needed — checkboxes update state directly below)
  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim() || !username.trim() || !name.trim() || !password) {
      setError("Email, username, name and password are all required.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    try {
      await adminApi.adminCreateUser({
        token,
        email: email.trim(),
        username: username.trim(),
        name: name.trim(),
        password,
        role,
        permissions: perms,
      });
      setNotice(`User ${email.trim()} created. They must set up TOTP on first login.`);
      setEmail("");
      setUsername("");
      setName("");
      setPassword("");
      setRole("reporter");
      setPerms([]);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create user.");
    }
  }

  function startEdit(u: AdminUser) {
    setEditing(u);
    setEditName(u.name);
    setEditRole(u.role);
    setEditPerms(u.permissions ?? []);
    setNotice(null);
    setError(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    setNotice(null);
    try {
      await adminApi.adminUpdateUser({
        token,
        id: editing.id,
        name: editName.trim(),
        role: editRole,
        permissions: editPerms,
      });
      setNotice(`User ${editing.email} updated.`);
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update user.");
    }
  }

  async function handleSuspend(u: AdminUser) {
    setBusyId(u.id);
    setError(null);
    setNotice(null);
    try {
      await adminApi.adminSuspendUser({
        token,
        id: u.id,
        suspended: !u.suspended,
      });
      setNotice(
        u.suspended
          ? `${u.email} re-activated.`
          : `${u.email} suspended — they can no longer log in.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update user.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Users</h1>
      <p className="text-sm text-[var(--dim)]">
        Admin accounts for this panel. Suspended users are rejected at login.
        Per-user permission checkboxes override the role&apos;s defaults.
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

      {/* Create user */}
      <form onSubmit={handleCreate} className={cardCls}>
        <h2 className="mb-3 text-base font-bold text-[var(--text)]">
          Create user
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            className={inputCls}
            placeholder="Full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className={inputCls}
            placeholder="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <input
            className={inputCls}
            placeholder="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <input
            className={inputCls}
            placeholder="Temporary password (min 8 characters)"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
          <label className="text-sm font-semibold text-[var(--text)]">
            Role
            <select
              className={`${inputCls} mt-1`}
              value={role}
              onChange={(e) => setRole(e.target.value as AdminRole)}
            >
              {(Object.keys(ROLE_LABELS) as AdminRole[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset className="mt-3">
          <legend className="text-sm font-semibold text-[var(--text)]">
            Custom permissions (override role defaults — leave empty to use
            the role defaults)
          </legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {PERMISSION_KEYS.map((key) => (
              <label
                key={key}
                className="flex items-center gap-2 text-sm text-[var(--text)]"
              >
                <input
                  type="checkbox"
                  checked={perms.includes(key)}
                  onChange={(e) =>
                    setPerms(
                      e.target.checked
                        ? [...perms, key]
                        : perms.filter((p) => p !== key),
                    )
                  }
                  className="h-4 w-4 accent-[#095220]"
                />
                <span>
                  <span className="font-mono text-xs">{key}</span>
                  <span className="block text-xs text-[var(--dim)]">
                    {PERMISSION_LABELS[key]}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" className={`${btnPrimary} mt-4`}>
          Create user
        </button>
      </form>

      {/* Edit user */}
      {editing && (
        <form onSubmit={handleSaveEdit} className={cardCls}>
          <h2 className="mb-3 text-base font-bold text-[var(--text)]">
            Edit {editing.email}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              className={inputCls}
              placeholder="Full name"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
            <label className="text-sm font-semibold text-[var(--text)]">
              Role
              <select
                className={`${inputCls} mt-1`}
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as AdminRole)}
              >
                {(Object.keys(ROLE_LABELS) as AdminRole[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <fieldset className="mt-3">
            <legend className="text-sm font-semibold text-[var(--text)]">
              Custom permissions
            </legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {PERMISSION_KEYS.map((key) => (
                <label
                  key={key}
                  className="flex items-center gap-2 text-sm text-[var(--text)]"
                >
                  <input
                    type="checkbox"
                    checked={editPerms.includes(key)}
                    onChange={(e) =>
                      setEditPerms(
                        e.target.checked
                          ? [...editPerms, key]
                          : editPerms.filter((p) => p !== key),
                      )
                    }
                    className="h-4 w-4 accent-[#095220]"
                  />
                  <span className="font-mono text-xs">{key}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-4 flex gap-2">
            <button type="submit" className={btnPrimary}>
              Save changes
            </button>
            <button
              type="button"
              className={btnGhost}
              onClick={() => setEditing(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* User list */}
      <div className={cardCls}>
        <h2 className="mb-3 text-base font-bold text-[var(--text)]">
          All users ({users.length})
        </h2>
        {loading ? (
          <p className="text-sm text-[var(--dim)]">Loading…</p>
        ) : users.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">No users found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs uppercase tracking-wide text-[var(--dim)]">
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Email / username</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Custom permissions</th>
                  <th className="py-2 pr-3">Last login</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr
                    key={u.id}
                    className="border-b border-[var(--border)] last:border-0"
                  >
                    <td className="py-2 pr-3 font-semibold text-[var(--text)]">
                      {u.name}
                    </td>
                    <td className="py-2 pr-3 text-[var(--text)]">
                      {u.email}
                      <span className="block text-xs text-[var(--dim)]">
                        @{u.username}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-[var(--text)]">
                      {ROLE_LABELS[u.role] ?? u.role}
                    </td>
                    <td className="py-2 pr-3 text-xs text-[var(--text)]">
                      {u.permissions && u.permissions.length > 0
                        ? u.permissions.join(", ")
                        : "Role defaults"}
                    </td>
                    <td className="py-2 pr-3 text-xs text-[var(--dim)]">
                      {fmtDate(u.lastLoginAt)}
                    </td>
                    <td className="py-2 pr-3">
                      {u.suspended ? (
                        <span className="rounded-full bg-[#fdecec] px-2 py-0.5 text-xs font-bold text-[#dd080c] dark:bg-[#2e1416]">
                          Suspended
                        </span>
                      ) : (
                        <span className="rounded-full bg-[#e6f2ea] px-2 py-0.5 text-xs font-bold text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={btnGhost}
                          onClick={() => startEdit(u)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className={u.suspended ? btnGhost : btnDanger}
                          disabled={busyId === u.id}
                          onClick={() => void handleSuspend(u)}
                        >
                          {u.suspended ? "Re-activate" : "Suspend"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
