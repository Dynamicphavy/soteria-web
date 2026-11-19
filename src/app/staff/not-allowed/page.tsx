import type { Metadata } from "next";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { StaffHeader } from "@/components/staff/chrome";

export const metadata: Metadata = {
  title: "Not allowed",
  robots: { index: false, follow: false },
};

export default async function NotAllowedPage() {
  const session = await requireStaff("/staff/not-allowed");

  return (
    <>
      <StaffHeader user={session.user} />
      <main
        id="main"
        className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 py-16 text-center"
      >
        <ShieldAlert className="size-10 text-amber-600" strokeWidth={1.5} aria-hidden />
        <h1 className="mt-5 text-2xl font-semibold text-ink-900">
          You do not have access to that
        </h1>
        <p className="mt-3 leading-relaxed text-ink-600">
          That part of the portal is for administrators. If you need it, ask an
          administrator to change your role — this attempt has been recorded.
        </p>
        <Link
          href="/staff"
          className="mt-8 rounded-lg bg-brand-700 px-5 py-3 font-semibold text-white hover:bg-brand-800"
        >
          Back to the portal
        </Link>
      </main>
    </>
  );
}
