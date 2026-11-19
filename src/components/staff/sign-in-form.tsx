"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { LogIn } from "lucide-react";
import { signInAction, type AuthFormState } from "@/lib/auth/actions";
import { Field, FormBanner, a11yProps, fieldClass } from "@/components/form-fields";

const initial: AuthFormState = { status: "idle" };

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-5 py-3 font-semibold text-white transition-colors hover:bg-brand-800 disabled:opacity-60"
    >
      <LogIn className="size-5" aria-hidden />
      {pending ? "Signing in…" : "Sign in"}
    </button>
  );
}

export function SignInForm({ next }: { next?: string }) {
  const [state, action] = useActionState(signInAction, initial);

  return (
    <form action={action} className="space-y-5" noValidate>
      {state.status === "error" && state.message ? (
        <FormBanner status="error" message={state.message} />
      ) : null}

      <input type="hidden" name="next" value={next ?? ""} />

      <Field label="Email address" name="email" required>
        <input
          {...a11yProps("email")}
          type="email"
          autoComplete="username"
          autoFocus
          required
          defaultValue={state.values?.email ?? ""}
          className={fieldClass()}
        />
      </Field>

      <Field label="Password" name="password" required>
        <input
          {...a11yProps("password")}
          type="password"
          autoComplete="current-password"
          required
          className={fieldClass()}
        />
      </Field>

      <SubmitButton />

      <p className="text-sm leading-relaxed text-ink-500">
        Forgotten your password? There is no self-service reset — ask an
        administrator to issue you a new one. That is deliberate: a reset link
        sent to an email account is a way into every patient record here.
      </p>
    </form>
  );
}
