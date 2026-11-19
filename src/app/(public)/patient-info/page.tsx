import type { Metadata } from "next";
import Link from "next/link";
import {
  CalendarCheck,
  ClipboardList,
  FileText,
  Info,
  ScanLine,
} from "lucide-react";
import { services, site, whatsappLink } from "@/lib/site-config";
import { PageHeader } from "@/components/page-header";
import { BreadcrumbSchema, FaqSchema } from "@/components/schema";
import {
  ButtonLink,
  Card,
  Container,
  Section,
  SectionHeading,
  Todo,
} from "@/components/ui";
import { WhatsAppGlyph } from "@/components/whatsapp-button";

export const metadata: Metadata = {
  title: "Patient information — preparing for your scan",
  description:
    "How to prepare for an MRI, CT or ultrasound at The Place Soteria, Osogbo. What to bring, whether to fast, what happens on the day, and how to collect your results.",
  alternates: { canonical: "/patient-info" },
  openGraph: {
    title: "Patient information — preparing for your scan",
    description:
      "How to prepare for an MRI, CT or ultrasound at The Place Soteria, Osogbo, and how to collect your results.",
    url: "/patient-info",
  },
};

const crumbs = [
  { name: "Home", href: "/" },
  { name: "Patient info", href: "/patient-info" },
];

const faqs = [
  {
    q: "Do I need a referral from a doctor?",
    a: "A referral letter tells the radiologist what question to answer, which makes your report far more useful. If you do not have one, call us and we will advise you.",
  },
  {
    q: "How long will I be at the centre?",
    a: "Allow longer than the scan itself. Most scans take between 5 and 45 minutes, but registration, preparation and changing add time. Budget an hour for a straightforward appointment.",
  },
  {
    q: "Can someone come with me?",
    a: "Yes. A relative or friend may come with you and, in most cases, wait nearby. For safety reasons they usually cannot be in the room during the scan itself, particularly for MRI and CT.",
  },
  {
    q: "Is the scan safe?",
    a: "Ultrasound and MRI use no ionising radiation at all. CT and plain X-ray do, and for those we use the lowest dose that will still answer your doctor's question. Always tell us if you are, or may be, pregnant.",
  },
  {
    q: "What should I bring?",
    a: "Your referral letter if you have one, any previous scans, films or reports for the same problem, a list of your current medication, and a means of payment.",
  },
  {
    q: "Will I be told the result straight away?",
    a: "No, and you should be cautious of anywhere that does. The radiographer takes the images; a qualified radiologist then reads them and writes a report. Results are discussed with you or sent to your referring doctor once that report is complete.",
  },
  {
    q: "Do you accept health insurance or HMO cover?",
    a: "Please call us before your appointment to confirm what we currently accept.",
  },
];

