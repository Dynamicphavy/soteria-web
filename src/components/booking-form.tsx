"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { CalendarCheck, Loader2 } from "lucide-react";
import { submitBooking, type FormState } from "@/lib/actions";
import { services } from "@/lib/site-config";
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
      className={buttonClass({ variant: "accent", size: "lg", className: "w-full" })}
    >
      {pending ? (
        <>
          <Loader2 className="size-5 animate-spin" aria-hidden />
          Sending your request…
        </>
      ) : (
        <>
          <CalendarCheck className="size-5" aria-hidden />
          Request this appointment
        </>
      )}
    </button>
  );
}

export function BookingForm({ defaultService }: { defaultService?: string }) {
  const [state, formAction] = useActionState(submitBooking, initial);

  if (state.status === "success") {
    return <FormBanner status="success" message={state.message!} />;
  }

  const v = state.values ?? {};
  const e = state.errors ?? {};
  const today = new Date().toISOString().split("T")[0];

  return (
    <form action={formAction} noValidate className="space-y-6">
      {state.status === "error" && state.message ? (
        <FormBanner status="error" message={state.message} />
      ) : null}

      <Honeypot />

      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Full name" name="name" error={e.name} required>
          <input
            {...a11yProps("name", e.name)}
            type="text"
            autoComplete="name"
            defaultValue={v.name}
            placeholder="e.g. Adebayo Williams"
            className={fieldClass(!!e.name)}
          />
        </Field>

        <Field
          label="Phone number"
          name="phone"
          error={e.phone}
          hint="We will call you on this number to confirm."
          required
        >
          <input
            {...a11yProps("phone", e.phone, "phone")}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            defaultValue={v.phone}
            placeholder="080 3394 1875"
            className={fieldClass(!!e.phone)}
          />
        </Field>
      </div>

      <Field label="Email address" name="email" error={e.email}>
        <input
          {...a11yProps("email", e.email)}
          type="email"
          autoComplete="email"
          defaultValue={v.email}
          placeholder="you@example.com"
          className={fieldClass(!!e.email)}
        />
      </Field>

      <Field
        label="Which scan do you need?"
        name="service"
        error={e.service}
        hint="Not sure? Choose the closest one and tell us in the notes — or send us your referral on WhatsApp."
        required
      >
        <select
          {...a11yProps("service", e.service, "service")}
          defaultValue={v.service || defaultService || ""}
          className={fieldClass(!!e.service)}
        >
          <option value="" disabled>
            Choose a scan…
          </option>
          {services.map((s) => (
            <option key={s.slug} value={s.slug}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>

      <Field
        label="Referring doctor"
        name="referrer"
        hint="If a doctor sent you, their name helps us prepare."
      >
        <input
          {...a11yProps("referrer", undefined, "referrer")}
          type="text"
          defaultValue={v.referrer}
          placeholder="e.g. Dr Okonkwo, Osogbo General"
          className={fieldClass(false)}
        />
      </Field>

      <div className="grid gap-6 sm:grid-cols-2">
        <Field
          label="Preferred date"
          name="date"
          error={e.date}
          hint="We are closed on Sundays."
          required
        >
          <input
            {...a11yProps("date", e.date, "date")}
            type="date"
            min={today}
            defaultValue={v.date}
            className={fieldClass(!!e.date)}
          />
        </Field>

        <Field label="Preferred time" name="time" error={e.time}>
          <input
            {...a11yProps("time", e.time)}
            type="time"
            defaultValue={v.time}
            className={fieldClass(!!e.time)}
          />
        </Field>
      </div>

      <Field
        label="Anything we should know?"
        name="notes"
        hint="Previous scans, allergies, implants, pregnancy, or if this is urgent."
      >
        <textarea
          {...a11yProps("notes", undefined, "notes")}
          rows={4}
          defaultValue={v.notes}
          placeholder="Optional, but helpful."
          className={fieldClass(false)}
        />
      </Field>

      <div>
        <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-ink-700">
          <input
            type="checkbox"
            name="consent"
            value="yes"
            className="mt-0.5 size-5 shrink-0 rounded border-ink-400 accent-brand-700"
            aria-describedby={e.consent ? "consent-error" : undefined}
            aria-invalid={e.consent ? true : undefined}
          />
          <span>
            I agree that Soteria Radiodiagnostics may contact me by phone,
            WhatsApp or email about this appointment.
            <span className="ml-1 text-accent-600" aria-hidden>
              *
            </span>
          </span>
        </label>
        {e.consent ? (
          <p
            id="consent-error"
            className="mt-1.5 text-sm font-medium text-accent-700"
          >
            {e.consent}
          </p>
        ) : null}
      </div>

      <SubmitButton />

      <p className="text-sm leading-relaxed text-ink-500">
        This is a request, not a confirmed booking — we will call you to confirm
        the time and tell you how to prepare. For anything urgent, please phone
        us rather than use this form.
      </p>
    </form>
  );
}
