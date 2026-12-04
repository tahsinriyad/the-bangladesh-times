// Admin login: email + password, then a TOTP step when the server says
// one is required (requiresTotp). No password is ever logged or stored.

import { useState, type FormEvent, type ReactNode } from "react";
import {
  adminApi,
  setAdminToken,
  type AdminUser,
} from "../adminApi";
import type { TFn } from "../components/lang";
import BotCheck, { type BotCheckValue } from "../components/BotCheck";
import { ErrorBox, PrimaryButton, TextField } from "../components/ui";

export interface LoginProps {
  t: TFn;
  onLoggedIn: (token: string, user: AdminUser) => void;
  /** TOTP is required: AdminApp keeps email+password (memory only) for the verify step. `totpSetupRequired` is true when the account has no authenticator at all yet. */
  onTotpRequired: (
    email: string,
    password: string,
    totpSetupRequired?: boolean,
  ) => void;
  onForgotPassword: () => void;
}

function AuthShell({
  t,
  title,
  subtitle,
  children,
}: {
  t: TFn;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] px-4 py-8">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <p className="font-news text-3xl leading-tight font-bold text-[#095220] dark:text-[#2f9e5f]">
            {t("appName")}
          </p>
          <p className="mt-1 text-sm font-semibold text-[var(--dim)]">
            {t("appTagline")}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
          <h1 className="text-lg font-bold text-[var(--text)]">{title}</h1>
          <p className="mt-1 mb-5 text-sm text-[var(--dim)]">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  );
}

export { AuthShell };

export default function Login({
  t,
  onLoggedIn,
  onTotpRequired,
  onForgotPassword,
}: LoginProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The site's own bot check (BotCheck): the server only accepts a
  // login carrying a passed challenge. A challenge is single-use, so
  // every submit — success or failure — spends it and fetches a
  // fresh one via botKey.
  const [bot, setBot] = useState<BotCheckValue | null>(null);
  const [botKey, setBotKey] = useState(0);

  const errorFor = (code: string | null | undefined): string => {
    if (code === "too_many_attempts") return t("tooManyAttempts");
    if (code === "bot_check_failed") return t("botCheckFailed");
    if (code === "account_suspended") return t("accountSuspended");
    if (code === "invalid_credentials") return t("invalidCredentials");
    return t("loginFailed");
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!bot) {
      setError(t("botCheckIncomplete"));
      return;
    }
    setBusy(true);
    // The server looks the account up by email only (adminLogin takes
    // { email, password }); there is no username login.
    const trimmedEmail = email.trim();
    void adminApi
      .adminLogin({
        email: trimmedEmail,
        password,
        botChallengeToken: bot.token,
        botChallengeAnswer: bot.answer,
      })
      .then((res) => {
        // The spent challenge is gone either way — fetch a fresh one.
        setBotKey((k) => k + 1);
        if (!res.ok || res.error) {
          setError(errorFor(res.error));
          return;
        }
        if (res.requiresTotp) {
          onTotpRequired(trimmedEmail, password, res.requiresTotpSetup);
          return;
        }
        if (res.token && res.user) {
          setAdminToken(res.token);
          onLoggedIn(res.token, res.user);
        } else {
          setError(t("loginFailed"));
        }
      })
      .catch((err: unknown) => {
        // The proxy throws the server's error string when ok is false.
        setBotKey((k) => k + 1);
        const message = err instanceof Error ? err.message : "";
        setError(
          /too_many_attempts/i.test(message)
            ? t("tooManyAttempts")
            : /bot_check_failed/i.test(message)
              ? t("botCheckFailed")
              : /invalid_credentials/i.test(message)
                ? t("invalidCredentials")
                : /account_suspended/i.test(message)
                  ? t("accountSuspended")
                  : t("loginFailed"),
        );
      })
      .finally(() => setBusy(false));
  };

  return (
    <AuthShell t={t} title={t("loginTitle")} subtitle={t("loginSubtitle")}>
      <form onSubmit={submit} className="space-y-4">
        <TextField
          label={t("email")}
          type="email"
          value={email}
          onChange={setEmail}
          autoComplete="username"
          required
        />
        <TextField
          label={t("password")}
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          required
        />
        {error ? <ErrorBox message={error} /> : null}
        <BotCheck t={t} refreshKey={botKey} onChange={setBot} />
        <PrimaryButton
          type="submit"
          disabled={busy || !bot}
          className="w-full"
        >
          {busy ? t("loggingIn") : t("loginButton")}
        </PrimaryButton>
      </form>
      <button
        type="button"
        onClick={onForgotPassword}
        className="mt-4 w-full text-center text-sm font-semibold text-[var(--accent-2)] hover:underline"
      >
        {t("forgotPassword")}
      </button>
    </AuthShell>
  );
}
