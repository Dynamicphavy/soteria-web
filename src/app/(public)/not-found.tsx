import Link from "next/link";
import { navLinks } from "@/lib/site-config";
import { ButtonLink, Container, Section } from "@/components/ui";

export default function NotFound() {
  return (
    <Section>
      <Container>
        <div className="mx-auto max-w-xl py-12 text-center">
          <p className="text-sm font-semibold tracking-[0.14em] text-brand-600 uppercase">
            404
          </p>
          <h1 className="mt-3 text-3xl font-bold sm:text-4xl">
            We couldn&rsquo;t find that page
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-ink-600">
            The link may be out of date. Here is where most people are heading.
          </p>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <ButtonLink href="/book" variant="accent">
              Book a scan
            </ButtonLink>
            <ButtonLink href="/services" variant="outline">
              See our services
            </ButtonLink>
          </div>

          <ul className="mt-10 flex flex-wrap justify-center gap-x-5 gap-y-2 text-ink-600">
            {navLinks.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="hover:text-brand-700 hover:underline">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </Section>
  );
}
