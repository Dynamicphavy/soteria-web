import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Container } from "./ui";

export function PageHeader({
  eyebrow,
  title,
  lead,
  breadcrumbs,
}: {
  eyebrow?: string;
  title: string;
  lead?: string;
  breadcrumbs?: { name: string; href: string }[];
}) {
  return (
    <div className="border-b border-ink-200 bg-brand-950 py-14 sm:py-20">
      <Container>
        {breadcrumbs?.length ? (
          <nav aria-label="Breadcrumb" className="mb-5">
            <ol className="flex flex-wrap items-center gap-1 text-sm text-brand-300">
              {breadcrumbs.map((crumb, i) => (
                <li key={crumb.href} className="flex items-center gap-1">
                  {i > 0 ? (
                    <ChevronRight className="size-4 shrink-0" aria-hidden />
                  ) : null}
                  {i === breadcrumbs.length - 1 ? (
                    <span aria-current="page" className="text-brand-100">
                      {crumb.name}
                    </span>
                  ) : (
                    <Link href={crumb.href} className="hover:text-white hover:underline">
                      {crumb.name}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        ) : null}

        {eyebrow ? (
          <span className="mb-3 block text-sm font-semibold tracking-[0.14em] text-brand-400 uppercase">
            {eyebrow}
          </span>
        ) : null}

        <h1 className="max-w-3xl text-3xl leading-tight font-bold text-white sm:text-4xl lg:text-5xl">
          {title}
        </h1>

        {lead ? (
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-brand-100">
            {lead}
          </p>
        ) : null}
      </Container>
    </div>
  );
}
