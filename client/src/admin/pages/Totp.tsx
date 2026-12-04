// TOTP step: after login says a second factor is required, the user
// enters the 6-digit authenticator code (or a recovery code — the
// server accepts either in the same field and consumes a used recovery
// code). adminVerifyTotp re-checks the password, so the email and
// password from the login step travel with this page (in memory only,
// never in localStorage or a URL).

import { useState, type FormEvent } from "react";
import {
  adminApi,
  setAdminToken,
  type AdminUser,
} from "../adminApi";
import type { TFn } from "../components/lang";
import BotCheck, { type BotCheckValue } from "../components/BotCheck";
import { ErrorBox, GhostButton, PrimaryButton, TextField } from "../components/ui";
import { AuthShell } from "./Login";

export interface TotpProps {
  t: TFn;
  email: string;
  password: string;
  onLoggedIn: (token: string, user: AdminUser) => void;
  onBack: () => void;
}

export default function Totp({
  t,
  email,
  password,
  onLoggedIn,
  onBack,
}: TotpProps) {
  const [code, setCode] = useState("");
  const [isRecovery, setIsRecovery] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The TOTP step re-checks the password, so it is a second login
  // attempt: it needs its own fresh bot challenge (BotCheck).
  // Single-use, so every submit spends it and fetches a fresh one.
  const [bot, setBot] = useState<BotCheckValue | null>(null);
  const [botKey, setBotKey] = useState(0);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!bot) {
      setError(t("botCheckIncomplete"));
      return;
    }
    setBusy(true);
    void adminApi
      .adminVerifyTotp({
        email,
        password,
        code: code.trim(),
        botChallengeToken: bot.token,
        botChallengeAnswer: bot.answer,
      })
      .then((res) => {
        setBotKey((k) => k + 1);
        if (!res.ok || !res.token || !res.user) {
          setError(
            res.error === "too_many_attempts"
              ? t("tooManyAttempts")
              : res.error === "bot_check_failed"
                ? t("botCheckFailed")
                : t("invalidCode"),
          );
          return;
        }
        setAdminToken(res.token);
        onLoggedIn(res.token, res.user);
      })
      .catch((err: unknown) => {
        setBotKey((k) => k + 1);
        const message = err instanceof Error ? err.message : "";
        setError(
          /too_many_attempts/i.test(message)
            ? t("tooManyAttempts")
            : /bot_check_failed/i.test(message)
              ? t("botCheckFailed")
              : t("invalidCode"),
        );
      })
      .finally(() => setBusy(false));
  };

  return (
    <AuthShell t={t} title={t("totpTitle")} subtitle={t("totpSubtitle")}>
      <form onSubmit={submit} className="space-y-4">
        <TextField
          label={t("totpCode")}
          value={code}
          onChange={setCode}
          inputMode="numeric"
          autoComplete="one-time-code"
          // Recovery codes are "XXXX-XXXX" (9 chars, hyphen optional —
          // the server strips hyphens before hashing).
          maxLength={isRecovery ? 9 : 6}
          required
        />
        <button
          type="button"
          onClick={() => {
            setIsRecovery((v) => !v);
            setCode("");
          }}
          className="text-sm font-semibold text-[var(--accent-2)] hover:underline"
        >
          {t("useRecoveryCode")}
        </button>
        {error ? <ErrorBox message={error} /> : null}
        <BotCheck t={t} refreshKey={botKey} onChange={setBot} />
        <PrimaryButton
          type="submit"
          disabled={busy || !bot}
          className="w-full"
        >
          {busy ? t("verifying") : t("verifyButton")}
        </PrimaryButton>
        <GhostButton onClick={onBack} className="w-full">
          {t("backToLogin")}
        </GhostButton>
      </form>
    </AuthShell>
  );
}
