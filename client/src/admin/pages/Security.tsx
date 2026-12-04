// Admin — Security (SECURITY batch, H6).
// The admin panel's own account security, in one place:
//   - change password (checks the current password; every other
//     session is revoked),
//   - two-factor authentication: set up / rotate (secret + code,
//     enforced only after a live code verifies), disable (password +
//     code required), and
//   - recovery codes: regenerate (old codes die at once, new ones
//     shown once).
// All of these call the server actions in
// server/src/admin-actions-auth.ts — nothing here is client-side
// only. Active sessions live on the Sessions page.

import { useCallback, useEffect, useState } from "react";
import { adminApi, type AdminUser } from "../adminApi";
import { CopyField, ErrorBox, GhostButton, PrimaryButton, TextField } from "../components/ui";

const btnDanger =
  "rounded-lg bg-[#dd080c] px-4 py-2 text-sm font-bold text-white hover:bg-[#b00609] disabled:opacity-50";
const cardCls =
  "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm";

function getToken(prop?: string): string {
  return prop ?? localStorage.getItem("tbt-admin-token") ?? "";
}

export default function SecurityPage({ token: tokenProp }: { token?: string }) {
  const token = getToken(tokenProp);
  const [me, setMe] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Change password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwBusy, setPwBusy] = useState(false);

  // TOTP setup / rotation
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [enableCode, setEnableCode] = useState("");
  const [totpBusy, setTotpBusy] = useState(false);

  // TOTP disable
  const [disablePassword, setDisablePassword] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [disableBusy, setDisableBusy] = useState(false);
  const [showDisable, setShowDisable] = useState(false);

  // Recovery codes
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  const loadMe = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.adminMe({ token });
      if (!res.ok || !res.user) {
        setError("Could not load your account.");
        return;
      }
      setMe(res.user);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your account.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassword.length < 8) {
      setError("The new password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }
    setPwBusy(true);
    try {
      const res = await adminApi.adminChangePassword({
        token,
        currentPassword,
        newPassword,
      });
      if (!res.ok) {
        setError(
          res.error === "wrong_current_password"
            ? "The current password is wrong."
            : "Could not change the password.",
        );
        return;
      }
      setNotice("Password changed. Every other session for your account has been signed out.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change the password.");
    } finally {
      setPwBusy(false);
    }
  }

  async function handleStartSetup() {
    setError(null);
    setNotice(null);
    setTotpBusy(true);
    try {
      const res = await adminApi.adminSetupTotp({ token });
      if (!res.ok || !res.secret || !res.otpauthUrl) {
        setError("Could not start two-factor setup.");
        return;
      }
      setSetup({ secret: res.secret, otpauthUrl: res.otpauthUrl });
      setEnableCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start two-factor setup.");
    } finally {
      setTotpBusy(false);
    }
  }

  async function handleEnable(e: React.FormEvent) {
    e.preventDefault();
    if (!setup) return;
    setError(null);
    setNotice(null);
    setTotpBusy(true);
    try {
      const res = await adminApi.adminEnableTotp({ token, code: enableCode.trim() });
      if (!res.ok) {
        setError("That code did not work — check the authenticator app and try the current code.");
        return;
      }
      setNotice("Two-factor authentication is now on. Your next login will ask for a code.");
      setSetup(null);
      setEnableCode("");
      await loadMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not enable two-factor authentication.");
    } finally {
      setTotpBusy(false);
    }
  }

  async function handleDisable(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setDisableBusy(true);
    try {
      const res = await adminApi.adminDisableTotp({
        token,
        password: disablePassword,
        code: disableCode.trim(),
      });
      if (!res.ok) {
        setError(
          res.error === "wrong_password"
            ? "The password is wrong."
            : res.error === "invalid_code"
              ? "That code did not work — enter the current authenticator code or a recovery code."
              : "Could not remove two-factor authentication.",
        );
        return;
      }
      setNotice(
        "Two-factor authentication removed. Set it up again below before your next login — login always asks for a code.",
      );
      setDisablePassword("");
      setDisableCode("");
      setShowDisable(false);
      await loadMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove two-factor authentication.");
    } finally {
      setDisableBusy(false);
    }
  }

  async function handleRegenerateCodes() {
    setError(null);
    setNotice(null);
    setRecoveryBusy(true);
    try {
      const res = await adminApi.adminRegenerateRecoveryCodes({ token });
      if (!res.ok) {
        setError("Could not regenerate recovery codes.");
        return;
      }
      setRecoveryCodes(res.recoveryCodes);
      setNotice("New recovery codes generated — the old ones no longer work. Save these now; they are shown once.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not regenerate recovery codes.");
    } finally {
      setRecoveryBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-[var(--text)]">Security</h1>
      <p className="text-sm text-[var(--dim)]">
        Your own account: password, two-factor authentication and recovery
        codes. A password alone never logs in — every login also asks for
        your authenticator code or a one-time recovery code.
      </p>

      {error && <ErrorBox message={error} />}
      {notice && (
        <div className="rounded-xl border border-[#095220] bg-[#e6f2ea] px-4 py-3 text-sm font-semibold text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]">
          {notice}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[var(--dim)]">Loading…</p>
      ) : (
        <>
          {/* Change password */}
          <form onSubmit={handleChangePassword} className={cardCls}>
            <h2 className="mb-1 text-base font-bold text-[var(--text)]">
              Change password
            </h2>
            <p className="mb-3 text-sm text-[var(--dim)]">
              Changing your password signs your account out on every other
              device and browser. This session stays signed in.
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <TextField
                label="Current password"
                type="password"
                value={currentPassword}
                onChange={setCurrentPassword}
                autoComplete="current-password"
                required
              />
              <TextField
                label="New password"
                type="password"
                value={newPassword}
                onChange={setNewPassword}
                autoComplete="new-password"
                required
              />
              <TextField
                label="New password again"
                type="password"
                value={confirmPassword}
                onChange={setConfirmPassword}
                autoComplete="new-password"
                required
              />
            </div>
            <PrimaryButton type="submit" disabled={pwBusy} className="mt-4">
              {pwBusy ? "Changing…" : "Change password"}
            </PrimaryButton>
          </form>

          {/* Two-factor authentication */}
          <section className={cardCls}>
            <h2 className="mb-1 text-base font-bold text-[var(--text)]">
              Two-factor authentication
            </h2>
            <p className="mb-3 text-sm text-[var(--dim)]">
              {me?.totpEnabled
                ? "On — logins ask for a code from your authenticator app. Starting a new setup does not switch it off: the old authenticator keeps working until the new one is confirmed with a live code."
                : "Off — your account has no authenticator yet. Set one up below: login will ask for a code from then on."}
            </p>
            {me?.totpEnabled ? (
              <p className="mb-3 inline-block rounded-full bg-[#e6f2ea] px-3 py-1 text-xs font-bold text-[#095220] dark:bg-[#14301f] dark:text-[#2f9e5f]">
                Enabled
              </p>
            ) : (
              <p className="mb-3 inline-block rounded-full bg-[#fdecec] px-3 py-1 text-xs font-bold text-[#dd080c] dark:bg-[#2e1416]">
                Not enabled
              </p>
            )}

            {setup ? (
              <form onSubmit={handleEnable} className="space-y-3">
                <CopyField
                  label="Secret — enter this in your authenticator app"
                  value={setup.secret}
                  copyLabel="Copy"
                  copiedLabel="Copied"
                />
                <CopyField
                  label="Setup link (otpauth://)"
                  value={setup.otpauthUrl}
                  copyLabel="Copy"
                  copiedLabel="Copied"
                />
                <p className="text-xs text-[var(--dim)]">
                  Two-factor authentication is not on yet — enter the
                  current 6-digit code from the app to confirm it.
                </p>
                <TextField
                  label="6-digit code from the authenticator app"
                  value={enableCode}
                  onChange={setEnableCode}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                />
                <div className="flex gap-2">
                  <PrimaryButton type="submit" disabled={totpBusy}>
                    {totpBusy ? "Confirming…" : "Confirm and turn on"}
                  </PrimaryButton>
                  <GhostButton type="button" onClick={() => setSetup(null)}>
                    Cancel
                  </GhostButton>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap gap-2">
                <PrimaryButton onClick={() => void handleStartSetup()} disabled={totpBusy}>
                  {me?.totpEnabled
                    ? "Set up a new authenticator"
                    : "Set up two-factor authentication"}
                </PrimaryButton>
                {me?.totpEnabled && (
                  <GhostButton onClick={() => setShowDisable((v) => !v)}>
                    {showDisable ? "Keep two-factor on" : "Remove two-factor…"}
                  </GhostButton>
                )}
              </div>
            )}

            {showDisable && me?.totpEnabled && !setup && (
              <form onSubmit={handleDisable} className="mt-4 space-y-3 rounded-xl border border-[#dd080c] p-4">
                <p className="text-sm font-semibold text-[#dd080c]">
                  Removing two-factor authentication also deletes your
                  recovery codes. You will need to set up a new
                  authenticator before your next login.
                </p>
                <TextField
                  label="Current password"
                  type="password"
                  value={disablePassword}
                  onChange={setDisablePassword}
                  autoComplete="current-password"
                  required
                />
                <TextField
                  label="Current authenticator code (or a recovery code)"
                  value={disableCode}
                  onChange={setDisableCode}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={9}
                  required
                />
                <button type="submit" className={btnDanger} disabled={disableBusy}>
                  {disableBusy ? "Removing…" : "Remove two-factor authentication"}
                </button>
              </form>
            )}
          </section>

          {/* Recovery codes */}
          <section className={cardCls}>
            <h2 className="mb-1 text-base font-bold text-[var(--text)]">
              Recovery codes
            </h2>
            <p className="mb-3 text-sm text-[var(--dim)]">
              Eight one-time codes for when you lose your authenticator.
              Each works once. Regenerating replaces all of them — the old
              ones stop working immediately.
            </p>
            <PrimaryButton onClick={() => void handleRegenerateCodes()} disabled={recoveryBusy}>
              {recoveryBusy ? "Generating…" : "Generate new recovery codes"}
            </PrimaryButton>
            {recoveryCodes && (
              <div className="mt-4 space-y-2">
                <p className="text-sm font-bold text-[var(--text)]">
                  Save these now — they are shown once:
                </p>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {recoveryCodes.map((code) => (
                    <li
                      key={code}
                      className="rounded-lg bg-[var(--bg)] px-3 py-2 font-mono text-sm font-bold text-[var(--text)]"
                    >
                      {code}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <p className="text-xs text-[var(--dim)]">
            Active sessions and login history live on the Sessions and Login
            History pages.
          </p>
        </>
      )}
    </div>
  );
}
