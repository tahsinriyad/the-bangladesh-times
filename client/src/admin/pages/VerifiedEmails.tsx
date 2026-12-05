// Admin — Verified emails (Batch B2).
// The admin-approved list behind the comment verified badge: a guest
// comment renders with the verified badge + the owner's photo ONLY
// when its stored email is on this list. Approving an address grants
// the badge; removing it revokes the badge at once. Super Admin only
// — the server enforces that (adminApprove/RemoveVerifiedEmail).

import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";

interface VerifiedEmail {
  id: number;
  email: string;
  label: string;
  approvedBy: number | null;
  createdAt: string;
}

interface AdminApi {
  adminListVerifiedEmails(args: {
    token: string;
  }): Promise<{ emails: VerifiedEmail[] }>;
  adminApproveVerifiedEmail(args: {
    token: string;
    email: string;
    label?: string;
  }): Promise<{ ok: boolean; email: string; alreadyApproved: boolean }>;
  adminRemoveVerifiedEmail(args: {
    token: string;
    email: string;
  }): Promise<{ ok: boolean; removed: boolean }>;
}

const adminApi = api as unknown as AdminApi;

const btnDanger =
  "rounded-lg bg-[#dd080c] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b00609] disabled:opacity-50";
const btnPrimary =
  "rounded-lg bg-[#095220] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0a6b2a] disabled:opacity-50";
const cardCls =
  "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm";
const inputCls =
  "rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]";

function getToken(prop?: string): string {
  return prop ?? localStorage.getItem("tbt-admin-token") ?? "";
}

function fmtDate(v: string | null | undefined): string {
  if (!v) return "—";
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

export default function VerifiedEmailsPage({
  token: tokenProp,
}: {
  token?: string;
}) {
  const token = getToken(tokenProp);
  const [emails, setEmails] = useState<VerifiedEmail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyEmail, setBusyEmail] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.adminListVerifiedEmails({ token });
      setEmails(res.emails ?? []);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Failed to load verified emails.",
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function approve() {
    const email = newEmail.trim();
    if (!email) {
      setError("Enter an email address to approve.");
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.adminApproveVerifiedEmail({
        token,
        email,
        label: newLabel.trim(),
      });
      setNotice(
        res.alreadyApproved
          ? `${res.email} was already verified — its label was updated.`
          : `${res.email} is now verified: comments with this address show the badge and the owner's photo.`,
      );
      setNewEmail("");
      setNewLabel("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to approve email.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(email: string) {
    if (
      !window.confirm(
        `Remove ${email} from the verified list? Comments with this address will lose the verified badge and the owner's photo at once.`,
      )
    ) {
      return;
    }
    setBusyEmail(email);
    setError(null);
    setNotice(null);
    try {
      await adminApi.adminRemoveVerifiedEmail({ token, email });
      setNotice(`${email} removed — its comments no longer show the badge.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to remove email.");
    } finally {
      setBusyEmail(null);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">
        Verified emails
      </h1>
      <p className="text-sm text-[var(--dim)]">
        Only the addresses on this list ever show the verified badge and
        the owner&apos;s photo on a comment. Any other email — even one
        that looks official — shows neither. Super Admin only.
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

      <div className={cardCls}>
        <h2 className="text-sm font-bold text-[var(--text)]">
          Approve an email
        </h2>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="email"
            className={`${inputCls} min-w-0 flex-1`}
            placeholder="name@example.com"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void approve();
            }}
          />
          <input
            type="text"
            className={`${inputCls} min-w-0 flex-1`}
            placeholder="Label — who this is (e.g. Founder & Editor)"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void approve();
            }}
          />
          <button
            type="button"
            className={btnPrimary}
            disabled={saving}
            onClick={() => void approve()}
          >
            {saving ? "Approving…" : "Approve"}
          </button>
        </div>
      </div>

      <div className={cardCls}>
        {loading ? (
          <p className="text-sm text-[var(--dim)]">Loading…</p>
        ) : emails.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">
            No verified emails. No comment can show the verified badge
            until one is approved.
          </p>
        ) : (
          <div className="space-y-3">
            {emails.map((row) => (
              <article
                key={row.id}
                className="rounded-xl border border-[var(--border)] p-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-[var(--text)]">
                    {row.email}
                  </span>
                  {row.label ? (
                    <span className="text-sm text-[var(--dim)]">
                      — {row.label}
                    </span>
                  ) : null}
                  <span className="text-xs text-[var(--dim)]">
                    {fmtDate(row.createdAt)}
                  </span>
                </div>
                <div className="mt-3">
                  <button
                    type="button"
                    className={btnDanger}
                    disabled={busyEmail === row.email}
                    onClick={() => void remove(row.email)}
                  >
                    Remove
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
