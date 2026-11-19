"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { KeyRound } from "lucide-react";
import { changePasswordAction, type AuthFormState } from "@/lib/auth/actions";
import { Field, FormBanner, a11yProps, fieldClass } from "@/components/form-fields";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/password-policy";

const initial: AuthFormState = { status: "idle" };

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-5 py-3 font-semibold text-white transition-colors hover:bg-brand-800 disabled:opacity-60"
    >
      <KeyRound className="size-5" aria-hidden />
      {pending ? "Saving…" : "Change password"}
    </button>
  );
}

export function ChangePasswordForm() {
  const [state, action] = useActionState(changePasswordAction, initial);

  return (
    <form action={action} className="space-y-5" noValidate>
      {state.status === "error" && state.message ? (
        <FormBanner status="error" message={state.message} />
      ) : null}

      <Field label="Current password" name="current" error={state.errors?.current} required>
        <input
          {...a11yProps("current", state.errors?.current)}
          type="password"
          autoComplete="current-password"
          required
          className={fieldClass(Boolean(state.errors?.current))}
        />
      </Field>

      <Field
        label="New password"
        name="next-password"
        error={state.errors?.["next-password"]}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters. A short phrase of a few unrelated words is both stronger and easier to remember than a word with symbols in it.`}
        required
      >
        <input
          {...a11yProps("next-password", state.errors?.["next-password"])}
          type="password"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          className={fieldClass(Boolean(state.errors?.["next-password"]))}
        />
      </Field>

      <Field
        label="New password again"
        name="confirm"
        error={state.errors?.confirm}
        required
      >
        <input
          {...a11yProps("confirm", state.errors?.confirm)}
          type="password"
          autoComplete="new-password"
          required
          className={fieldClass(Boolean(state.errors?.confirm))}
        />
      </Field>

      <SubmitButton />

      <p className="text-sm leading-relaxed text-ink-500">
        Changing your password signs you out everywhere else.
      </p>
    </form>
  );
}
