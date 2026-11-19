"use server";

import { headers } from "next/headers";
import { services, site } from "./site-config";
import { validateBooking, validateContact } from "./validation";
import {
  recordAppointmentSubmission,
  recordContactSubmission,
  type RecordedSubmission,
} from "./db/submissions";

/**
 * Form handling.
 *
 * The old site's forms both posted to action="#" — i.e. they did nothing at
 * all, silently. Anything submitted was lost.
 *
 * These actions validate, rate-limit, then write to the database. The
 * database is the system of record: a submission is only treated as received
 * once it is stored, and staff read it in the portal. Email is a notification
 * that something arrived, nothing more — if it fails, nothing is lost.
 */

export type FormState = {
  status: "idle" | "success" | "error";
  message?: string;
  /** Field-level errors, keyed by input name. */
  errors?: Record<string, string>;
  /** Echoed back so the user never loses what they typed on a failed submit. */
  values?: Record<string, string>;
};

/* ------------------------------------------------------------------ */
/* Rate limiting — in-memory, per IP.                                  */
/* Fine for a single instance. Swap for Upstash/Redis if the site is   */
/* ever deployed to more than one region.                              */
/* ------------------------------------------------------------------ */

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, number[]>();

async function rateLimited() {
  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    h.get("x-real-ip") ??
    "unknown";

  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);

  // Opportunistic cleanup so the map cannot grow without bound.
  if (hits.size > 2000) {
    for (const [key, times] of hits) {
      if (times.every((t) => now - t >= WINDOW_MS)) hits.delete(key);
    }
  }

  return recent.length > MAX_PER_WINDOW;
}

/* ------------------------------------------------------------------ */
/* Form helpers                                                        */
/* ------------------------------------------------------------------ */

function str(data: FormData, key: string) {
  const v = data.get(key);
  return typeof v === "string" ? v.trim() : "";
}

function collect(data: FormData, keys: string[]) {
  return Object.fromEntries(keys.map((k) => [k, str(data, k)]));
}

/* ------------------------------------------------------------------ */
/* Notification                                                        */
/* ------------------------------------------------------------------ */

/**
 * Tells the centre that something arrived. Deliberately contains no patient
 * details — not in the subject line, not in the body.
 *
 * This is not squeamishness. Email is copied, forwarded, left open on shared
 * screens and retained on servers nobody at the clinic controls; the staff
 * portal has sign-in, roles and an audit trail. So the email carries a
 * pointer and the details stay behind the portal's access controls.
 *
 * Failure here is logged and swallowed. The submission is already saved, so
 * a mail outage must not show the patient an error or make them submit twice.
 */
async function notify(recorded: RecordedSubmission, source: string) {
  const portalUrl = process.env.STAFF_PORTAL_URL ?? `${site.url}/staff`;
  const link = `${portalUrl}/patients/${recorded.patientId}`;

  const subject = `New ${source} registration — Soteria website`;
  const text = [
    `A new ${source} submission has been recorded in the staff portal.`,
    "",
    `Open the record: ${link}`,
    "",
    recorded.patientCreated
      ? "This is a new patient record."
      : "This was added to an existing patient record.",
    recorded.duplicatesRaised > 0
      ? `${recorded.duplicatesRaised} possible duplicate record(s) need staff review.`
      : "",
    "",
    "Patient details are deliberately not included in this email. They are in",
    "the portal, behind sign-in.",
  ]
    .filter((line) => line !== "")
    .join("\n");

  if (!process.env.RESEND_API_KEY) {
    console.info(
      `[soteria] No mail transport configured; notification not sent. ` +
        `Submission ${recorded.submissionId} is saved in the database.`,
    );
    return;
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from:
          process.env.NOTIFY_FROM ??
          "Soteria website <website@theplacesoteria.org>",
        to: [process.env.NOTIFY_TO ?? site.email],
        subject,
        text,
      }),
    });

    if (!response.ok) {
      console.error(
        `[soteria] Notification for submission ${recorded.submissionId} ` +
          `failed: ${response.status}. The submission itself is saved.`,
      );
    }
  } catch (error) {
    console.error(
      `[soteria] Notification for submission ${recorded.submissionId} threw. ` +
        "The submission itself is saved.",
      error,
    );
  }
}

/** The message shown when the database write fails. Never swallow this. */
function storageFailure(values: Record<string, string>): FormState {
  return {
    status: "error",
    message:
      "Something went wrong at our end and your request was not saved. " +
      `Nothing has been lost from your side — please try again, or call us on ${site.phones[0].display}.`,
    values,
  };
}

/* ------------------------------------------------------------------ */
/* Booking                                                             */
/* ------------------------------------------------------------------ */

const BOOKING_FIELDS = [
  "name",
  "phone",
  "email",
  "service",
  "referrer",
  "date",
  "time",
  "notes",
];

export async function submitBooking(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  // Honeypot — a real user never fills a hidden field.
  if (str(data, "company")) {
    return { status: "success", message: "Thank you." };
  }

  const values = collect(data, BOOKING_FIELDS);
  const consent = Boolean(data.get("consent"));
  const errors = validateBooking(values, consent);

  if (Object.keys(errors).length > 0) {
    return {
      status: "error",
      message: "Please check the highlighted fields.",
      errors,
      values,
    };
  }

  if (await rateLimited()) {
    return {
      status: "error",
      message:
        "Too many requests from this connection. Please wait a few minutes, or call us directly.",
      values,
    };
  }

  const service = services.find((s) => s.slug === values.service);

  let recorded: RecordedSubmission;
  try {
    recorded = await recordAppointmentSubmission({
      name: values.name,
      phone: values.phone,
      email: values.email,
      serviceSlug: values.service,
      referringDoctor: values.referrer,
      preferredDate: values.date,
      preferredTime: values.time,
      notes: values.notes,
      consentGiven: consent,
    });
  } catch (error) {
    // Log the failure, not the patient. The form echoes their details back to
    // them; the server log does not need a copy.
    console.error("[soteria] Failed to record appointment submission:", error);
    return storageFailure(values);
  }

  await notify(recorded, "appointment");

  return {
    status: "success",
    message:
      `Thank you — your request for ${service?.name ?? "a scan"} has reached us. ` +
      "We will call you to confirm the appointment and tell you how to prepare. " +
      "If it is urgent, please phone us directly.",
  };
}

/* ------------------------------------------------------------------ */
/* Contact                                                             */
/* ------------------------------------------------------------------ */

const CONTACT_FIELDS = ["name", "email", "phone", "subject", "message"];

export async function submitContact(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  if (str(data, "company")) {
    return { status: "success", message: "Thank you." };
  }

  const values = collect(data, CONTACT_FIELDS);
  const errors = validateContact(values);

  if (Object.keys(errors).length > 0) {
    return {
      status: "error",
      message: "Please check the highlighted fields.",
      errors,
      values,
    };
  }

  if (await rateLimited()) {
    return {
      status: "error",
      message:
        "Too many messages from this connection. Please wait a few minutes, or call us directly.",
      values,
    };
  }

  let recorded: RecordedSubmission;
  try {
    recorded = await recordContactSubmission({
      name: values.name,
      phone: values.phone,
      email: values.email,
      subject: values.subject,
      message: values.message,
    });
  } catch (error) {
    console.error("[soteria] Failed to record contact submission:", error);
    return storageFailure(values);
  }

  await notify(recorded, "contact");

  return {
    status: "success",
    message:
      "Thank you — your message has reached us. We usually reply within one working day.",
  };
}
