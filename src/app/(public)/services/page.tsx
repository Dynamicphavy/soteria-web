import type { Metadata } from "next";
import Link from "next/link";
import { Clock, ShieldAlert, ShieldCheck } from "lucide-react";
import { services, site } from "@/lib/site-config";
import { PageHeader } from "@/components/page-header";
import { BreadcrumbSchema } from "@/components/schema";
import { Container, Section } from "@/components/ui";

export const metadata: Metadata = {
  title: "Services — MRI, CT, Ultrasound & Musculoskeletal Imaging",
  description:
    "Diagnostic imaging services at The Place Soteria, Osogbo: MRI, CT, abdominal ultrasound, musculoskeletal imaging and anatomical assessment. What each scan is for, how long it takes and how to prepare.",
  alternates: { canonical: "/services" },
  openGraph: {
    title: "Services — MRI, CT, Ultrasound & Musculoskeletal Imaging",
    description:
      "Diagnostic imaging at The Place Soteria, Osogbo: MRI, CT, abdominal ultrasound, musculoskeletal imaging and anatomical assessment.",
    url: "/services",
  },
};

export default function ServicesPage() {
  return (
    <>
      <BreadcrumbSchema
        items={[
          { name: "Home", href: "/" },
          { name: "Services", href: "/services" },
        ]}
      />
      <PageHeader
        eyebrow="Our services"
        title="Five ways of looking inside"
        lead="Each modality answers a different kind of question. Below is what each one does, how long it takes, and whether it involves radiation."
        breadcrumbs={[
          { name: "Home", href: "/" },
          { name: "Services", href: "/services" },
        ]}
      />

      <Section>
        <Container>
          <ul className="space-y-6">
            {services.map((service) => (
              <li key={service.slug}>
                <Link
                  href={`/services/${service.slug}`}
                  className="group block rounded-card border border-ink-200 bg-white p-7 transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md sm:p-8"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <h2 className="text-xl font-semibold group-hover:text-brand-800 sm:text-2xl">
                      {service.name}
                    </h2>
                    {service.ionisingRadiation ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
                        <ShieldAlert className="size-3.5" aria-hidden />
                        Uses X-rays
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
                        <ShieldCheck className="size-3.5" aria-hidden />
                        No ionising radiation
                      </span>
                    )}
                  </div>

                  <p className="mt-3 max-w-3xl leading-relaxed text-ink-600">
                    {service.what}
                  </p>

                  <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink-500">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="size-4" aria-hidden />
                      {service.duration}
                    </span>
                    <span className="font-semibold text-brand-700 group-hover:underline">
                      Full details and preparation →
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          <p className="mt-10 rounded-card border border-brand-200 bg-brand-50 p-6 leading-relaxed text-ink-700">
            <strong className="font-semibold text-brand-900">
              Prices are not listed yet.
            </strong>{" "}
            Call{" "}
            <a
              href={`tel:${site.phones[0].tel}`}
              className="font-medium text-brand-700 underline underline-offset-4"
            >
              {site.phones[0].display}
            </a>{" "}
            or message us on WhatsApp for a quote on any scan.
          </p>
        </Container>
      </Section>
    </>
  );
}
