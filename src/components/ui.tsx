import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export function Container({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("mx-auto w-full max-w-6xl px-5 sm:px-8", className)}>
      {children}
    </div>
  );
}

export function Section({
  className,
  children,
  id,
}: {
  className?: string;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className={cn("py-16 sm:py-24", className)}>
      {children}
    </section>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="mb-3 block text-sm font-semibold tracking-[0.14em] text-brand-600 uppercase">
      {children}
    </span>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  lead,
  align = "left",
  className,
}: {
  eyebrow?: string;
  title: string;
  lead?: string;
  align?: "left" | "center";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "max-w-2xl",
        align === "center" && "mx-auto text-center",
        className,
      )}
    >
      {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
      <h2 className="text-3xl leading-tight font-semibold sm:text-4xl">
        {title}
      </h2>
      {lead ? (
        <p className="mt-4 text-lg leading-relaxed text-ink-600">{lead}</p>
      ) : null}
    </div>
  );
}

const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-full text-base font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-60";

const buttonSizes = {
  md: "px-5 py-2.5",
  lg: "px-7 py-3.5",
};

const buttonVariants = {
  primary: "bg-brand-700 text-white hover:bg-brand-800",
  accent: "bg-accent-600 text-white hover:bg-accent-700",
  outline:
    "border-2 border-brand-700 text-brand-800 hover:bg-brand-700 hover:text-white",
  ghostLight:
    "border-2 border-white/70 text-white hover:bg-white hover:text-brand-900",
};

type ButtonLookProps = {
  variant?: keyof typeof buttonVariants;
  size?: keyof typeof buttonSizes;
};

export function buttonClass({
  variant = "primary",
  size = "md",
  className,
}: ButtonLookProps & { className?: string } = {}) {
  return cn(buttonBase, buttonSizes[size], buttonVariants[variant], className);
}

export function ButtonLink({
  href,
  variant,
  size,
  className,
  children,
  ...rest
}: ButtonLookProps &
  ComponentProps<typeof Link> & { href: string; children: ReactNode }) {
  const external = href.startsWith("http") || href.startsWith("tel:") || href.startsWith("mailto:");
  if (external) {
    return (
      <a
        href={href}
        className={buttonClass({ variant, size, className })}
        {...(href.startsWith("http")
          ? { target: "_blank", rel: "noopener noreferrer" }
          : {})}
      >
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={buttonClass({ variant, size, className })} {...rest}>
      {children}
    </Link>
  );
}

export function Card({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-card border border-ink-200 bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Marks a value the client still has to supply. Visible in dev, quiet in prod. */
export function Todo({ children }: { children: ReactNode }) {
  return (
    <span
      className="rounded bg-amber-100 px-1.5 py-0.5 text-sm font-medium text-amber-900 ring-1 ring-amber-300"
      title="Placeholder — confirm with the client before launch"
    >
      {children}
    </span>
  );
}
