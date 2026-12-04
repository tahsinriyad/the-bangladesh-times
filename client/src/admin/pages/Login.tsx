// Admin login: email + password, then a TOTP step when the server says
// one is required (requiresTotp). No password is ever logged or stored.

import { useState, type FormEvent, type ReactNode } from "react";
import {
  adminApi,
  setAdminToken,
  type AdminUser,
} from "../adminApi";
import type { TFn } from "../components/lang";
import { ErrorBox, PrimaryButton, TextField } from "../components/ui";

export interface LoginProps {
  t: TFn;
  onLoggedIn: (token: string, user: AdminUser) => void;
  /** TOTP is required: AdminApp keeps email+password (memory only) for the verify step. */
  onTotpRequired: (email: string, password: string) => void;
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

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    // The server looks the account up by email only (adminLogin takes
    // { email, password }); there is no username login.
    const trimmedEmail = email.trim();
    void adminApi
      .adminLogin({ email: trimmedEmail, password })
      .then((res) => {
        if (!res.ok || res.error) {
          setError(
            res.error === "account_suspended"
              ? t("accountSuspended")
              : res.error === "invalid_credentials"
                ? t("invalidCredentials")
                : t("loginFailed"),
          );
          return;
        }
        if (res.requiresTotp) {
          onTotpRequired(trimmedEmail, password);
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
        const message = err instanceof Error ? err.message : "";
        setError(
          /invalid_credentials/i.test(message)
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
        <PrimaryButton type="submit" disabled={busy} className="w-full">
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
