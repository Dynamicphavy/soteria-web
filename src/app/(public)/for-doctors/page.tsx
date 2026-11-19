import type { Metadata } from "next";
import {
  ClipboardCheck,
  FileText,
  Mail,
  Phone,
  Send,
  Stethoscope,
} from "lucide-react";
import { services, site, whatsappLink } from "@/lib/site-config";
import { PageHeader } from "@/components/page-header";
import { BreadcrumbSchema } from "@/components/schema";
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
  title: "For referring doctors",
  description:
    "Refer a patient to The Place Soteria Radiodiagnostics Center, Osogbo. How to send a referral, what to include, available modalities and how reports are returned.",
  alternates: { canonical: "/for-doctors" },
  openGraph: {
    title: "For referring doctors",
    description:
      "How to refer a patient to The Place Soteria Radiodiagnostics Center, Osogbo, and how reports are returned.",
    url: "/for-doctors",
  },
};

const crumbs = [
  { name: "Home", href: "/" },
  { name: "For doctors", href: "/for-doctors" },
];

export default function ForDoctorsPage() {
  return (
    <>
      <BreadcrumbSchema items={crumbs} />
      <PageHeader
        eyebrow="For referring doctors"
        title="Referring a patient to Soteria"
        lead="What we need from you, what your patient can expect, and how the report comes back."
        breadcrumbs={crumbs}
      />

      <Section>
        <Container>
          <div className="grid gap-12 lg:grid-cols-[1fr_20rem]">
            <div className="max-w-2xl space-y-12">
              <section>
                <SectionHeading
                  eyebrow="Step one"
                  title="Sending a referral"
                />
                <p className="mt-5 leading-relaxed text-ink-600">
                  Send the referral with your patient, or ahead of them by
                  WhatsApp or email. Phoning ahead for anything urgent or
                  complex is always worthwhile — it lets us schedule the right
                  slot and have the right protocol ready.
                </p>
                <ul className="mt-6 space-y-3">
                  {[
                    "Patient name, age, sex and contact number",
                    "The clinical question — what you want answered, not only the region to scan",
                    "Relevant history, examination findings and any previous imaging",
                    "Known allergies, kidney function and current medication, if contrast may be needed",
                    "Whether the patient is, or may be, pregnant",
                    "Your name, practice and the number to reach you on",
                  ].map((item) => (
                    <li
                      key={item}
                      className="flex gap-3 leading-relaxed text-ink-700"
                    >
                      <ClipboardCheck
                        className="mt-0.5 size-5 shrink-0 text-brand-500"
                        strokeWidth={1.6}
                        aria-hidden
                      />
                      {item}
                    </li>
                  ))}
                </ul>
                <p className="mt-6 rounded-lg border-l-4 border-brand-400 bg-brand-50 p-4 leading-relaxed text-ink-700">
                  A specific clinical question produces a far more useful
                  report than a region alone. &ldquo;Rule out meniscal
                  tear, twisting injury 3 weeks ago&rdquo; tells the radiologist
                  what to look hardest at; &ldquo;knee MRI&rdquo; does not.
                </p>
              </section>

              <section>
                <SectionHeading
                  eyebrow="Step two"
                  title="Choosing the modality"
                />
                <p className="mt-5 leading-relaxed text-ink-600">
                  If you are unsure which study best answers your question, call
                  and discuss it with us. We would rather have that conversation
                  beforehand than report a study that was never going to show
                  what you needed.
                </p>
                <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                  {services.map((s) => (
                    <li key={s.slug}>
                      <a
                        href={`/services/${s.slug}`}
                        className="block h-full rounded-card border border-ink-200 bg-white p-4 transition-colors hover:border-brand-300"
                      >
                        <span className="font-semibold text-ink-900">
                          {s.short}
                        </span>
                        <span className="mt-1 block text-sm text-ink-500">
                          {s.ionisingRadiation
                            ? "Uses ionising radiation"
                            : "No ionising radiation"}{" "}
                          · {s.duration}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>

              <section>
                <SectionHeading eyebrow="Step three" title="Getting the report" />
                <p className="mt-5 leading-relaxed text-ink-600">
                  Every study is reported by a qualified radiologist. Reports are
                  typically available within{" "}
                  <Todo>TODO: confirm turnaround with client</Todo>, and urgent
                  studies are prioritised — flag them when you refer and we will
                  contact you directly with critical findings.
                </p>
                <Card className="mt-6 border-amber-300 bg-amber-50">
                  <h3 className="font-semibold text-amber-900">
                    To be completed with the client
                  </h3>
                  <p className="mt-2 leading-relaxed text-ink-700">
                    This section needs the centre&rsquo;s actual report
                    turnaround times (routine and urgent), the delivery method
                    (email, hard copy, patient collection or a portal), the
                    critical-findings call-back policy, and the reporting
                    radiologist&rsquo;s name and registration. These have not
                    been invented.
                  </p>
                </Card>
              </section>
            </div>

            <aside className="lg:sticky lg:top-32 lg:self-start">
              <Card className="bg-brand-50">
                <Stethoscope
                  className="size-7 text-brand-600"
                  strokeWidth={1.5}
                  aria-hidden
                />
                <h2 className="mt-3 text-lg font-semibold text-brand-900">
                  Direct line for clinicians
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-600">
                  Discuss a case, check a protocol, or flag an urgent referral.
                </p>
                <div className="mt-5 flex flex-col gap-3">
                  <ButtonLink href={`tel:${site.phones[0].tel}`} variant="primary">
                    <Phone className="size-5" aria-hidden />
                    {site.phones[0].display}
                  </ButtonLink>
                  <ButtonLink
                    href={whatsappLink(
                      "Hello Soteria, I am a referring doctor and would like to discuss a patient.",
                    )}
                    variant="outline"
                  >
                    <WhatsAppGlyph className="size-5" />
                    Send a referral
                  </ButtonLink>
                  <ButtonLink href={`mailto:${site.email}`} variant="outline">
                    <Mail className="size-5" aria-hidden />
                    Email us
                  </ButtonLink>
                </div>
              </Card>

              <Card className="mt-6">
                <FileText
                  className="size-7 text-brand-600"
                  strokeWidth={1.5}
                  aria-hidden
                />
                <h2 className="mt-3 font-semibold">Referral pad</h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-600">
                  A printable referral form can be added here once the centre
                  settles on its template.
                </p>
                <p className="mt-3 text-sm">
                  <Todo>TODO: referral form PDF</Todo>
                </p>
              </Card>

              <Card className="mt-6">
                <Send className="size-7 text-brand-600" strokeWidth={1.5} aria-hidden />
                <h2 className="mt-3 font-semibold">Book for your patient</h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-600">
                  You can book on a patient&rsquo;s behalf — add your name in the
                  referring-doctor field.
                </p>
                <ButtonLink href="/book" variant="accent" className="mt-4 w-full">
                  Open booking form
                </ButtonLink>
              </Card>
            </aside>
          </div>
        </Container>
      </Section>
    </>
  );
}
