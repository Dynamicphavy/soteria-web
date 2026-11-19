"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Clock, Menu, Phone, X } from "lucide-react";
import { navLinks, site } from "@/lib/site-config";
import { ButtonLink, Container, cn } from "./ui";

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Close the mobile drawer whenever the route changes.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Lock body scroll while the drawer is open.
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <header className="sticky top-0 z-50 border-b border-ink-200 bg-canvas/95 backdrop-blur supports-[backdrop-filter]:bg-canvas/80">
      {/* Utility bar — phone and hours, so a visitor never hunts for them */}
      <div className="hidden bg-brand-900 py-2 text-sm text-brand-100 lg:block">
        <Container className="flex items-center justify-between">
          <p className="flex items-center gap-2">
            <Clock className="size-4 shrink-0" aria-hidden />
            <span>
              {site.hours[0].days} {site.hours[0].display} · {site.hours[1].days}{" "}
              {site.hours[1].display}
            </span>
          </p>
          <p className="flex items-center gap-4">
            {site.phones.map((p) => (
              <a
                key={p.tel}
                href={`tel:${p.tel}`}
                className="flex items-center gap-1.5 font-medium hover:text-white"
              >
                <Phone className="size-4 shrink-0" aria-hidden />
                <span className="sr-only">{p.label}: </span>
                {p.display}
              </a>
            ))}
          </p>
        </Container>
      </div>

      <Container className="flex items-center justify-between gap-4 py-3">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-3"
          aria-label={`${site.name} — home`}
        >
          <Image
            src="/images/soteria-logo.png"
            alt=""
            width={120}
            height={120}
            priority
            className="size-12 object-contain sm:size-14"
          />
          <span className="leading-tight">
            <span className="block text-base font-bold tracking-tight text-brand-900 sm:text-lg">
              The Place Soteria
            </span>
            <span className="block text-[0.7rem] font-semibold tracking-[0.12em] text-accent-600 uppercase sm:text-xs">
              Radiodiagnostics
            </span>
          </span>
        </Link>

        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {navLinks.map((link) => {
              const active =
                pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "rounded-full px-3.5 py-2 text-[0.95rem] font-medium transition-colors",
                      active
                        ? "bg-brand-100 text-brand-900"
                        : "text-ink-700 hover:bg-ink-100 hover:text-ink-900",
                    )}
                  >
                    {link.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="hidden lg:block">
          <ButtonLink href="/book" variant="accent">
            Book a scan
          </ButtonLink>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="mobile-nav"
          className="inline-flex items-center gap-2 rounded-full border-2 border-brand-700 px-4 py-2 font-semibold text-brand-800 lg:hidden"
        >
          {open ? (
            <X className="size-5" aria-hidden />
          ) : (
            <Menu className="size-5" aria-hidden />
          )}
          Menu
        </button>
      </Container>

      {/* Mobile drawer */}
      <div
        id="mobile-nav"
        hidden={!open}
        className="border-t border-ink-200 bg-white lg:hidden"
      >
        <Container className="py-5">
          <nav aria-label="Mobile">
            <ul className="flex flex-col gap-1">
              {navLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="block rounded-lg px-3 py-3 text-lg font-medium text-ink-800 hover:bg-ink-100"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="mt-5 flex flex-col gap-3">
            <ButtonLink href="/book" variant="accent" size="lg">
              Book a scan
            </ButtonLink>
            <ButtonLink
              href={`tel:${site.phones[0].tel}`}
              variant="outline"
              size="lg"
            >
              <Phone className="size-5" aria-hidden />
              Call {site.phones[0].display}
            </ButtonLink>
          </div>
        </Container>
      </div>
    </header>
  );
}
