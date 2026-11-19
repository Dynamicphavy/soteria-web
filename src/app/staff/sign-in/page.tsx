import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getStaffSession } from "@/lib/auth/session";
import { safeNext } from "@/lib/auth/guards";
import { StaffAuthShell } from "@/components/staff/chrome";
import { SignInForm } from "@/components/staff/sign-in-form";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next: raw } = await searchParams;
  // Never trust `?next=` — only same-site absolute paths survive this, so the
  // sign-in page cannot be turned into an open redirect for phishing staff.
  const next = safeNext(raw);

  // Already signed in? Go where they were heading.
  const session = await getStaffSession();
  if (session) {
    redirect(session.user.mustChangePassword ? "/staff/change-password" : next);
  }

  return (
    <StaffAuthShell
      title="Staff sign-in"
      lead="For staff of The Place Soteria Radiodiagnostics Center."
    >
      <SignInForm next={next === "/staff" ? undefined : next} />
    </StaffAuthShell>
  );
}
