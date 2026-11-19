import Image from "next/image";
import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";
import { navLinks, services, site } from "@/lib/site-config";
import { Container } from "./ui";

export function SiteFooter() {
  const socials = Object.entries(site.social).filter(
    ([, href]) => typeof href === "string" && href.length > 0,
  ) as [string, string][];

  return (
    <footer className="mt-auto bg-brand-950 text-brand-100">
      <Container className="py-14">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-center gap-3">
              <Image
                src="/images/soteria-logo.png"
                alt=""
                width={96}
                height={96}
                className="size-12 object-contain"
              />
              <span className="text-lg font-bold text-white">
                The Place Soteria
              </span>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-brand-200">
              {site.description}
            </p>
            <p className="mt-4 text-sm font-medium text-brand-300 italic">
              {site.tagline}.
            </p>
          </div>

          <nav aria-labelledby="footer-services">
            <h2
              id="footer-services"
              className="text-sm font-semibold tracking-[0.12em] text-white uppercase"
            >
              Services
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {services.map((s) => (
                <li key={s.slug}>
                  <Link
                    href={`/services/${s.slug}`}
                    className="text-brand-200 hover:text-white hover:underline"
                  >
                    {s.short}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-labelledby="footer-links">
            <h2
              id="footer-links"
              className="text-sm font-semibold tracking-[0.12em] text-white uppercase"
            >
              Visit
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {navLinks.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="text-brand-200 hover:text-white hover:underline"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  href="/book"
                  className="font-semibold text-white hover:underline"
                >
                  Book a scan
                </Link>
              </li>
            </ul>
          </nav>

          <div>
            <h2 className="text-sm font-semibold tracking-[0.12em] text-white uppercase">
              Find us
            </h2>
            <address className="mt-4 space-y-3.5 text-sm not-italic">
              <p className="flex gap-2.5">
                <MapPin className="mt-0.5 size-4 shrink-0 text-brand-400" aria-hidden />
                <span className="text-brand-200">
                  {site.address.multiLine.map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))}
                </span>
              </p>
              {site.phones.map((p) => (
                <p key={p.tel} className="flex items-center gap-2.5">
                  <Phone className="size-4 shrink-0 text-brand-400" aria-hidden />
                  <a href={`tel:${p.tel}`} className="text-brand-200 hover:text-white">
                    {p.display}
                  </a>
                </p>
              ))}
              <p className="flex items-center gap-2.5">
                <Mail className="size-4 shrink-0 text-brand-400" aria-hidden />
                <a
                  href={`mailto:${site.email}`}
                  className="break-all text-brand-200 hover:text-white"
                >
                  {site.email}
                </a>
              </p>
            </address>

            <h2 className="mt-7 text-sm font-semibold tracking-[0.12em] text-white uppercase">
              Hours
            </h2>
            <ul className="mt-3 space-y-1.5 text-sm text-brand-200">
              {site.hours.map((h) => (
                <li key={h.days} className="flex justify-between gap-4">
                  <span>{h.days}</span>
                  <span className="font-medium text-brand-100">{h.display}</span>
                </li>
              ))}
            </ul>

            {socials.length > 0 ? (
              <ul className="mt-6 flex gap-3">
                {socials.map(([label, href]) => (
                  <li key={label}>
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-brand-200 capitalize hover:text-white hover:underline"
                    >
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-brand-800 pt-6 text-sm text-brand-300 sm:flex-row sm:items-center sm:justify-between">
          <p>
            &copy; {new Date().getFullYear()} {site.legalName}. All rights
            reserved.
          </p>
          <p>
            Imaging is a diagnostic aid, not a diagnosis. Always discuss your
            results with your doctor.
          </p>
        </div>
      </Container>
    </footer>
  );
}
