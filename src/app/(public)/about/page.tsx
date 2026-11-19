import type { Metadata } from "next";
import Image from "next/image";
import { HeartHandshake, MapPin, ScanLine, UserRound } from "lucide-react";
import { site, testimonials } from "@/lib/site-config";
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

export const metadata: Metadata = {
  title: "About the centre",
  description: `${site.legalName} is a private diagnostic imaging centre in Agunbelewo, Osogbo, Osun State, offering MRI, CT, ultrasound and musculoskeletal imaging.`,
  alternates: { canonical: "/about" },
  openGraph: {
    title: "About the centre",
    description: `${site.legalName} — a private diagnostic imaging centre in Agunbelewo, Osogbo.`,
    url: "/about",
  },
};

const crumbs = [
  { name: "Home", href: "/" },
  { name: "About", href: "/about" },
];

export default function AboutPage() {
  return (
    <>
      <BreadcrumbSchema items={crumbs} />
      <PageHeader
        eyebrow="About us"
        title="A diagnostic centre built around the patient"
        lead={`${site.legalName} — an independent radiodiagnostics centre serving Osogbo and Osun State.`}
        breadcrumbs={crumbs}
      />

      <Section>
        <Container>
          <div className="grid items-start gap-12 lg:grid-cols-2">
            <div className="max-w-2xl space-y-5 text-lg leading-relaxed text-ink-600">
              <p>
                We are a private radiodiagnostics centre in Agunbelewo, Osogbo.
                People come to us the way most people come to any imaging
                centre: with a referral in hand, a symptom they are worried
                about, and very little idea of what is about to happen to them.
              </p>
              <p>
                Our job is two things at once. The first is technical — produce
                images good enough for a radiologist to read with confidence,
                using the least radiation the question allows. The second is
                human: make sure nobody goes into a scanner without
                understanding what it will do.
              </p>
              <p>
                The second part is the one our patients write to us about. We
                take that as the clearest signal we have about what this centre
                should be.
              </p>
            </div>

            <div className="relative aspect-[4/3] overflow-hidden rounded-card">
              <Image
                src="/images/building-front.jpg"
                alt={`The ${site.shortName} building on Taiwo Oladiran Street, Osogbo`}
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
            </div>
          </div>
        </Container>
      </Section>

      <Section className="bg-white">
        <Container>
          <SectionHeading
            eyebrow="How we work"
            title="Three commitments"
          />
          <ul className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                icon: HeartHandshake,
                title: "Explain first, scan second",
                body: "No examination begins until you know what it involves and have had the chance to ask. This is the thing our patients mention most.",
              },
              {
                icon: ScanLine,
                title: "The right scan, not the biggest one",
                body: "If ultrasound answers the question, you do not need a CT. We choose the method that resolves the problem with the least exposure and cost.",
              },
              {
                icon: UserRound,
                title: "A real report, every time",
                body: "Images alone are not a diagnosis. Every study is read by a qualified radiologist who writes a report your doctor can act on.",
              },
            ].map((item) => (
              <li key={item.title}>
                <Card className="h-full">
                  <item.icon
                    className="size-8 text-brand-600"
                    strokeWidth={1.5}
                    aria-hidden
                  />
                  <h3 className="mt-4 text-lg font-semibold">{item.title}</h3>
                  <p className="mt-2 leading-relaxed text-ink-600">
                    {item.body}
                  </p>
                </Card>
              </li>
            ))}
          </ul>
        </Container>
      </Section>

      {/* Everything below is information only the client can supply. It is
          deliberately rendered as visible placeholders rather than invented. */}
      <Section>
        <Container>
          <SectionHeading
            eyebrow="Our team"
            title="The people who will look after you"
            lead="This section is reserved for the radiologists, radiographers and sonographers who work at the centre."
          />
          <Card className="mt-8 max-w-3xl border-amber-300 bg-amber-50">
            <h3 className="font-semibold text-amber-900">
              Awaiting information from the client
            </h3>
            <p className="mt-2 leading-relaxed text-ink-700">
              To complete this page we need: the names, qualifications and
              registration numbers of the consultant radiologist(s) and
              radiographers; a photograph of each; the makes and models of the
              MRI, CT and ultrasound equipment; and any accreditation or
              professional-body membership the centre holds.
            </p>
            <p className="mt-3 leading-relaxed text-ink-700">
              None of this has been invented. A diagnostic centre&rsquo;s
              credibility rests on credentials being accurate, so the page shows
              this notice until the real details arrive.
            </p>
          </Card>

          <div className="mt-8 grid max-w-3xl gap-4 sm:grid-cols-3">
            {["Consultant radiologist", "Radiographer", "Sonographer"].map(
              (role) => (
                <Card key={role} className="text-center">
                  <div className="mx-auto flex size-20 items-center justify-center rounded-full bg-ink-100">
                    <UserRound
                      className="size-9 text-ink-400"
                      strokeWidth={1.4}
                      aria-hidden
                    />
                  </div>
                  <p className="mt-4 font-semibold text-ink-900">
                    <Todo>Name</Todo>
                  </p>
                  <p className="mt-1 text-sm text-ink-500">{role}</p>
                </Card>
              ),
            )}
          </div>
        </Container>
      </Section>

      <Section className="bg-white">
        <Container>
          <SectionHeading
            eyebrow="In their words"
            title="What our patients say"
            align="center"
          />
          <ul className="mt-10 grid gap-6 md:grid-cols-2">
            {testimonials.map((t) => (
              <li key={t.name}>
                <Card className="h-full">
                  <blockquote className="text-lg leading-relaxed text-ink-800">
                    &ldquo;{t.quote}&rdquo;
                  </blockquote>
                  <p className="mt-4 text-sm font-semibold text-ink-900">
                    {t.name}
                    {t.role ? (
                      <span className="font-normal text-ink-500">
                        {" "}
                        · {t.role}
                      </span>
                    ) : null}
                  </p>
                </Card>
              </li>
            ))}
          </ul>
        </Container>
      </Section>

      <Section>
        <Container>
          <Card className="flex flex-col items-start gap-6 border-brand-200 bg-brand-50 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2.5 text-xl font-semibold text-brand-900">
                <MapPin className="size-5 shrink-0" aria-hidden />
                Come and see us
              </h2>
              <p className="mt-2 text-ink-600">{site.address.oneLine}</p>
            </div>
            <ButtonLink href="/contact" variant="primary">
              Directions and contact
            </ButtonLink>
          </Card>
        </Container>
      </Section>
    </>
  );
}
