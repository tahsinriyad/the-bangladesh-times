// First-admin setup: shown only when adminSetupStatus says setup is
// not complete (AdminApp gates it, and this page re-checks on mount).
// On success the TOTP secret, otpauth URL and recovery codes are shown
// ONCE. The setup response also carries a session token, which the
// wizard uses to enable TOTP: the admin adds the secret to their
// authenticator app and confirms with a code (adminEnableTotp). Until
// that step succeeds TOTP stays off — the page says so and lets the
// admin continue to login anyway, where TOTP can be enabled later.

import { useEffect, useState, type FormEvent } from "react";
import { adminApi } from "../adminApi";
import type { TFn } from "../components/lang";
import BotCheck, { type BotCheckValue } from "../components/BotCheck";
import {
  CopyField,
  ErrorBox,
  GhostButton,
  PrimaryButton,
  Spinner,
  TextField,
} from "../components/ui";
import { AuthShell } from "./Login";

export interface SetupProps {
  t: TFn;
  onDone: () => void;
}

interface SetupResult {
  token: string;
  totpSecret: string;
  otpauthUrl: string;
  recoveryCodes: string[];
}

export default function Setup({ t, onDone }: SetupProps) {
  const [checking, setChecking] = useState(true);
  const [alreadyDone, setAlreadyDone] = useState(false);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The site's own bot check (BotCheck): the server only accepts a
  // setup carrying a passed challenge. Single-use, so every submit
  // spends it and fetches a fresh one via botKey.
  const [bot, setBot] = useState<BotCheckValue | null>(null);
  const [botKey, setBotKey] = useState(0);
  const [result, setResult] = useState<SetupResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [enableCode, setEnableCode] = useState("");
  const [enabling, setEnabling] = useState(false);
  const [totpOn, setTotpOn] = useState(false);
  const [enableError, setEnableError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void adminApi
      .adminSetupStatus({})
      .then((res) => {
        if (!cancelled) {
          setAlreadyDone(res.setupComplete);
          setChecking(false);
        }
      })
      .catch(() => {
        // If the status check itself fails, still let the user try the
        // form — the server will reject a duplicate setup honestly.
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError(t("passwordMismatch"));
      return;
    }
    if (password.length < 8) {
      setError(t("passwordTooShort"));
      return;
    }
    if (!bot) {
      setError(t("botCheckIncomplete"));
      return;
    }
    setBusy(true);
    void adminApi
      .adminSetup({
        email: email.trim(),
        username: username.trim(),
        name: name.trim(),
        password,
        botChallengeToken: bot.token,
        botChallengeAnswer: bot.answer,
      })
      .then((res) => {
        setBotKey((k) => k + 1);
        if (!res.ok || !res.token || !res.totpSecret || !res.otpauthUrl) {
          setError(
            res.error === "too_many_attempts"
              ? t("tooManyAttempts")
              : res.error === "bot_check_failed"
                ? t("botCheckFailed")
                : (res.error ?? t("loginFailed")),
          );
          return;
        }
        setResult({
          token: res.token,
          totpSecret: res.totpSecret,
          otpauthUrl: res.otpauthUrl,
          recoveryCodes: res.recoveryCodes,
        });
      })
      .catch((err: unknown) => {
        setBotKey((k) => k + 1);
        // A duplicate setup throws "setup_already_complete" — show the
        // already-done screen instead of a bare error.
        if (
          err instanceof Error &&
          /setup_already_complete/i.test(err.message)
        ) {
          setAlreadyDone(true);
          return;
        }
        setError(
          err instanceof Error && /too_many_attempts/i.test(err.message)
            ? t("tooManyAttempts")
            : err instanceof Error && /bot_check_failed/i.test(err.message)
              ? t("botCheckFailed")
              : err instanceof Error
                ? err.message
                : t("loginFailed"),
        );
      })
      .finally(() => setBusy(false));
  };

  const enableTotp = (e: FormEvent) => {
    e.preventDefault();
    if (!result) return;
    setEnableError(null);
    setEnabling(true);
    void adminApi
      .adminEnableTotp({ token: result.token, code: enableCode.trim() })
      .then((res) => {
        if (res.ok) {
          setTotpOn(true);
        } else {
          setEnableError(t("totpEnableFailed"));
        }
      })
      .catch(() => setEnableError(t("totpEnableFailed")))
      .finally(() => setEnabling(false));
  };

  if (checking) {
    return (
      <AuthShell t={t} title={t("setupTitle")} subtitle={t("setupSubtitle")}>
        <Spinner label={t("loading")} />
      </AuthShell>
    );
  }

  if (alreadyDone) {
    return (
      <AuthShell t={t} title={t("setupDoneTitle")} subtitle="">
        <p className="mb-4 text-sm text-[var(--text)]">{t("setupDoneBody")}</p>
        <PrimaryButton onClick={onDone} className="w-full">
          {t("continueToLogin")}
        </PrimaryButton>
      </AuthShell>
    );
  }

  if (result) {
    return (
      <AuthShell t={t} title={t("saveTheseTitle")} subtitle={t("saveTheseBody")}>
        <div className="space-y-4">
          <CopyField
            label={t("totpSecret")}
            value={result.totpSecret}
            copyLabel={t("copy")}
            copiedLabel={t("copied")}
          />
          <CopyField
            label={t("otpauthUrl")}
            value={result.otpauthUrl}
            copyLabel={t("copy")}
            copiedLabel={t("copied")}
          />
          <div>
            <p className="mb-1 text-sm font-semibold text-[var(--text)]">
              {t("recoveryCodes")}
            </p>
            <ul className="space-y-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
              {result.recoveryCodes.map((code) => (
                <li
                  key={code}
                  className="font-mono text-sm text-[var(--text)]"
                >
                  {code}
                </li>
              ))}
            </ul>
          </div>
          {/* Enable TOTP now: the secret is stored but not enforced
              until a code verifies against it. */}
          {totpOn ? (
            <p className="rounded-xl bg-[#09522014] px-4 py-3 text-sm font-semibold text-[var(--accent-2)]">
              {t("totpEnabled")}
            </p>
          ) : (
            <form onSubmit={enableTotp} className="space-y-2">
              <TextField
                label={t("totpCode")}
                value={enableCode}
                onChange={setEnableCode}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
              />
              {enableError ? <ErrorBox message={enableError} /> : null}
              <PrimaryButton
                type="submit"
                disabled={enabling}
                className="w-full"
              >
                {enabling ? t("enablingTotp") : t("enableTotp")}
              </PrimaryButton>
            </form>
          )}
          <label className="flex items-start gap-2 text-sm font-semibold text-[var(--text)]">
            <input
              type="checkbox"
              checked={saved}
              onChange={(e) => setSaved(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#095220]"
            />
            {t("savedConfirm")}
          </label>
          <PrimaryButton
            onClick={onDone}
            disabled={!saved}
            className="w-full"
          >
            {t("continueToLogin")}
          </PrimaryButton>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell t={t} title={t("setupTitle")} subtitle={t("setupSubtitle")}>
      <form onSubmit={submit} className="space-y-4">
        <TextField
          label={t("fullName")}
          value={name}
          onChange={setName}
          autoComplete="name"
          required
        />
        <TextField
          label={t("username")}
          value={username}
          onChange={setUsername}
          autoComplete="username"
          required
        />
        <TextField
          label={t("email")}
          type="email"
          value={email}
          onChange={setEmail}
          autoComplete="email"
          required
        />
        <TextField
          label={t("password")}
          type="password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          required
        />
        <TextField
          label={t("confirmPassword")}
          type="password"
          value={confirm}
          onChange={setConfirm}
          autoComplete="new-password"
          required
        />
        {error ? <ErrorBox message={error} /> : null}
        <BotCheck t={t} refreshKey={botKey} onChange={setBot} />
        <PrimaryButton
          type="submit"
          disabled={busy || !bot}
          className="w-full"
        >
          {busy ? t("creatingAdmin") : t("createAdminButton")}
        </PrimaryButton>
        <GhostButton onClick={onDone} className="w-full">
          {t("backToLogin")}
        </GhostButton>
      </form>
    </AuthShell>
  );
}
