import Link from "next/link";
import Image from "next/image";
import { LogOut, ShieldCheck } from "lucide-react";
import { signOutAction } from "@/lib/auth/actions";
import { countOpenCandidates } from "@/lib/db/merge";
import { hasRole } from "@/lib/auth/roles";
import type { StaffUser } from "@/lib/auth/store";
import { cn } from "@/components/ui";

const NAV = [
  { key: "patients", href: "/staff/patients", label: "Patient lookup" },
  { key: "duplicates", href: "/staff/duplicates", label: "Possible duplicates" },
  // Hidden from staff rather than shown and refused. Every page behind it
  // checks the role for itself — this only keeps the bar honest about what
  // the person looking at it can actually do.
  { key: "team", href: "/staff/team", label: "Staff accounts", adminOnly: true },
] as const;

export type StaffNavKey = (typeof NAV)[number]["key"];

/**
 * The signed-in bar at the top of every portal page.
 *
 * Async, because the duplicates count is a fact about the database and not
 * something every page should have to remember to pass in. One cheap count
 * per page render; if it ever stops being cheap, the fix is a cached count,
 * not a prop threaded through eight components.
 */
export async function StaffHeader({
  user,
  current,
}: {
  user: StaffUser;
  current?: StaffNavKey;
}) {
  const openDuplicates = await countOpenCandidates();
  const nav = NAV.filter(
    (item) => !("adminOnly" in item) || hasRole(user.role, "administrator"),
  );

  return (
    <header className="border-b border-ink-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3 sm:px-6">
        <Link href="/staff" className="flex items-center gap-2.5">
          <Image
            src="/images/soteria-logo.png"
            alt=""
            width={32}
            height={32}
            className="size-8 rounded"
          />
          <span className="text-sm leading-tight font-semibold text-ink-900">
            Soteria
            <span className="block text-xs font-normal text-ink-500">
              Staff portal
            </span>
          </span>
        </Link>

        <nav aria-label="Portal" className="order-last w-full sm:order-none sm:w-auto">
          <ul className="flex items-center gap-1">
            {nav.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  aria-current={current === item.key ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    current === item.key
                      ? "bg-brand-50 text-brand-800"
                      : "text-ink-600 hover:bg-ink-50 hover:text-ink-900",
                  )}
                >
                  {item.label}
                  {item.key === "duplicates" && openDuplicates > 0 ? (
                    <span className="rounded-full bg-amber-200 px-1.5 py-0.5 text-xs font-semibold text-amber-900">
                      {openDuplicates}
                      <span className="sr-only"> awaiting review</span>
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-4">
          <div className="hidden text-right sm:block">
            <p className="text-sm font-medium text-ink-900">{user.name}</p>
            <p className="text-xs text-ink-500">
              {user.role === "administrator" ? "Administrator" : "Staff"}
            </p>
          </div>

          {user.role === "administrator" ? (
            <ShieldCheck
              className="size-5 shrink-0 text-brand-600"
              aria-label="Administrator"
            />
          ) : null}

          <form action={signOutAction}>
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-lg border border-ink-300 px-3 py-2 text-sm font-medium text-ink-700 transition-colors hover:border-ink-400 hover:bg-ink-50"
            >
              <LogOut className="size-4" aria-hidden />
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}

/** Centred column for the sign-in and change-password pages. */
export function StaffAuthShell({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  children: React.ReactNode;
}) {
  return (
    <main
      id="main"
      className="flex flex-1 items-center justify-center px-4 py-12"
    >
      <div className="w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <Image
            src="/images/soteria-logo.png"
            alt=""
            width={56}
            height={56}
            className="size-14 rounded-lg"
          />
          <h1 className="mt-5 text-2xl font-semibold text-ink-900">{title}</h1>
          {lead ? (
            <p className="mt-2 leading-relaxed text-ink-600">{lead}</p>
          ) : null}
        </div>

        <div className="rounded-card border border-ink-200 bg-white p-6 shadow-sm sm:p-8">
          {children}
        </div>

        <p className="mt-6 text-center text-xs leading-relaxed text-ink-500">
          This is an internal system holding patient contact details. Access is
          logged. If you are not a member of staff, close this page.
        </p>
      </div>
    </main>
  );
}

export function StaffPageHeading({
  title,
  lead,
  className,
}: {
  title: string;
  lead?: string;
  className?: string;
}) {
  return (
    <div className={cn("mb-8", className)}>
      <h1 className="text-2xl font-semibold text-ink-900">{title}</h1>
      {lead ? <p className="mt-1.5 text-ink-600">{lead}</p> : null}
    </div>
  );
}
