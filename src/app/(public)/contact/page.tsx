import type { Metadata } from "next";
import Image from "next/image";
import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { site, whatsappLink } from "@/lib/site-config";
import { ContactForm } from "@/components/contact-form";
import { PageHeader } from "@/components/page-header";
import { BreadcrumbSchema } from "@/components/schema";
import {
  ButtonLink,
  Card,
  Container,
  Section,
  SectionHeading,
} from "@/components/ui";
import { WhatsAppGlyph } from "@/components/whatsapp-button";

export const metadata: Metadata = {
  title: "Contact and directions",
  description: `Contact The Place Soteria Radiodiagnostics Center, ${site.address.oneLine}. Phone ${site.phones[0].display}, or message us on WhatsApp.`,
  alternates: { canonical: "/contact" },
  openGraph: {
    title: "Contact and directions",
    description: `Contact The Place Soteria Radiodiagnostics Center, ${site.address.oneLine}.`,
    url: "/contact",
  },
};

const crumbs = [
  { name: "Home", href: "/" },
  { name: "Contact", href: "/contact" },
];

const mapsQuery = encodeURIComponent(
  `${site.name}, ${site.address.oneLine}, ${site.address.country}`,
);

export default function ContactPage() {
  return (
    <>
      <BreadcrumbSchema items={crumbs} />
      <PageHeader
        eyebrow="Contact"
        title="Get in touch"
        lead="Call, message or write to us — or come and see us in Agunbelewo."
        breadcrumbs={crumbs}
      />

      <Section>
        <Container>
          <div className="grid gap-12 lg:grid-cols-2">
            <div>
              <SectionHeading title="Send us a message" />
              <div className="mt-8">
                <ContactForm />
              </div>
            </div>

            <div className="space-y-6">
              <Card>
                <h2 className="text-lg font-semibold">Contact details</h2>
                <address className="mt-5 space-y-5 not-italic">
                  <div className="flex gap-3">
                    <MapPin
                      className="mt-0.5 size-5 shrink-0 text-brand-600"
                      aria-hidden
                    />
                    <div>
                      <h3 className="text-sm font-semibold text-ink-900">
                        Address
                      </h3>
                      <p className="mt-0.5 text-ink-600">
                        {site.address.multiLine.map((line) => (
                          <span key={line} className="block">
                            {line}
                          </span>
                        ))}
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-3">
                    <Phone
                      className="mt-0.5 size-5 shrink-0 text-brand-600"
                      aria-hidden
                    />
                    <div>
                      <h3 className="text-sm font-semibold text-ink-900">
                        Phone
                      </h3>
                      <ul className="mt-0.5 space-y-0.5">
                        {site.phones.map((p) => (
                          <li key={p.tel}>
                            <a
                              href={`tel:${p.tel}`}
                              className="text-ink-600 hover:text-brand-700 hover:underline"
                            >
                              {p.display}
                            </a>
                            <span className="text-sm text-ink-400">
                              {" "}
                              · {p.label}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="flex gap-3">
                    <Mail
                      className="mt-0.5 size-5 shrink-0 text-brand-600"
                      aria-hidden
                    />
                    <div>
                      <h3 className="text-sm font-semibold text-ink-900">
                        Email
                      </h3>
                      <a
                        href={`mailto:${site.email}`}
                        className="mt-0.5 block break-all text-ink-600 hover:text-brand-700 hover:underline"
                      >
                        {site.email}
                      </a>
                    </div>
                  </div>

                  <div className="flex gap-3">
                    <Clock
                      className="mt-0.5 size-5 shrink-0 text-brand-600"
                      aria-hidden
                    />
                    <div className="w-full">
                      <h3 className="text-sm font-semibold text-ink-900">
                        Opening hours
                      </h3>
                      <ul className="mt-1 space-y-1">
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
                      <p className="mt-2 text-sm text-ink-500">
                        {site.hoursNote}
                      </p>
                    </div>
                  </div>
                </address>

                <ButtonLink
                  href={whatsappLink()}
                  variant="primary"
                  className="mt-6 w-full"
                >
                  <WhatsAppGlyph className="size-5" />
                  Message us on WhatsApp
                </ButtonLink>
              </Card>

              <Card>
                <h2 className="text-lg font-semibold">Finding us</h2>
                <p className="mt-2 leading-relaxed text-ink-600">
                  The easiest landmark is{" "}
                  <strong className="font-semibold text-ink-800">
                    Brymor Hotel on Ilobu Road
                  </strong>
                  . We are directly behind it, on Taiwo Oladiran Street. There is
                  parking inside the gate.
                </p>
                <div className="relative mt-5 aspect-[4/3] overflow-hidden rounded-lg border border-ink-200">
                  <Image
                    src="/images/entrance-signboard.jpg"
                    alt="The signboard at the gate of Soteria Radiodiagnostics, Taiwo Oladiran Street"
                    fill
                    sizes="(max-width: 1024px) 100vw, 40vw"
                    className="object-cover"
                  />
                </div>
                <p className="mt-2 text-sm text-ink-500">
                  Look for this signboard at the gate.
                </p>
              </Card>
            </div>
          </div>
        </Container>
      </Section>

      {/* Map. Uses the privacy-friendlier nocookie-style embed with no API key;
          swap for a Google Maps Embed API key + exact coordinates if preferred. */}
      <section aria-label="Map">
        <iframe
          title={`Map showing ${site.name} in Osogbo`}
          src={`https://maps.google.com/maps?q=${mapsQuery}&output=embed`}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          className="h-[420px] w-full border-0 border-t border-ink-200"
        />
      </section>
    </>
  );
}
