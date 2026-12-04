// Forgot / reset password: request a 6-digit reset code by email, then
// enter the code with a new password. The server answers the request
// step with the SAME generic message for every email — known, unknown
// or suspended — so nothing here can reveal whether an address has an
// admin account. Both steps carry the site's own bot/robot check.

import { useState, type FormEvent } from "react";
import { adminApi } from "../adminApi";
import type { TFn } from "../components/lang";
import BotCheck, { type BotCheckValue } from "../components/BotCheck";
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
  // Each step needs its own single-use bot challenge.
  const [bot, setBot] = useState<BotCheckValue | null>(null);
  const [botKey, setBotKey] = useState(0);
  const [resetBot, setResetBot] = useState<BotCheckValue | null>(null);
  const [resetBotKey, setResetBotKey] = useState(0);

  const requestCode = (e: FormEvent) => {
    e.preventDefault();
    if (!bot) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    void adminApi
      .adminForgotPassword({
        email: email.trim(),
        botChallengeToken: bot.token,
        botChallengeAnswer: bot.answer,
      })
      .then((res) => {
        // The server's answer is identical for every email, so this
        // message is shown whether or not the address has an account.
        if (!res.ok) {
          setError(
            res.error === "too_many_attempts"
              ? t("tooManyAttempts")
              : res.error === "bot_check_failed"
                ? t("botCheckFailed")
                : t("resetFailed"),
          );
          // The spent challenge is gone either way — fetch a fresh one.
          setBotKey((k) => k + 1);
          return;
        }
        setNotice(t("codeSent"));
        setStep("reset");
      })
      .catch((err: unknown) => {
        setError(
          err instanceof Error && /too_many_attempts/i.test(err.message)
            ? t("tooManyAttempts")
            : t("resetFailed"),
        );
        setBotKey((k) => k + 1);
      })
      .finally(() => setBusy(false));
  };

  const resetPassword = (e: FormEvent) => {
    e.preventDefault();
    if (!resetBot) return;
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
        botChallengeToken: resetBot.token,
        botChallengeAnswer: resetBot.answer,
      })
      .then((res) => {
        if (res.ok) {
          setStep("done");
        } else {
          // One generic error for every failure — the server never
          // says whether the email or the code was the problem.
          setError(t("resetFailed"));
          setResetBotKey((k) => k + 1);
        }
      })
      .catch(() => {
        setError(t("resetFailed"));
        setResetBotKey((k) => k + 1);
      })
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
          <BotCheck t={t} refreshKey={botKey} onChange={setBot} />
          <PrimaryButton type="submit" disabled={busy || !bot} className="w-full">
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
          <BotCheck t={t} refreshKey={resetBotKey} onChange={setResetBot} />
          <PrimaryButton type="submit" disabled={busy || !resetBot} className="w-full">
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
