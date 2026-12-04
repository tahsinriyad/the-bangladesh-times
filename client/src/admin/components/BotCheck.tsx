// The site's own bot/robot check, shown on the admin login, TOTP
// and first-time setup pages. No third-party widget, no paid key.
//
// Flow: on mount (and whenever `refreshKey` changes) it asks the
// server for a fresh challenge (adminBotChallenge) — a small
// arithmetic question plus a single-use token. The human ticks the
// "I'm not a robot" checkbox, which reveals the question, and types
// the answer. The parent only gets `{ token, answer }` once the box
// is ticked AND an answer is typed; the login/setup submit stays
// disabled until then. The server still verifies the token + answer
// itself (single-use, 10-minute expiry) — this component is only
// the human-facing half, never the enforcement.
//
// Works on phone and desktop: big tap targets, numeric keyboard for
// the answer, and a "new question" button if the question is hard
// to read or the challenge expired.

import { useCallback, useEffect, useRef, useState } from "react";
import { adminApi } from "../adminApi";
import type { TFn } from "./lang";

export interface BotCheckValue {
  token: string;
  answer: string;
}

export default function BotCheck({
  t,
  refreshKey,
  onChange,
}: {
  t: TFn;
  /** Bump to fetch a fresh challenge (e.g. after a failed submit —
   *  a challenge is single-use, so the old one is spent). */
  refreshKey: number;
  onChange: (value: BotCheckValue | null) => void;
}) {
  const [question, setQuestion] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const fetchChallenge = useCallback(() => {
    setLoading(true);
    setError(false);
    setChecked(false);
    setAnswer("");
    setQuestion(null);
    setToken(null);
    onChangeRef.current(null);
    void adminApi
      .adminBotChallenge({})
      .then((res) => {
        if (res.ok && res.challengeToken && res.question) {
          setToken(res.challengeToken);
          setQuestion(res.question);
        } else {
          setError(true);
        }
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    fetchChallenge();
  }, [fetchChallenge, refreshKey]);

  // Report the completed check to the parent; null until the box is
  // ticked and an answer is typed.
  useEffect(() => {
    if (checked && token && answer.trim().length > 0) {
      onChangeRef.current({ token, answer: answer.trim() });
    } else {
      onChangeRef.current(null);
    }
  }, [checked, token, answer]);

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-3">
      <label className="flex cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          checked={checked}
          disabled={loading || error || !token}
          onChange={(e) => setChecked(e.target.checked)}
          className="h-5 w-5 shrink-0 accent-[#095220]"
          aria-label={t("botCheckLabel")}
        />
        <span className="text-sm font-bold text-[var(--text)]">
          {t("botCheckLabel")}
        </span>
        {loading ? (
          <span className="ml-auto text-xs text-[var(--dim)]">
            {t("botCheckLoading")}
          </span>
        ) : null}
      </label>

      {error ? (
        <div className="mt-3">
          <p className="text-sm text-[#8f0609] dark:text-[#fda4a7]">
            {t("botCheckFailed")}
          </p>
          <button
            type="button"
            onClick={fetchChallenge}
            className="mt-2 text-sm font-semibold text-[var(--accent-2)] hover:underline"
          >
            {t("retry")}
          </button>
        </div>
      ) : null}

      {checked && question ? (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-[var(--dim)]">{t("botCheckHint")}</p>
          <div className="flex items-center gap-2">
            <label className="min-w-0 flex-1">
              <span className="mb-1 block text-sm font-semibold text-[var(--text)]">
                {question}
              </span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={answer}
                onChange={(e) =>
                  setAnswer(e.target.value.replace(/[^0-9-]/g, ""))
                }
                placeholder={t("botCheckAnswerPlaceholder")}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] outline-none transition focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]"
              />
            </label>
            <button
              type="button"
              onClick={fetchChallenge}
              title={t("botCheckNewQuestion")}
              aria-label={t("botCheckNewQuestion")}
              className="mt-6 shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold text-[var(--text)] hover:border-[var(--accent-2)]"
            >
              ↻
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
