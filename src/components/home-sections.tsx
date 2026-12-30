import Image from "next/image";
import Link from "next/link";
import {
  Activity,
  Bone,
  BrainCircuit,
  CalendarCheck,
  ClipboardList,
  Clock,
  FileText,
  HeartHandshake,
  MapPin,
  Phone,
  Quote,
  ScanLine,
  Scissors,
  ShieldCheck,
  Stethoscope,
  Waves,
} from "lucide-react";
import { services, site, testimonials, whatsappLink } from "@/lib/site-config";
import {
  ButtonLink,
  Card,
  Container,
  Section,
  SectionHeading,
  Todo,
} from "./ui";
import { WhatsAppGlyph } from "./whatsapp-button";

const serviceIcons: Record<string, typeof ScanLine> = {
  mri: BrainCircuit,
  ct: ScanLine,
  ultrasound: Waves,
  musculoskeletal: Bone,
  "anatomical-assessment": Stethoscope,
};

/* ------------------------------------------------------------------ */
/* 1. Hero                                                             */
/* ------------------------------------------------------------------ */

export function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-brand-950">
      <Image
        src="/images/building-front.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        className="object-cover opacity-30"
      />
      <div
        className="absolute inset-0 bg-gradient-to-br from-brand-950 via-brand-950/90 to-brand-900/70"
        aria-hidden
      />

      <Container className="relative py-20 sm:py-28 lg:py-32">
        <div className="max-w-2xl">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-sm font-medium text-brand-100 ring-1 ring-white/20">
            <MapPin className="size-4" aria-hidden />
            Agunbelewo, Osogbo · Osun State
          </p>

          <h1 className="text-4xl leading-[1.08] font-bold text-white sm:text-5xl lg:text-6xl">
            Seeing beyond
            <br />
            the surface.
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-relaxed text-brand-100 sm:text-xl">
            MRI, CT, ultrasound and musculoskeletal imaging in Osogbo — read and
            reported by qualified radiologists, explained to you before anything
            begins.
          </p>

          <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <ButtonLink href="/book" variant="accent" size="lg">
              <CalendarCheck className="size-5" aria-hidden />
              Book a scan
            </ButtonLink>
            <ButtonLink href={whatsappLink()} variant="ghostLight" size="lg">
              <WhatsAppGlyph className="size-5" />
              Chat on WhatsApp
            </ButtonLink>
          </div>

          <dl className="mt-11 flex flex-col gap-5 border-t border-white/15 pt-7 text-brand-100 sm:flex-row sm:gap-10">
            <div className="flex items-start gap-2.5">
              <Phone className="mt-0.5 size-5 shrink-0 text-brand-400" aria-hidden />
              <div>
                <dt className="text-sm text-brand-300">Call us today</dt>
                <dd className="font-semibold text-white">
                  {site.phones.map((p, i) => (
                    <span key={p.tel}>
                      {i > 0 && <span className="text-brand-400"> · </span>}
                      <a href={`tel:${p.tel}`} className="hover:underline">
                        {p.display}
                      </a>
                    </span>
                  ))}
                </dd>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Clock className="mt-0.5 size-5 shrink-0 text-brand-400" aria-hidden />
              <div>
                <dt className="text-sm text-brand-300">Open</dt>
                <dd className="font-semibold text-white">
                  {site.hours[0].days.replace("–", "to")},{" "}
                  {site.hours[0].display}
                </dd>
              </div>
            </div>
          </dl>
        </div>
      </Container>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Trust strip                                                      */
/* ------------------------------------------------------------------ */

const trustPoints = [
  {
    icon: Stethoscope,
    title: "Radiologist-reported",
    body: "Every scan is read and reported by a qualified radiologist, not handed over as images alone.",
  },
  {
    icon: HeartHandshake,
    title: "Explained before we begin",
    body: "Our staff walk you through the procedure before the examination starts. Our patients say so themselves.",
  },
  {
    icon: ShieldCheck,
    title: "Lowest effective dose",
    body: "Where radiation is involved, we use the least exposure that will still answer your doctor's question.",
  },
  {
    icon: FileText,
    title: "Clear written reports",
    body: "You leave with a report your referring doctor can act on.",
  },
];

