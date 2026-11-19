import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  HandHeart,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { getService, services, site, whatsappLink } from "@/lib/site-config";
import { PageHeader } from "@/components/page-header";
import { BreadcrumbSchema, JsonLd } from "@/components/schema";
import {
  ButtonLink,
  Card,
  Container,
  Section,
  Todo,
} from "@/components/ui";
import { WhatsAppGlyph } from "@/components/whatsapp-button";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return services.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const service = getService(slug);
  if (!service) return {};
  return {
    title: `${service.name} in Osogbo`,
    description: `${service.what} Available at The Place Soteria Radiodiagnostics Center, Agunbelewo, Osogbo. ${service.duration}.`,
    alternates: { canonical: `/services/${service.slug}` },
    openGraph: {
      title: `${service.name} in Osogbo`,
      description: service.what,
      url: `/services/${service.slug}`,
    },
  };
}

export default async function ServicePage({ params }: Params) {
  const { slug } = await params;
  const service = getService(slug);
  if (!service) notFound();

  const crumbs = [
    { name: "Home", href: "/" },
    { name: "Services", href: "/services" },
    { name: service.short, href: `/services/${service.slug}` },
  ];

  const others = services.filter((s) => s.slug !== service.slug);

  return (
    <>
      <BreadcrumbSchema items={crumbs} />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "MedicalTest",
          name: service.name,
          description: service.what,
          url: `${site.url}/services/${service.slug}`,
          usedToDiagnose: service.usedFor.map((u) => ({
            "@type": "MedicalCondition",
            name: u,
          })),
          provider: { "@id": `${site.url}/#organization` },
        }}
      />

      <PageHeader
        eyebrow="Service"
        title={service.name}
        lead={service.what}
        breadcrumbs={crumbs}
      />

      <Section>
        <Container>
          <div className="grid gap-12 lg:grid-cols-[1fr_20rem]">
            {/* Main column */}
            <div className="max-w-2xl space-y-12">
              <section>
                <h2 className="flex items-center gap-2.5 text-2xl font-semibold">
                  <CheckCircle2
                    className="size-6 shrink-0 text-brand-600"
                    strokeWidth={1.6}
                    aria-hidden
                  />
                  What it is used for
                </h2>
                <ul className="mt-5 space-y-2.5">
                  {service.usedFor.map((use) => (
                    <li key={use} className="flex gap-3 leading-relaxed text-ink-700">
                      <span
                        className="mt-2.5 size-1.5 shrink-0 rounded-full bg-brand-500"
                        aria-hidden
                      />
                      {use}
                    </li>
                  ))}
                </ul>
              </section>

              <section
                className={
                  service.ionisingRadiation
                    ? "rounded-card border border-amber-200 bg-amber-50 p-6"
                    : "rounded-card border border-emerald-200 bg-emerald-50 p-6"
                }
              >
                <h2 className="flex items-center gap-2.5 text-xl font-semibold">
                  {service.ionisingRadiation ? (
                    <ShieldAlert
                      className="size-6 shrink-0 text-amber-700"
                      strokeWidth={1.6}
                      aria-hidden
                    />
                  ) : (
                    <ShieldCheck
                      className="size-6 shrink-0 text-emerald-700"
                      strokeWidth={1.6}
                      aria-hidden
                    />
                  )}
                  Radiation and safety
                </h2>
                <p className="mt-3 leading-relaxed text-ink-700">
                  {service.radiationNote}
                </p>
              </section>

              <section>
                <h2 className="flex items-center gap-2.5 text-2xl font-semibold">
                  <ClipboardList
                    className="size-6 shrink-0 text-brand-600"
                    strokeWidth={1.6}
                    aria-hidden
                  />
                  How to prepare
                </h2>
                <ul className="mt-5 space-y-3">
                  {service.preparation.map((step) => (
                    <li
                      key={step}
                      className="flex gap-3 leading-relaxed text-ink-700"
                    >
                      <CheckCircle2
                        className="mt-0.5 size-5 shrink-0 text-brand-500"
                        strokeWidth={1.6}
                        aria-hidden
                      />
                      {step}
                    </li>
                  ))}
                </ul>
              </section>

              <section>
                <h2 className="flex items-center gap-2.5 text-2xl font-semibold">
                  <HandHeart
                    className="size-6 shrink-0 text-brand-600"
                    strokeWidth={1.6}
                    aria-hidden
                  />
                  What you will feel
                </h2>
                <p className="mt-4 leading-relaxed text-ink-700">
                  {service.whatYouFeel}
                </p>
              </section>

              <section>
                <h2 className="flex items-center gap-2.5 text-2xl font-semibold">
                  <FileText
                    className="size-6 shrink-0 text-brand-600"
                    strokeWidth={1.6}
                    aria-hidden
                  />
                  Getting your report
                </h2>
                <p className="mt-4 leading-relaxed text-ink-700">
                  Your images are read by a qualified radiologist, who writes the
                  report your referring doctor will act on. Reports are typically
                  ready within <Todo>{service.reportTime}</Todo>. Tell us when you
                  book if your case is urgent.
                </p>
              </section>
            </div>

            {/* Sidebar */}
            <aside className="lg:sticky lg:top-32 lg:self-start">
              <Card className="bg-brand-50">
                <h2 className="text-lg font-semibold text-brand-900">
                  At a glance
                </h2>
                <dl className="mt-4 space-y-4 text-sm">
                  <div className="flex gap-3">
                    <Clock
                      className="mt-0.5 size-5 shrink-0 text-brand-600"
                      strokeWidth={1.6}
                      aria-hidden
                    />
                    <div>
                      <dt className="font-semibold text-ink-900">
                        How long it takes
                      </dt>
                      <dd className="text-ink-600">{service.duration}</dd>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    {service.ionisingRadiation ? (
                      <ShieldAlert
                        className="mt-0.5 size-5 shrink-0 text-amber-600"
                        strokeWidth={1.6}
                        aria-hidden
                      />
                    ) : (
                      <ShieldCheck
                        className="mt-0.5 size-5 shrink-0 text-emerald-600"
                        strokeWidth={1.6}
                        aria-hidden
                      />
                    )}
                    <div>
                      <dt className="font-semibold text-ink-900">Radiation</dt>
                      <dd className="text-ink-600">
                        {service.ionisingRadiation
                          ? "Uses ionising radiation"
                          : "No ionising radiation"}
                      </dd>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <Wallet
                      className="mt-0.5 size-5 shrink-0 text-brand-600"
                      strokeWidth={1.6}
                      aria-hidden
                    />
                    <div>
                      <dt className="font-semibold text-ink-900">Price</dt>
                      <dd className="text-ink-600">
                        {service.price ?? "Request a quote"}
                      </dd>
                    </div>
                  </div>
                </dl>

                <div className="mt-6 flex flex-col gap-3">
                  <ButtonLink
                    href={`/book?service=${service.slug}`}
                    variant="accent"
                  >
                    <CalendarCheck className="size-5" aria-hidden />
                    Book this scan
                  </ButtonLink>
                  <ButtonLink
                    href={whatsappLink(
                      `Hello Soteria, I would like to ask about ${service.name}.`,
                    )}
                    variant="outline"
                  >
                    <WhatsAppGlyph className="size-5" />
                    Ask a question
                  </ButtonLink>
                </div>
              </Card>

              <nav className="mt-8" aria-labelledby="other-services">
                <h2
                  id="other-services"
                  className="text-sm font-semibold tracking-[0.12em] text-ink-500 uppercase"
                >
                  Other services
                </h2>
                <ul className="mt-3 space-y-1.5">
                  {others.map((s) => (
                    <li key={s.slug}>
                      <Link
                        href={`/services/${s.slug}`}
                        className="text-ink-700 hover:text-brand-700 hover:underline"
                      >
                        {s.short}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </aside>
          </div>
        </Container>
      </Section>
    </>
  );
}
