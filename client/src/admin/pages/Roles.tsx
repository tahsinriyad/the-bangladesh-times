// Admin — Roles (worker D).
// Reference list of the five admin roles with their default permissions.
// The spec (ADMIN-PLAN.md) defines no server action to change role
// defaults — defaults live on the server and are checked before a
// user's per-user `permissions` override. Per-user overrides are edited
// on the Users page. If a role-defaults action is added later, this
// page should gain an edit form wired to it.

import { PERMISSION_KEYS, PERMISSION_LABELS, ROLE_LABELS } from "./Users";
import type { AdminRole } from "./Users";

// The server's role defaults (ADMIN-PLAN.md: "role default, then the
// user's permissions JSON override"). Super Admin holds every key;
// Admin holds everything except backup; Editor manages content;
// Reporter writes news; Moderator handles comments.
const ROLE_DEFAULTS: Record<AdminRole, string[]> = {
  super_admin: [...PERMISSION_KEYS],
  admin: PERMISSION_KEYS.filter((k) => k !== "backup.*"),
  editor: ["news.*", "comments.*", "media.*", "seo.*"],
  reporter: ["news.*", "media.*"],
  moderator: ["comments.*"],
};

const ROLE_DESCRIPTIONS: Record<AdminRole, string> = {
  super_admin:
    "Full access to everything, including users, settings and backup.",
  admin:
    "Day-to-day management of the whole panel, except backup export/restore.",
  editor: "Publishes and edits news, moderates comments, manages media and SEO.",
  reporter: "Writes and edits original stories and uploads media.",
  moderator: "Moderates reader comments only.",
};

const cardCls =
  "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm";

export default function RolesPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Roles</h1>
      <p className="text-sm text-[var(--dim)]">
        Five roles exist. A user&apos;s effective permissions are their
        role&apos;s defaults, unless the Users page sets custom per-user
        permissions — those override the role defaults.
      </p>
      <div className="rounded-xl border border-[#095220] bg-[#e6f2ea] px-4 py-3 text-sm font-semibold text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]">
        Role defaults are fixed on the server — there is no admin action to
        change them. To give one person different access, set custom
        permissions for that user on the Users page.
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {(Object.keys(ROLE_LABELS) as AdminRole[]).map((role) => {
          const defaults = ROLE_DEFAULTS[role];
          return (
            <section key={role} className={cardCls} aria-label={ROLE_LABELS[role]}>
              <h2 className="text-base font-bold text-[var(--text)]">
                {ROLE_LABELS[role]}
                <span className="ml-2 font-mono text-xs font-normal text-[var(--dim)]">
                  {role}
                </span>
              </h2>
              <p className="mt-1 text-sm text-[var(--dim)]">
                {ROLE_DESCRIPTIONS[role]}
              </p>
              <ul className="mt-3 space-y-1.5">
                {PERMISSION_KEYS.map((key) => {
                  const granted = defaults.includes(key);
                  return (
                    <li
                      key={key}
                      className="flex items-start gap-2 text-sm"
                    >
                      <span
                        aria-hidden
                        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                          granted
                            ? "bg-[#095220] text-white"
                            : "bg-[var(--space-surface-alt)] text-[var(--dim)]"
                        }`}
                      >
                        {granted ? "✓" : "–"}
                      </span>
                      <span
                        className={
                          granted ? "text-[var(--text)]" : "text-[var(--dim)]"
                        }
                      >
                        <span className="font-mono text-xs">{key}</span>
                        <span className="block text-xs">
                          {PERMISSION_LABELS[key]}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
