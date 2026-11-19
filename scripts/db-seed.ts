/**
 * Fills the database with synthetic records.  `npm run db:seed`
 *
 * These are invented people with invented numbers, so the lookup screens can
 * be built and demonstrated without touching a real registration. The staff
 * portal plan asks for exactly this: test with synthetic records before any
 * real data is imported.
 *
 * Two guards, because a seed script that runs against live data is a very bad
 * afternoon:
 *
 *   1. It refuses outright when NODE_ENV=production.
 *   2. It refuses when the database already holds patients, unless you pass
 *      --force.
 *
 * Phone numbers below are inside the 0800/0801 ranges and are not live
 * Nigerian mobile numbers.
 */

import { getDb } from "../src/lib/db/client";
import { migrate } from "../src/lib/db/migrate";
import {
  recordAppointmentSubmission,
  recordContactSubmission,
  type AppointmentSubmissionInput,
  type ContactSubmissionInput,
} from "../src/lib/db/submissions";

const FORCE = process.argv.includes("--force");

const APPOINTMENTS: AppointmentSubmissionInput[] = [
  {
    name: "Adaeze Okonkwo",
    phone: "08001234501",
    email: "adaeze.okonkwo@example.com",
    serviceSlug: "mri",
    referringDoctor: "Dr A. Balogun",
    preferredDate: "2026-12-01",
    preferredTime: "Morning",
    notes: "Persistent lower back pain for three months.",
    consentGiven: true,
  },
  {
    name: "Tunde Adeyemi",
    phone: "0800 123 4502",
    serviceSlug: "ct",
    referringDoctor: "Dr F. Ogunlade",
    preferredDate: "2026-11-27",
    preferredTime: "Afternoon",
    consentGiven: true,
  },
  {
    name: "Blessing Eze",
    phone: "08001234503",
    email: "blessing.eze@example.com",
    serviceSlug: "ultrasound",
    preferredDate: "2026-11-24",
    consentGiven: true,
  },
  {
    name: "Ibrahim Sanni",
    phone: "08001234504",
    serviceSlug: "musculoskeletal",
    referringDoctor: "Dr O. Akande",
    preferredDate: "2026-12-03",
    preferredTime: "Morning",
    notes: "Right shoulder, suspected rotator cuff tear.",
    consentGiven: true,
  },
  {
    name: "Chioma Nwosu",
    phone: "08001234505",
    email: "chioma.nwosu@example.com",
    serviceSlug: "anatomical-assessment",
    preferredDate: "2026-12-08",
    consentGiven: true,
  },
  // Same person as the first entry, a fortnight later and with the name
  // spelled differently — exercises identity matching on phone number.
  {
    name: "Ada Okonkwo",
    phone: "+234 800 123 4501",
    email: "adaeze.okonkwo@example.com",
    serviceSlug: "mri",
    preferredDate: "2026-12-15",
    preferredTime: "Morning",
    notes: "Follow-up scan.",
    consentGiven: true,
  },
];

const CONTACTS: ContactSubmissionInput[] = [
  {
    name: "Blessing Eze",
    email: "blessing.eze@example.com",
    phone: "08001234503",
    subject: "Preparation for ultrasound",
    message:
      "Good afternoon. Do I need to fast before an abdominal ultrasound, and how long should I expect to be there?",
  },
  {
    name: "Segun Afolabi",
    email: "segun.afolabi@example.com",
    phone: "08001234509",
    subject: "Price list",
    message:
      "Please could you send me your current price list for MRI and CT scans. Thank you.",
  },
  {
    name: "Dr Hauwa Bello",
    email: "hauwa.bello@example.com",
    phone: "08001234510",
    subject: "Referral arrangements",
    message:
      "I run a small clinic in Osogbo and would like to discuss referring patients to you for imaging. What is the usual turnaround on reports?",
  },
  {
    name: "Yetunde Lawal",
    email: "yetunde.lawal@example.com",
    phone: "08001234511",
    message:
      "I had a scan last week and would like to know whether my report is ready for collection.",
  },
  // Shares a household email address with Segun above but gives a different
  // mobile number — exercises the duplicate-candidate path. Two records are
  // kept and flagged for staff review; nothing is merged.
  {
    name: "Folake Afolabi",
    email: "segun.afolabi@example.com",
    phone: "08001234512",
    subject: "Appointment for my mother",
    message:
      "I am writing on behalf of my mother, who needs a chest CT. Which days are quietest?",
  },
];

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Refusing to seed: NODE_ENV is production. This script writes invented " +
        "patient records and must never run against a live database.",
    );
  }

  const db = await getDb();
  console.log(`[seed] driver: ${db.driver}`);

  try {
    await migrate(db, { log: false });

    const { rows } = await db.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM patient",
    );
    const existing = Number(rows[0].count);

    if (existing > 0 && !FORCE) {
      console.error(
        `[seed] refusing to run: the database already holds ${existing} patient ` +
          "record(s).\n" +
          "        If this is a scratch database, re-run with --force.",
      );
      process.exit(1);
    }

    let duplicates = 0;

    for (const appointment of APPOINTMENTS) {
      const result = await recordAppointmentSubmission(appointment, db);
      duplicates += result.duplicatesRaised;
      console.log(
        `[seed] appointment · ${appointment.serviceSlug.padEnd(22)} ` +
          `${result.patientCreated ? "new patient" : "linked to existing"}`,
      );
    }

    for (const contact of CONTACTS) {
      const result = await recordContactSubmission(contact, db);
      duplicates += result.duplicatesRaised;
      console.log(
        `[seed] contact     · ${(contact.subject ?? "(no subject)").slice(0, 22).padEnd(22)} ` +
          `${result.patientCreated ? "new patient" : "linked to existing"}`,
      );
    }

    const { rows: totals } = await db.query<{
      patients: string;
      submissions: string;
    }>(
      `SELECT (SELECT count(*)::text FROM patient)    AS patients,
              (SELECT count(*)::text FROM submission) AS submissions`,
    );

    console.log(
      `\n[seed] done — ${totals[0].patients} patients, ` +
        `${totals[0].submissions} submissions, ` +
        `${duplicates} duplicate candidate(s) raised for review.`,
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error("[seed] failed:", error);
  process.exit(1);
});
