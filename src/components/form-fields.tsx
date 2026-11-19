"use client";

import { AlertCircle, CheckCircle2 } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./ui";

const controlBase =
  "w-full rounded-lg border bg-white px-4 py-3 text-base text-ink-900 placeholder:text-ink-400 transition-colors focus:border-brand-500 focus:outline-none";

export function fieldClass(hasError?: boolean) {
  return cn(
    controlBase,
    hasError
      ? "border-accent-500 bg-accent-500/[0.03]"
      : "border-ink-300 hover:border-ink-400",
  );
}

export function Field({
  label,
  name,
  error,
  hint,
  required,
  children,
}: {
  label: string;
  name: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
}) {
  const hintId = hint ? `${name}-hint` : undefined;
  const errorId = error ? `${name}-error` : undefined;

  return (
    <div>
      <label
        htmlFor={name}
        className="mb-1.5 block text-sm font-semibold text-ink-800"
      >
        {label}
        {required ? (
          <span className="ml-1 text-accent-600" aria-hidden>
            *
          </span>
        ) : (
          <span className="ml-1.5 font-normal text-ink-400">(optional)</span>
        )}
      </label>

      {hint ? (
        <p id={hintId} className="mb-2 text-sm text-ink-500">
          {hint}
        </p>
      ) : null}

      {children}

      {error ? (
        <p
          id={errorId}
          className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-accent-700"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Attributes every control needs so screen readers announce its state. */
export function a11yProps(name: string, error?: string, hint?: string) {
  const described = [hint && `${name}-hint`, error && `${name}-error`]
    .filter(Boolean)
    .join(" ");
  return {
    id: name,
    name,
    "aria-invalid": error ? (true as const) : undefined,
    "aria-describedby": described || undefined,
  };
}

export function FormBanner({
  status,
  message,
}: {
  status: "success" | "error";
  message: string;
}) {
  const success = status === "success";
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-start gap-3 rounded-card border p-5",
        success
          ? "border-emerald-300 bg-emerald-50 text-emerald-900"
          : "border-accent-400 bg-accent-500/5 text-accent-700",
      )}
    >
      {success ? (
        <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden />
      ) : (
        <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden />
      )}
      <p className="leading-relaxed font-medium">{message}</p>
    </div>
  );
}

/** Honeypot. Hidden from people, tempting to bots. */
export function Honeypot() {
  return (
    <div aria-hidden className="absolute left-[-9999px] h-px w-px overflow-hidden">
      <label htmlFor="company">Company (leave blank)</label>
      <input
        id="company"
        name="company"
        type="text"
        tabIndex={-1}
        autoComplete="off"
      />
    </div>
  );
}
