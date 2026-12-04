// Forgot / reset password: request a 6-digit reset code by email, then
// enter the code with a new password. When Resend is not configured the
// server returns a clear `not_configured` error and this page says so
// honestly instead of pretending a code was sent.

import { useState, type FormEvent } from "react";
import { adminApi } from "../adminApi";
import type { TFn } from "../components/lang";
import { ErrorBox, GhostButton, PrimaryButton, TextField } from "../components/ui";
import { AuthShell } from "./Login";

export interface ForgotProps {
  t: TFn;
  onBackToLogin: () => void;
}

export default function Forgot({ t, onBackToLogin }: ForgotProps) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [step, setStep] = useState<"request" | "reset" | "done">("request");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const requestCode = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    void adminApi
      .adminForgotPassword({ email: email.trim() })
      .then((res) => {
        // sent:false (unknown email) still shows the same message —
        // the action never reveals whether an address has an account.
        if (!res.ok) {
          setError(
            res.error === "not_configured"
              ? t("resetNotConfigured")
              : t("resetFailed"),
          );
          return;
        }
        setNotice(t("codeSent"));
        setStep("reset");
      })
      .catch((err: unknown) => {
        setError(
          err instanceof Error && /not_configured/i.test(err.message)
            ? t("resetNotConfigured")
            : t("resetFailed"),
        );
      })
      .finally(() => setBusy(false));
  };

  const resetPassword = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError(t("passwordTooShort"));
      return;
    }
    setBusy(true);
    void adminApi
      .adminResetPassword({
        email: email.trim(),
        code: code.trim(),
        newPassword,
      })
      .then((res) => {
        if (res.ok) {
          setStep("done");
        } else {
          setError(t("resetFailed"));
        }
      })
      .catch(() => setError(t("resetFailed")))
      .finally(() => setBusy(false));
  };

  if (step === "done") {
    return (
      <AuthShell t={t} title={t("forgotTitle")} subtitle="">
        <p className="mb-4 text-sm text-[var(--text)]">
          {t("passwordResetDone")}
        </p>
        <PrimaryButton onClick={onBackToLogin} className="w-full">
          {t("backToLogin")}
        </PrimaryButton>
      </AuthShell>
    );
  }

  return (
    <AuthShell t={t} title={t("forgotTitle")} subtitle={t("forgotSubtitle")}>
      {step === "request" ? (
        <form onSubmit={requestCode} className="space-y-4">
          <TextField
            label={t("email")}
            type="email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            required
          />
          {notice ? (
            <p className="rounded-xl bg-[#09522014] px-4 py-3 text-sm font-semibold text-[var(--accent-2)]">
              {notice}
            </p>
          ) : null}
          {error ? <ErrorBox message={error} /> : null}
          <PrimaryButton type="submit" disabled={busy} className="w-full">
            {busy ? t("sendingCode") : t("sendCodeButton")}
          </PrimaryButton>
        </form>
      ) : (
        <form onSubmit={resetPassword} className="space-y-4">
          {notice ? (
            <p className="rounded-xl bg-[#09522014] px-4 py-3 text-sm font-semibold text-[var(--accent-2)]">
              {notice}
            </p>
          ) : null}
          <TextField
            label={t("resetCode")}
            value={code}
            onChange={setCode}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
          />
          <TextField
            label={t("newPassword")}
            type="password"
            value={newPassword}
            onChange={setNewPassword}
            autoComplete="new-password"
            required
          />
          {error ? <ErrorBox message={error} /> : null}
          <PrimaryButton type="submit" disabled={busy} className="w-full">
            {busy ? t("resettingPassword") : t("resetPasswordButton")}
          </PrimaryButton>
        </form>
      )}
      <GhostButton onClick={onBackToLogin} className="mt-4 w-full">
        {t("backToLogin")}
      </GhostButton>
    </AuthShell>
  );
}