export function TrustStrip() {
  return (
    <Section className="border-b border-ink-200 bg-white py-14 sm:py-16">
      <Container>
        <ul className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {trustPoints.map((p) => (
            <li key={p.title}>
              <p.icon
                className="mb-3 size-7 text-brand-600"
                strokeWidth={1.5}
                aria-hidden
              />
              <h3 className="text-base font-semibold">{p.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-600">
                {p.body}
              </p>
            </li>
          ))}
        </ul>
      </Container>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Services grid                                                    */
/* ------------------------------------------------------------------ */

export function ServicesGrid() {
  return (
    <Section id="services">
      <Container>
        <SectionHeading
          eyebrow="What we do"
          title="Imaging that answers the question"
          lead="Five modalities, each suited to a different kind of problem. If you are not sure which one you need, your doctor's referral will say — or you can ask us."
        />

        <ul className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {services.map((service) => {
            const Icon = serviceIcons[service.slug] ?? Activity;
            return (
              <li key={service.slug}>
                <Link
                  href={`/services/${service.slug}`}
                  className="group flex h-full flex-col rounded-card border border-ink-200 bg-white p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md"
                >
                  <span className="mb-4 inline-flex size-12 items-center justify-center rounded-xl bg-brand-50 text-brand-700 transition-colors group-hover:bg-brand-100">
                    <Icon className="size-6" strokeWidth={1.6} aria-hidden />
                  </span>
                  <h3 className="text-lg font-semibold group-hover:text-brand-800">
                    {service.short}
                  </h3>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-600">
                    {service.what}
                  </p>
                  {!service.ionisingRadiation && service.slug === "ultrasound" ? (
                    <span className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
                      <ShieldCheck className="size-3.5" aria-hidden />
                      No ionising radiation
                    </span>
                  ) : null}
                  <span className="mt-4 text-sm font-semibold text-brand-700 group-hover:underline">
                    What to expect →
                  </span>
                </Link>
              </li>
            );
          })}

          <li>
            <div className="flex h-full flex-col justify-center rounded-card border-2 border-dashed border-brand-200 bg-brand-50/50 p-6">
              <h3 className="text-lg font-semibold text-brand-900">
                Not sure what you need?
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-600">
                Send us your doctor&rsquo;s referral on WhatsApp and we will tell
                you the scan, the preparation and the cost.
              </p>
              <ButtonLink
                href={whatsappLink(
                  "Hello Soteria, I have a referral from my doctor and would like to know which scan I need.",
                )}
                variant="primary"
                className="mt-5 w-fit"
              >
                <WhatsAppGlyph className="size-5" />
                Ask on WhatsApp
              </ButtonLink>
            </div>
          </li>
        </ul>
      </Container>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Step by step — the anxious-patient section                       */
/* ------------------------------------------------------------------ */

const steps = [
  {
    icon: CalendarCheck,
    title: "Book",
    body: "Call, message us on WhatsApp, or send the booking form. Tell us the scan you need, or send your referral and we will work it out.",
  },
  {
    icon: ClipboardList,
    title: "Prepare",
    body: "We tell you exactly what to do beforehand — whether to fast, what to wear, what to bring. No surprises on the day.",
  },
  {
    icon: ScanLine,
    title: "Scan",
    body: "The radiographer explains each step before it happens. Most scans take between 5 and 45 minutes.",
  },
  {
    icon: FileText,
    title: "Report",
    body: "A qualified radiologist reads your images and writes the report your doctor needs.",
  },
];

export function StepByStep() {
  return (
    <Section className="bg-white">
      <Container>
        <SectionHeading
          eyebrow="What actually happens"
          title="Your scan, step by step"
          lead="Most people have never had a scan before, and nobody enjoys not knowing what is coming. Here is the whole process."
        />

        <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, i) => (
            <li key={step.title} className="relative">
              {/* Connecting rule between steps on wide screens */}
              {i < steps.length - 1 ? (
                <span
                  className="absolute top-6 left-[calc(3rem+0.75rem)] hidden h-px w-[calc(100%-3rem)] bg-ink-200 lg:block"
                  aria-hidden
                />
              ) : null}
              <span className="relative inline-flex size-12 items-center justify-center rounded-full bg-brand-700 text-white">
                <step.icon className="size-5" strokeWidth={1.8} aria-hidden />
              </span>
              <h3 className="mt-4 text-lg font-semibold">
                <span className="text-brand-600">{i + 1}.</span> {step.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-600">
                {step.body}
              </p>
            </li>
          ))}
        </ol>

        <p className="mt-10">
          <Link
            href="/patient-info"
            className="font-semibold text-brand-700 underline underline-offset-4 hover:text-brand-900"
          >
            Read the full patient guide, including how to prepare
          </Link>
        </p>
      </Container>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Report turnaround band                                           */
/* ------------------------------------------------------------------ */

export function TurnaroundBand() {
  return (
    <section className="bg-brand-800 py-14 text-white sm:py-16">
      <Container className="flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-semibold text-white sm:text-3xl">
            Results that don&rsquo;t keep you waiting
          </h2>
          <p className="mt-3 text-brand-100">
            Reports are typically ready within{" "}
            <Todo>TODO: confirm turnaround</Todo>. Urgent cases are prioritised —
            tell us when you book and we will do our best.
          </p>
        </div>
        <ButtonLink href="/book" variant="ghostLight" size="lg">
          Book a scan
        </ButtonLink>
      </Container>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 6. Why Soteria                                                      */
/* ------------------------------------------------------------------ */

export function WhySoteria() {
  return (
    <Section>
      <Container>
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div className="relative aspect-[4/3] overflow-hidden rounded-card">
            <Image
              src="/images/building-side.jpg"
              alt="The Place Soteria Radiodiagnostics Center in Agunbelewo, Osogbo"
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
            />
          </div>

          <div>
            <SectionHeading
              eyebrow="Why Soteria"
              title="Dignity and compassion, not just equipment"
            />
            <div className="mt-6 space-y-4 text-lg leading-relaxed text-ink-600">
              <p>
                A scanner is only half of a diagnostic centre. The other half is
                how you are treated while you use it — whether anyone explains
                what is about to happen, whether your questions are welcome,
                whether you are spoken to as a person.
              </p>
              <p>
                That is the part our patients keep mentioning unprompted. We
                would rather be known for it than for any machine we own.
              </p>
            </div>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/about" variant="outline">
                About the centre
              </ButtonLink>
              <ButtonLink href="/contact" variant="primary">
                Find us in Osogbo
              </ButtonLink>
            </div>
          </div>
        </div>
      </Container>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* 6b. Video adverts                                                   */
/* ------------------------------------------------------------------ */

/*
 * Upright (9:16) phone adverts, served from /public/videos. They are
 * compressed to 720p (~3–4 MB each) and use preload="none" with a poster
 * image, so nothing is downloaded until a visitor presses play — this
 * matters for patients on mobile data. No autoplay, no sound by surprise.
 * To swap an advert, replace the .mp4 and .jpg of the same name.
 */
const videoAds = [
  { src: "/videos/soteria-ad-1.mp4", poster: "/videos/soteria-ad-1.jpg", label: "Soteria video 1" },
  { src: "/videos/soteria-ad-2.mp4", poster: "/videos/soteria-ad-2.jpg", label: "Soteria video 2" },
  { src: "/videos/soteria-ad-3.mp4", poster: "/videos/soteria-ad-3.jpg", label: "Soteria video 3" },
];

export function VideoAds() {
  return (
    <Section className="bg-white">
      <Container>
        <SectionHeading
          eyebrow="Watch"
          title="See Soteria in under 30 seconds"
          align="center"
        />
        <ul className="-mx-4 mt-12 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 md:mx-auto md:grid md:max-w-4xl md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0 md:pb-0">
          {videoAds.map((v) => (
            <li
              key={v.src}
              className="w-[70%] shrink-0 snap-center sm:w-[45%] md:w-auto"
            >
              <video
                controls
                playsInline
                preload="none"
                poster={v.poster}
                aria-label={v.label}
                className="aspect-[9/16] w-full rounded-card bg-brand-950 object-cover shadow-sm"
              >
                <source src={v.src} type="video/mp4" />
              </video>
            </li>
          ))}
        </ul>
      </Container>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* 7. Testimonials — static grid, no auto-rotating carousel            */
/* ------------------------------------------------------------------ */

export function Testimonials() {
  return (
    <Section className="bg-white">
      <Container>
        <SectionHeading
          eyebrow="In their words"
          title="What our patients say"
          align="center"
        />
        <ul className="mt-12 grid gap-6 md:grid-cols-2">
          {testimonials.map((t) => (
            <li key={t.name}>
              <Card className="h-full">
                <Quote
                  className="size-7 text-brand-300"
                  strokeWidth={1.5}
                  aria-hidden
                />
                <blockquote className="mt-3 text-lg leading-relaxed text-ink-800">
                  {t.quote}
                </blockquote>
                <p className="mt-4 text-sm font-semibold text-ink-900">
                  {t.name}
                  {t.role ? (
                    <span className="font-normal text-ink-500"> · {t.role}</span>
                  ) : null}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      </Container>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* 8. Referring doctors                                                */
/* ------------------------------------------------------------------ */

export function ReferrersBand() {
  return (
    <Section className="py-14 sm:py-16">
      <Container>
        <Card className="flex flex-col items-start gap-6 border-brand-200 bg-brand-50 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl">
            <h2 className="flex items-center gap-2.5 text-xl font-semibold text-brand-900">
              <Scissors className="size-5 shrink-0 rotate-90" aria-hidden />
              Referring a patient to us?
            </h2>
            <p className="mt-2 leading-relaxed text-ink-600">
              How to send a referral, what we need from you, and how reports come
              back to your practice.
            </p>
          </div>
          <ButtonLink href="/for-doctors" variant="primary">
            Information for doctors
          </ButtonLink>
        </Card>
      </Container>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* 9. Location & hours                                                 */
/* ------------------------------------------------------------------ */

export function LocationSection() {
  return (
    <Section id="location" className="bg-white">
      <Container>
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <SectionHeading
              eyebrow="Visit us"
              title="Finding the centre"
              lead="We are on Taiwo Oladiran Street in Agunbelewo. The simplest landmark is Brymor Hotel on Ilobu Road — we are directly behind it."
            />

            <address className="mt-8 space-y-6 not-italic">
              <div className="flex gap-3">
                <MapPin className="mt-1 size-5 shrink-0 text-brand-600" aria-hidden />
                <div>
                  <h3 className="font-semibold">Address</h3>
                  <p className="mt-1 text-ink-600">
                    {site.address.multiLine.map((line) => (
                      <span key={line} className="block">
                        {line}
                      </span>
                    ))}
                  </p>
                </div>
              </div>

              <div className="flex gap-3">
                <Phone className="mt-1 size-5 shrink-0 text-brand-600" aria-hidden />
                <div>
                  <h3 className="font-semibold">Phone</h3>
                  <ul className="mt-1 space-y-0.5">
                    {site.phones.map((p) => (
                      <li key={p.tel}>
                        <a
                          href={`tel:${p.tel}`}
                          className="text-ink-600 hover:text-brand-700 hover:underline"
                        >
                          {p.display}
                        </a>
                        <span className="text-ink-400"> · {p.label}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="flex gap-3">
                <Clock className="mt-1 size-5 shrink-0 text-brand-600" aria-hidden />
                <div className="w-full max-w-sm">
                  <h3 className="font-semibold">Opening hours</h3>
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
                  <p className="mt-2 text-sm text-ink-500">{site.hoursNote}</p>
                </div>
              </div>
            </address>
          </div>

          <div>
            <div className="relative aspect-[4/3] overflow-hidden rounded-card border border-ink-200">
              <Image
                src="/images/entrance-signboard.jpg"
                alt="The gate and signboard of Soteria Radiodiagnostics on Taiwo Oladiran Street"
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
            </div>
            <p className="mt-3 text-sm text-ink-500">
              Look for this signboard at the gate.
            </p>
            <ButtonLink
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                `${site.name}, ${site.address.oneLine}`,
              )}`}
              variant="outline"
              className="mt-5"
            >
              <MapPin className="size-5" aria-hidden />
              Open in Google Maps
            </ButtonLink>
          </div>
        </div>
      </Container>
    </Section>
  );
}
