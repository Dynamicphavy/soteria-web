import { services, site } from "@/lib/site-config";

const dayMap: Record<string, string[]> = {
  "Monday – Friday": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
  Saturday: ["Saturday"],
};

/**
 * MedicalBusiness / Diagnostic imaging schema.
 * This is what lets Google show the opening hours, phone and map pin for
 * searches like "MRI scan near me in Osogbo". The old site had none.
 */
export function LocalBusinessSchema() {
  const data = {
    "@context": "https://schema.org",
    "@type": ["MedicalBusiness", "MedicalClinic"],
    "@id": `${site.url}/#organization`,
    name: site.name,
    legalName: site.legalName,
    alternateName: site.shortName,
    description: site.description,
    url: site.url,
    logo: `${site.url}/images/soteria-logo.png`,
    image: `${site.url}/images/building-front.jpg`,
    slogan: site.tagline,
    email: site.email,
    telephone: site.phones.map((p) => p.tel),
    medicalSpecialty: "Radiography",
    address: {
      "@type": "PostalAddress",
      streetAddress: `${site.address.street}, ${site.address.landmark}`,
      addressLocality: `${site.address.area}, ${site.address.city}`,
      addressRegion: site.address.state,
      addressCountry: site.address.countryCode,
    },
    // TODO: add `geo` with the exact latitude/longitude once confirmed.
    openingHoursSpecification: site.hours
      .filter((h) => h.opens && h.closes)
      .map((h) => ({
        "@type": "OpeningHoursSpecification",
        dayOfWeek: dayMap[h.days] ?? [h.days],
        opens: h.opens,
        closes: h.closes,
      })),
    availableService: services.map((s) => ({
      "@type": "MedicalTest",
      name: s.name,
      description: s.what,
      url: `${site.url}/services/${s.slug}`,
    })),
  };

  return <JsonLd data={data} />;
}

export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      // Serialised server-side from our own config; no user input reaches it.
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}

export function BreadcrumbSchema({
  items,
}: {
  items: { name: string; href: string }[];
}) {
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: items.map((item, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: item.name,
          item: `${site.url}${item.href}`,
        })),
      }}
    />
  );
}

export function FaqSchema({
  faqs,
}: {
  faqs: { q: string; a: string }[];
}) {
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqs.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      }}
    />
  );
}
