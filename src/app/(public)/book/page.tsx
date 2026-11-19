import type { Metadata } from "next";
import { Clock, Phone } from "lucide-react";
import { getService, site, whatsappLink } from "@/lib/site-config";
import { BookingForm } from "@/components/booking-form";
import { PageHeader } from "@/components/page-header";
import { BreadcrumbSchema } from "@/components/schema";
import { ButtonLink, Card, Container, Section } from "@/components/ui";
import { WhatsAppGlyph } from "@/components/whatsapp-button";

export const metadata: Metadata = {
  title: "Book a scan",
  description:
    "Request an MRI, CT, ultrasound or musculoskeletal imaging appointment at The Place Soteria Radiodiagnostics Center, Agunbelewo, Osogbo.",
  alternates: { canonical: "/book" },
  openGraph: {
    title: "Book a scan",
    description:
      "Request an MRI, CT, ultrasound or musculoskeletal imaging appointment in Osogbo.",
    url: "/book",
  },
};

const crumbs = [
  { name: "Home", href: "/" },
  { name: "Book a scan", href: "/book" },
];

export default async function BookPage({
  searchParams,
}: {
  searchParams: Promise<{ service?: string }>;
}) {
  const { service: requested } = await searchParams;
  // Only accept a slug that actually exists — never trust the query string.
  const preselected = requested ? getService(requested)?.slug : undefined;

  return (
    <>
      <BreadcrumbSchema items={crumbs} />
      <PageHeader
        eyebrow="Appointments"
        title="Book a scan"
        lead="Tell us what you need and when suits you. We will call back to confirm the time and explain how to prepare."
        breadcrumbs={crumbs}
      />

      <Section>
        <Container>
          <div className="grid gap-12 lg:grid-cols-[1fr_20rem]">
            <div className="max-w-2xl">
              <BookingForm defaultService={preselected} />
            </div>

            <aside className="space-y-6 lg:sticky lg:top-32 lg:self-start">
              <Card className="bg-brand-50">
                <h2 className="text-lg font-semibold text-brand-900">
                  Rather just talk to someone?
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-600">
                  Booking by phone or WhatsApp is often quicker, especially if
                  you are not sure which scan you need.
                </p>
                <div className="mt-5 flex flex-col gap-3">
                  <ButtonLink
                    href={whatsappLink(
                      "Hello Soteria, I would like to book a scan.",
                    )}
                    variant="primary"
                  >
                    <WhatsAppGlyph className="size-5" />
                    Book on WhatsApp
                  </ButtonLink>
                  {site.phones.map((p) => (
                    <ButtonLink
                      key={p.tel}
                      href={`tel:${p.tel}`}
                      variant="outline"
                    >
                      <Phone className="size-5" aria-hidden />
                      {p.display}
                    </ButtonLink>
                  ))}
                </div>
              </Card>

              <Card>
                <h2 className="flex items-center gap-2 font-semibold">
                  <Clock className="size-5 shrink-0 text-brand-600" aria-hidden />
                  When we are open
                </h2>
                <ul className="mt-3 space-y-1.5 text-sm">
                  {site.hours.map((h) => (
                    <li
                      key={h.days}
                      className="flex justify-between gap-4 border-b border-ink-100 py-1 text-ink-600 last:border-0"
                    >
                      <span>{h.days}</span>
                      <span className="font-medium text-ink-900">
                        {h.display}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-sm text-ink-500">{site.hoursNote}</p>
              </Card>

              <Card>
                <h2 className="font-semibold">What to bring</h2>
                <ul className="mt-3 space-y-2 text-sm text-ink-600">
                  {[
                    "Your referral letter, if you have one",
                    "Previous scans, films or reports",
                    "A list of your current medication",
                    "A means of payment",
                  ].map((item) => (
                    <li key={item} className="flex gap-2.5">
                      <span
                        className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-500"
                        aria-hidden
                      />
                      {item}
                    </li>
                  ))}
                </ul>
              </Card>
            </aside>
          </div>
        </Container>
      </Section>
    </>
  );
}
