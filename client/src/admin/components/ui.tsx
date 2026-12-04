// Shared admin UI bits. Styles reuse the portal's Tailwind classes and
// CSS variables (theme.css): --bg, --surface, --text, --dim, --border,
// --accent (red #dd080c), --accent-2 (green #095220).

import { useState, type ReactNode } from "react";

/* ---------------------------------- card --------------------------------- */

export function Card({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[0_1px_2px_rgba(0,0,0,0.06)] ${className}`}
    >
      {title ? (
        <header className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--text)]">{title}</h2>
            {subtitle ? (
              <p className="mt-0.5 text-xs text-[var(--dim)]">{subtitle}</p>
            ) : null}
          </div>
          {action}
        </header>
      ) : null}
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

/* -------------------------------- stat card ------------------------------ */

export function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: number | string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
      <p className="text-xs font-semibold tracking-wide text-[var(--dim)] uppercase">
        {label}
      </p>
      <p className="mt-1 text-2xl font-bold text-[var(--text)] tabular-nums">
        {typeof value === "number" ? value.toLocaleString("en-US") : value}
      </p>
      {hint ? (
        <p className="mt-0.5 text-xs text-[var(--dim)]">{hint}</p>
      ) : null}
    </div>
  );
}

/* --------------------------------- inputs -------------------------------- */

export function TextField({
  label,
  type = "text",
  value,
  onChange,
  placeholder,
  autoComplete,
  required,
  inputMode,
  maxLength,
}: {
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  inputMode?: "text" | "numeric" | "email";
  maxLength?: number;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-[var(--text)]">
        {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        inputMode={inputMode}
        maxLength={maxLength}
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none transition focus:border-[var(--accent-2)] focus:ring-2 focus:ring-[#09522033]"
      />
    </label>
  );
}

export function PrimaryButton({
  children,
  onClick,
  type = "button",
  disabled,
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[#095220] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#0a6b2a] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

export function GhostButton({
  children,
  onClick,
  type = "button",
  disabled,
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--text)] transition hover:border-[var(--accent-2)] hover:text-[var(--accent-2)] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

/* --------------------------------- states -------------------------------- */

export function Spinner({ label }: { label: string }) {
  return (
    <p role="status" className="py-8 text-center text-sm text-[var(--dim)]">
      {label}
    </p>
  );
}

export function ErrorBox({
  message,
  onRetry,
  retryLabel,
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-[#dd080c55] bg-[#fdecec] px-4 py-3 text-sm text-[#8f0609] dark:bg-[#2e1416] dark:text-[#fda4a7]"
    >
      <p>{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 font-bold underline"
        >
          {retryLabel ?? "Retry"}
        </button>
      ) : null}
    </div>
  );
}

/* ------------------------------ copyable field --------------------------- */

export function CopyField({
  label,
  value,
  copyLabel,
  copiedLabel,
}: {
  label: string;
  value: string;
  copyLabel: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable: the value is still visible to copy by hand */
    }
  };
  return (
    <div>
      <p className="mb-1 text-sm font-semibold text-[var(--text)]">{label}</p>
      <div className="flex items-stretch gap-2">
        <code className="min-w-0 flex-1 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs break-all text-[var(--text)]">
          {value}
        </code>
        <GhostButton onClick={copy}>{copied ? copiedLabel : copyLabel}</GhostButton>
      </div>
    </div>
  );
}

/* Traffic chart lives in ./TrafficChart.tsx (worker B2) — Dashboard and
   the Traffic page import it from there, not from here. */