export default function PatientInfoPage() {
  return (
    <>
      <BreadcrumbSchema items={crumbs} />
      <FaqSchema faqs={faqs} />
      <PageHeader
        eyebrow="Patient information"
        title="What to expect, and how to prepare"
        lead="Nobody looks forward to a scan. Knowing exactly what will happen makes it considerably easier — so here is all of it."
        breadcrumbs={crumbs}
      />

      {/* On the day */}
      <Section>
        <Container>
          <SectionHeading
            eyebrow="On the day"
            title="How an appointment runs"
          />
          <ol className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: CalendarCheck,
                title: "Arrive and register",
                body: "Come about 15 minutes early. Bring your referral, any previous films and your ID. We confirm your details and the scan requested.",
              },
              {
                icon: ClipboardList,
                title: "Safety check",
                body: "We ask about pregnancy, allergies, kidney problems, implants and metalwork. These questions matter — answer them fully, even if they feel repetitive.",
              },
              {
                icon: ScanLine,
                title: "The scan",
                body: "The radiographer explains each step before it happens, positions you, and stays in contact throughout. Tell them if anything hurts.",
              },
              {
                icon: FileText,
                title: "Afterwards",
                body: "For most scans you can go straight home and eat normally. The radiologist then reads your images and writes your report.",
              },
            ].map((step, i) => (
              <li key={step.title}>
                <Card className="h-full">
                  <span className="inline-flex size-11 items-center justify-center rounded-full bg-brand-700 text-white">
                    <step.icon className="size-5" strokeWidth={1.8} aria-hidden />
                  </span>
                  <h3 className="mt-4 font-semibold">
                    <span className="text-brand-600">{i + 1}.</span> {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-600">
                    {step.body}
                  </p>
                </Card>
              </li>
            ))}
          </ol>
        </Container>
      </Section>

      {/* Per-scan preparation */}
      <Section className="bg-white">
        <Container>
          <SectionHeading
            eyebrow="Preparation"
            title="How to prepare for your particular scan"
            lead="Preparation differs by modality. Find yours below — and if in doubt, call us rather than guess."
          />

          <div className="mt-10 space-y-5">
            {services.map((service) => (
              <details
                key={service.slug}
                className="group rounded-card border border-ink-200 bg-canvas p-6 open:border-brand-300 open:bg-white"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                  <span className="text-lg">{service.name}</span>
                  <span
                    className="shrink-0 text-2xl leading-none text-brand-600 transition-transform group-open:rotate-45"
                    aria-hidden
                  >
                    +
                  </span>
                </summary>

                <div className="mt-5 border-t border-ink-200 pt-5">
                  <ul className="space-y-2.5">
                    {service.preparation.map((p) => (
                      <li
                        key={p}
                        className="flex gap-3 leading-relaxed text-ink-700"
                      >
                        <span
                          className="mt-2.5 size-1.5 shrink-0 rounded-full bg-brand-500"
                          aria-hidden
                        />
                        {p}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 text-sm leading-relaxed text-ink-600">
                    <strong className="font-semibold text-ink-800">
                      Takes about:
                    </strong>{" "}
                    {service.duration}.{" "}
                    <strong className="font-semibold text-ink-800">
                      Radiation:
                    </strong>{" "}
                    {service.ionisingRadiation
                      ? "uses ionising radiation."
                      : "none."}
                  </p>
                  <Link
                    href={`/services/${service.slug}`}
                    className="mt-3 inline-block text-sm font-semibold text-brand-700 underline underline-offset-4"
                  >
                    Full details for {service.short}
                  </Link>
                </div>
              </details>
            ))}
          </div>
        </Container>
      </Section>

      {/* Results */}
      <Section>
        <Container>
          <div className="grid gap-10 lg:grid-cols-2">
            <div>
              <SectionHeading
                eyebrow="Your results"
                title="Collecting your report"
              />
              <div className="mt-6 space-y-4 leading-relaxed text-ink-600">
                <p>
                  Your images are read by a qualified radiologist, who writes a
                  report interpreting what they show. That report — not the
                  images on their own — is what your doctor needs.
                </p>
                <p>
                  Reports are typically ready within{" "}
                  <Todo>TODO: confirm turnaround with client</Todo>. We will tell
                  you at the time of your scan when to expect yours, and how it
                  will reach you or your referring doctor.
                </p>
                <p className="rounded-lg border-l-4 border-brand-400 bg-brand-50 p-4 text-ink-700">
                  <strong className="font-semibold">
                    Please discuss your report with your doctor.
                  </strong>{" "}
                  A radiology report is written for a clinician. It describes
                  what the images show — it is not, by itself, a diagnosis or a
                  treatment plan.
                </p>
              </div>
            </div>

            <Card className="h-fit bg-brand-50">
              <Info className="size-7 text-brand-600" strokeWidth={1.5} aria-hidden />
              <h2 className="mt-3 text-lg font-semibold text-brand-900">
                Still unsure about something?
              </h2>
              <p className="mt-2 leading-relaxed text-ink-600">
                Ask us before the day rather than worry about it. Questions about
                preparation, cost, how long it takes or whether a scan is safe
                for you are all welcome.
              </p>
              <div className="mt-6 flex flex-col gap-3">
                <ButtonLink
                  href={whatsappLink(
                    "Hello Soteria, I have a question about preparing for my scan.",
                  )}
                  variant="primary"
                >
                  <WhatsAppGlyph className="size-5" />
                  Ask on WhatsApp
                </ButtonLink>
                <ButtonLink href={`tel:${site.phones[0].tel}`} variant="outline">
                  Call {site.phones[0].display}
                </ButtonLink>
              </div>
            </Card>
          </div>
        </Container>
      </Section>

      {/* FAQ */}
      <Section className="bg-white">
        <Container>
          <SectionHeading
            eyebrow="FAQ"
            title="Questions we are asked most"
            align="center"
          />
          <div className="mx-auto mt-10 max-w-3xl space-y-4">
            {faqs.map((faq) => (
              <details
                key={faq.q}
                className="group rounded-card border border-ink-200 bg-canvas p-6 open:border-brand-300"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold">
                  {faq.q}
                  <span
                    className="shrink-0 text-2xl leading-none text-brand-600 transition-transform group-open:rotate-45"
                    aria-hidden
                  >
                    +
                  </span>
                </summary>
                <p className="mt-4 leading-relaxed text-ink-600">{faq.a}</p>
              </details>
            ))}
          </div>
        </Container>
      </Section>
    </>
  );
}
