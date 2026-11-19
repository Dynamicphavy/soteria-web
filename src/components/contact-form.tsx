"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2, Send } from "lucide-react";
import { submitContact, type FormState } from "@/lib/actions";
import { buttonClass } from "./ui";
import {
  Field,
  FormBanner,
  Honeypot,
  a11yProps,
  fieldClass,
} from "./form-fields";

const initial: FormState = { status: "idle" };

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={buttonClass({ variant: "primary", size: "lg" })}
    >
      {pending ? (
        <>
          <Loader2 className="size-5 animate-spin" aria-hidden />
          Sending…
        </>
      ) : (
        <>
          <Send className="size-5" aria-hidden />
          Send message
        </>
      )}
    </button>
  );
}

export function ContactForm() {
  const [state, formAction] = useActionState(submitContact, initial);

  if (state.status === "success") {
    return <FormBanner status="success" message={state.message!} />;
  }

  const v = state.values ?? {};
  const e = state.errors ?? {};

  return (
    <form action={formAction} noValidate className="space-y-6">
      {state.status === "error" && state.message ? (
        <FormBanner status="error" message={state.message} />
      ) : null}

      <Honeypot />

      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Your name" name="name" error={e.name} required>
          <input
            {...a11yProps("name", e.name)}
            type="text"
            autoComplete="name"
            defaultValue={v.name}
            className={fieldClass(!!e.name)}
          />
        </Field>

        <Field label="Email address" name="email" error={e.email} required>
          <input
            {...a11yProps("email", e.email)}
            type="email"
            autoComplete="email"
            defaultValue={v.email}
            className={fieldClass(!!e.email)}
          />
        </Field>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Phone number" name="phone" error={e.phone}>
          <input
            {...a11yProps("phone", e.phone)}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            defaultValue={v.phone}
            placeholder="080 3394 1875"
            className={fieldClass(!!e.phone)}
          />
        </Field>

        <Field label="Subject" name="subject" error={e.subject}>
          <input
            {...a11yProps("subject", e.subject)}
            type="text"
            defaultValue={v.subject}
            placeholder="e.g. Price for an abdominal ultrasound"
            className={fieldClass(!!e.subject)}
          />
        </Field>
      </div>

      <Field label="Your message" name="message" error={e.message} required>
        <textarea
          {...a11yProps("message", e.message)}
          rows={6}
          defaultValue={v.message}
          placeholder="How can we help?"
          className={fieldClass(!!e.message)}
        />
      </Field>

      <SubmitButton />

      <p className="text-sm leading-relaxed text-ink-500">
        Please do not send confidential medical details through this form. For
        anything urgent, call us directly.
      </p>
    </form>
  );
}
